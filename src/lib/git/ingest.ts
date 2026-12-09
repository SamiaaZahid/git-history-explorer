import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import git from "isomorphic-git";
import http from "isomorphic-git/http/node";
import type { Branch, Commit, RepoSummary } from "@/lib/types";
import { getReposCacheRoot } from "@/lib/cache/paths";
import {
  readRepoManifestFromDb,
  saveRepoManifestToDb,
} from "@/lib/db/neon";
import { buildCommitGraph } from "./graph";
import { RepoErrors, RepoIngestionError } from "./errors";
import {
  assertBranchLimit,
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

const manifestMemoryCache = new Map<string, CachedRepoManifest>();
const MAX_MANIFEST_CACHE = 20;

const IGNORED_TRACKED_SEGMENTS = new Set([
  "node_modules",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".turbo",
  ".vercel",
  "dist",
  "build",
  "out",
  "target",
  "__pycache__",
  ".venv",
  "venv",
  "vendor",
  ".cache",
  "coverage",
]);

function setManifestMemoryCache(
  cacheKey: string,
  manifest: CachedRepoManifest
): void {
  if (manifestMemoryCache.size >= MAX_MANIFEST_CACHE) {
    const oldest = manifestMemoryCache.keys().next().value;
    if (oldest) manifestMemoryCache.delete(oldest);
  }
  manifestMemoryCache.set(cacheKey, manifest);
}

export function getRepoDir(cacheKey: string): string {
  return path.join(getReposCacheRoot(), cacheKey);
}

function getManifestPath(cacheKey: string): string {
  return path.join(getRepoDir(cacheKey), "manifest.json");
}

export async function readCachedManifest(
  cacheKey: string
): Promise<CachedRepoManifest | null> {
  const mem = manifestMemoryCache.get(cacheKey);
  if (mem) return mem;

  try {
    const raw = await fsp.readFile(getManifestPath(cacheKey), "utf8");
    const parsed = JSON.parse(raw) as CachedRepoManifest;
    setManifestMemoryCache(cacheKey, parsed);
    return parsed;
  } catch {
    const fromDb = await readRepoManifestFromDb(cacheKey);
    if (fromDb) setManifestMemoryCache(cacheKey, fromDb);
    return fromDb;
  }
}

async function writeCachedManifest(
  cacheKey: string,
  manifest: CachedRepoManifest
): Promise<void> {
  setManifestMemoryCache(cacheKey, manifest);
  try {
    await fsp.mkdir(getRepoDir(cacheKey), { recursive: true });
    await fsp.writeFile(
      getManifestPath(cacheKey),
      JSON.stringify(manifest, null, 2),
      "utf8"
    );
  } catch {
    // Best-effort disk cache; Neon DB persistence below still runs when configured.
  }
  await saveRepoManifestToDb(cacheKey, manifest);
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
  const branchMatch = /Could not find (?:origin\/)?([^\s.]+)/i.exec(message);
  if (branchMatch) {
    return RepoErrors.branchNotFound(branchMatch[1]);
  }
  if (/empty|no commits/i.test(message)) {
    return RepoErrors.emptyRepo("repository");
  }
  return RepoErrors.cloneFailed(message);
}

/**
 * Resolves the default branch name from remote HEAD symref, falling back in order
 * to main, master, develop, and finally the first branch found.
 */
export function resolveDefaultBranchName(
  branchNames: string[],
  headSymrefTarget?: string,
  headOid?: string,
  refs: Array<{ ref: string; oid: string }> = []
): string {
  const symrefName = headSymrefTarget?.startsWith("refs/heads/")
    ? headSymrefTarget.replace("refs/heads/", "")
    : headSymrefTarget;
  if (symrefName && branchNames.includes(symrefName)) {
    return symrefName;
  }
  if (headOid) {
    const matching = refs.find(
      (r) => r.ref.startsWith("refs/heads/") && r.oid === headOid
    );
    if (matching) {
      return matching.ref.replace("refs/heads/", "");
    }
  }
  for (const candidate of ["main", "master", "develop"]) {
    if (branchNames.includes(candidate)) {
      return candidate;
    }
  }
  return branchNames[0] ?? "HEAD";
}

async function countTrackedFiles(repoDir: string): Promise<number> {
  try {
    const files = await git.listFiles({ fs, dir: repoDir });
    let count = 0;
    for (const file of files) {
      const parts = file.split("/");
      if (parts.some((p) => IGNORED_TRACKED_SEGMENTS.has(p))) continue;
      count += 1;
    }
    return count;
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
  let headSymrefTarget: string | undefined;
  let defaultBranchName = "HEAD";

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
      headSymrefTarget = headRef.target;
    }

    remoteRefs = headRefs.filter((r) => r.ref.startsWith("refs/heads/"));
    const branchNames = remoteRefs.map((r) => r.ref.replace("refs/heads/", ""));
    defaultBranchName = resolveDefaultBranchName(
      branchNames,
      headSymrefTarget,
      remoteHeadSha,
      remoteRefs
    );
  } catch (err) {
    const classified = classifyGitError(err);
    // If offline or rate-limited but we already have a non-empty cached manifest for this URL, serve it.
    if (
      (classified.code === "NETWORK_ERROR" ||
        classified.code === "RATE_LIMITED") &&
      existingCache &&
      existingCache.url === parsed.canonicalUrl &&
      existingCache.commits.length > 0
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

  if (remoteRefs.length === 0 && !remoteHeadSha) {
    throw RepoErrors.emptyRepo(parsed.fullName);
  }

  assertBranchLimit(remoteRefs.length, MAX_BRANCHES);

  if (!remoteHeadSha) {
    remoteHeadSha = remoteRefs[0].oid;
  }

  // Return cached manifest if URL and head SHA match and commits are populated.
  if (
    existingCache &&
    existingCache.url === parsed.canonicalUrl &&
    existingCache.headSha === remoteHeadSha &&
    existingCache.commits.length > 0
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

  // Fresh clone into resolved cache directory
  await removeDirectorySafe(repoDir);
  try {
    await fsp.mkdir(repoDir, { recursive: true });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw RepoErrors.cloneFailed(
      `Unable to prepare temporary repository directory (${repoDir}): ${detail}`
    );
  }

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
      ref: defaultBranchName === "HEAD" ? undefined : defaultBranchName,
      singleBranch: false,
      noCheckout: true,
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

    const { branches, commits } = await buildCommitGraph(repoDir, {
      defaultBranch: defaultBranchName,
      enforceLimits: true,
    });

    if (commits.length === 0) {
      throw RepoErrors.emptyRepo(parsed.fullName);
    }

    const authors = new Set<string>(commits.map((c) => c.author));

    onProgress({
      stage: "mapping dependencies",
      message: "Indexing tracked files and repository summary...",
      progress: 85,
    });

    const totalFiles = await countTrackedFiles(repoDir);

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
