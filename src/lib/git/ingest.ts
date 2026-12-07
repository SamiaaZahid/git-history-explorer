import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import git from "isomorphic-git";
import http from "isomorphic-git/http/node";
import type { Branch, Commit, RepoSummary } from "@/lib/types";
import { RepoErrors, RepoIngestionError } from "./errors";
import {
  assertBranchLimit,
  assertCommitLimit,
  assertSizeLimit,
  getDirectorySizeBytes,
  MAX_BRANCHES,
  MAX_COMMITS_PER_BRANCH,
  MAX_REPO_BYTES,
  removeDirectorySafe,
} from "./limits";
import { parsePublicGitHubUrl, type ParsedGitHubRepo } from "./validate";

export type IngestionStage =
  | "cloning"
  | "reading commits"
  | "mapping dependencies"
  | "done"
  | "error";

export interface IngestionProgressEvent {
  stage: IngestionStage;
  message: string;
  progress?: number;
  data?: CachedRepoManifest;
  error?: {
    code: string;
    message: string;
    retryHint: string;
  };
}

export interface CachedRepoManifest {
  url: string;
  headSha: string;
  cachedAt: string;
  summary: RepoSummary;
  branches: Branch[];
  commits: Commit[];
}

const CACHE_ROOT = path.join(process.cwd(), ".cache", "repos");
const BRANCH_COLORS: Branch["color"][] = ["violet", "cyan", "amber", "emerald"];

function getRepoDir(cacheKey: string): string {
  return path.join(CACHE_ROOT, cacheKey);
}

function getManifestPath(cacheKey: string): string {
  return path.join(getRepoDir(cacheKey), "manifest.json");
}

async function readCachedManifest(
  cacheKey: string
): Promise<CachedRepoManifest | null> {
  try {
    const raw = await fsp.readFile(getManifestPath(cacheKey), "utf8");
    return JSON.parse(raw) as CachedRepoManifest;
  } catch {
    return null;
  }
}

async function writeCachedManifest(
  cacheKey: string,
  manifest: CachedRepoManifest
): Promise<void> {
  await fsp.mkdir(getRepoDir(cacheKey), { recursive: true });
  await fsp.writeFile(
    getManifestPath(cacheKey),
    JSON.stringify(manifest, null, 2),
    "utf8"
  );
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function classifyGitError(err: unknown): RepoIngestionError {
  if (err instanceof RepoIngestionError) return err;

  const message = err instanceof Error ? err.message : String(err);
  const statusCode =
    typeof err === "object" && err !== null && "data" in err
      ? (err as { data?: { statusCode?: number } }).data?.statusCode
      : undefined;

  if (statusCode === 429 || /rate limit/i.test(message)) {
    return RepoErrors.rateLimited();
  }
  if (
    statusCode === 401 ||
    statusCode === 403 ||
    statusCode === 404 ||
    /401|403|404|not found|authentication/i.test(message)
  ) {
    return RepoErrors.privateOrNotFound();
  }
  if (
    /ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|network|fetch failed/i.test(
      message
    )
  ) {
    return RepoErrors.networkFailure(message);
  }
  return new RepoIngestionError(
    "INTERNAL_ERROR",
    message || "Unexpected error during repository ingestion.",
    "Retry the analysis or verify the repository is accessible.",
    500
  );
}

async function countTrackedFiles(repoDir: string): Promise<number> {
  try {
    const files = await git.listFiles({ fs, dir: repoDir });
    return files.length;
  } catch {
    return 0;
  }
}

/**
 * Ingests a public GitHub repository into `.cache/repos/<owner>__<repo>` using isomorphic-git.
 * Enforces branch, commit, and disk size limits, and serves cached results offline when available.
 */
export async function ingestRepository(
  rawUrl: string,
  onProgress: (event: IngestionProgressEvent) => void
): Promise<CachedRepoManifest> {
  const parsed: ParsedGitHubRepo = parsePublicGitHubUrl(rawUrl);
  const repoDir = getRepoDir(parsed.cacheKey);
  const existingCache = await readCachedManifest(parsed.cacheKey);

  // Check remote refs first to verify visibility, branch count, and head SHA.
  let remoteRefs: Awaited<ReturnType<typeof git.listServerRefs>> = [];
  let remoteHeadSha = "";
  let defaultBranchName = "main";

  try {
    onProgress({
      stage: "cloning",
      message: `Checking remote refs for ${parsed.fullName}...`,
      progress: 10,
    });

    const headRefs = await git.listServerRefs({
      http,
      url: parsed.cloneUrl,
      symrefs: true,
    });

    const headRef = headRefs.find((r) => r.ref === "HEAD");
    if (headRef) {
      remoteHeadSha = headRef.oid;
      if (headRef.target?.startsWith("refs/heads/")) {
        defaultBranchName = headRef.target.replace("refs/heads/", "");
      }
    }

    remoteRefs = headRefs.filter((r) => r.ref.startsWith("refs/heads/"));
  } catch (err) {
    const classified = classifyGitError(err);
    // If offline or rate-limited but we already have a cached manifest for this URL, serve it.
    if (
      (classified.code === "NETWORK_ERROR" ||
        classified.code === "RATE_LIMITED") &&
      existingCache &&
      existingCache.url === parsed.canonicalUrl
    ) {
      onProgress({
        stage: "reading commits",
        message: `Offline/cached mode: loaded ${parsed.fullName} from .cache/`,
        progress: 70,
      });
      onProgress({
        stage: "mapping dependencies",
        message: "Using cached repository metadata.",
        progress: 90,
      });
      onProgress({
        stage: "done",
        message: "Loaded from local cache.",
        progress: 100,
        data: existingCache,
      });
      return existingCache;
    }
    throw classified;
  }

  if (remoteRefs.length === 0) {
    throw RepoErrors.emptyRepo(parsed.fullName);
  }

  assertBranchLimit(remoteRefs.length, MAX_BRANCHES);

  if (!remoteHeadSha) {
    remoteHeadSha = remoteRefs[0].oid;
  }

  // Return cached manifest if URL and head SHA match.
  if (
    existingCache &&
    existingCache.url === parsed.canonicalUrl &&
    existingCache.headSha === remoteHeadSha
  ) {
    onProgress({
      stage: "reading commits",
      message: `Cache hit for ${parsed.fullName} (${remoteHeadSha.slice(0, 7)})`,
      progress: 75,
    });
    onProgress({
      stage: "mapping dependencies",
      message: "Preparing repository summary.",
      progress: 95,
    });
    onProgress({
      stage: "done",
      message: "Loaded from local cache.",
      progress: 100,
      data: existingCache,
    });
    return existingCache;
  }

  // Fresh clone into .cache/repos/<owner>__<repo>
  await removeDirectorySafe(repoDir);
  await fsp.mkdir(repoDir, { recursive: true });

  let lastSizeCheckAt = 0;

  try {
    onProgress({
      stage: "cloning",
      message: `Cloning ${parsed.fullName} (${remoteRefs.length} branches)...`,
      progress: 25,
    });

    await git.clone({
      fs,
      http,
      dir: repoDir,
      url: parsed.cloneUrl,
      singleBranch: false,
      depth: MAX_COMMITS_PER_BRANCH + 1,
      onProgress: async () => {
        const now = Date.now();
        if (now - lastSizeCheckAt < 300) return;
        lastSizeCheckAt = now;
        const bytes = await getDirectorySizeBytes(repoDir);
        assertSizeLimit(bytes, MAX_REPO_BYTES);
      },
    });

    const clonedBytes = await getDirectorySizeBytes(repoDir);
    assertSizeLimit(clonedBytes, MAX_REPO_BYTES);

    onProgress({
      stage: "reading commits",
      message: "Reading commits across all branches...",
      progress: 55,
    });

    const remoteBranches = (
      await git.listBranches({ fs, dir: repoDir, remote: "origin" })
    ).filter((b) => b !== "HEAD");

    assertBranchLimit(remoteBranches.length, MAX_BRANCHES);

    const branches: Branch[] = [];
    const commitMap = new Map<string, Commit>();
    const authors = new Set<string>();

    for (let i = 0; i < remoteBranches.length; i += 1) {
      const branchName = remoteBranches[i];
      const logEntries = await git.log({
        fs,
        dir: repoDir,
        ref: `origin/${branchName}`,
        depth: MAX_COMMITS_PER_BRANCH + 1,
      });

      assertCommitLimit(branchName, logEntries.length, MAX_COMMITS_PER_BRANCH);

      branches.push({
        name: branchName,
        headHash: logEntries[0]?.oid.slice(0, 7) ?? "",
        isDefault: branchName === defaultBranchName,
        laneIndex: i,
        color: BRANCH_COLORS[i % BRANCH_COLORS.length],
        commitCount: logEntries.length,
      });

      for (const entry of logEntries) {
        const { oid, commit } = entry;
        authors.add(commit.author.name);
        if (!commitMap.has(oid)) {
          const [subject, ...rest] = commit.message.trim().split(/\r?\n/);
          const body = rest.join("\n").trim();
          commitMap.set(oid, {
            hash: oid,
            shortHash: oid.slice(0, 7),
            message: subject || "(no commit message)",
            body: body || undefined,
            author: commit.author.name,
            authorInitials: getInitials(commit.author.name),
            date: new Date(commit.author.timestamp * 1000).toISOString(),
            branch: branchName,
            parents: commit.parent.map((p) => p.slice(0, 7)),
            filesChanged: 0,
            insertions: 0,
            deletions: 0,
          });
        }
      }
    }

    onProgress({
      stage: "mapping dependencies",
      message: "Indexing tracked files and repository summary...",
      progress: 85,
    });

    const totalFiles = await countTrackedFiles(repoDir);
    const commits = Array.from(commitMap.values()).sort((a, b) =>
      b.date.localeCompare(a.date)
    );

    const summary: RepoSummary = {
      owner: parsed.owner,
      name: parsed.repo,
      fullName: parsed.fullName,
      url: parsed.canonicalUrl,
      description: `Public GitHub repository ${parsed.fullName}`,
      defaultBranch: defaultBranchName,
      totalCommits: commits.length,
      totalBranches: branches.length,
      totalContributors: authors.size,
      totalFiles,
      primaryLanguage: "Unknown",
      analyzedAt: new Date().toISOString(),
    };

    const manifest: CachedRepoManifest = {
      url: parsed.canonicalUrl,
      headSha: remoteHeadSha,
      cachedAt: new Date().toISOString(),
      summary,
      branches,
      commits,
    };

    await writeCachedManifest(parsed.cacheKey, manifest);

    onProgress({
      stage: "done",
      message: "Repository ingestion complete.",
      progress: 100,
      data: manifest,
    });

    return manifest;
  } catch (err) {
    // Clean up partial clone files on any limit or clone failure.
    await removeDirectorySafe(repoDir);
    throw classifyGitError(err);
  }
}
