import fs from "node:fs";
import git from "isomorphic-git";
import type {
  Branch,
  Commit,
  CommitDetail,
  CommitFileChange,
} from "@/lib/types";
import { RepoErrors, RepoIngestionError } from "./errors";
import {
  assertBranchLimit,
  assertCommitLimit,
  MAX_BRANCHES,
  MAX_COMMITS_PER_BRANCH,
} from "./limits";

const BRANCH_COLORS: Branch["color"][] = ["violet", "cyan", "amber", "emerald"];

export interface BuildGraphOptions {
  /** Preferred default branch name (e.g. from remote HEAD symref). */
  defaultBranch?: string;
  /** Whether to enforce MAX_BRANCHES and MAX_COMMITS_PER_BRANCH limits. */
  enforceLimits?: boolean;
}

export interface CommitGraphData {
  branches: Branch[];
  commits: Commit[];
}

export interface CommitFilterParams {
  branch?: string;
  author?: string;
  dateFrom?: string;
  dateTo?: string;
  file?: string;
  text?: string;
  page?: number;
  limit?: number;
}

export interface PaginatedCommitsResult {
  commits: Commit[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function splitLines(bytes: Uint8Array | null): string[] {
  if (!bytes || bytes.length === 0) return [];
  const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  if (text === "") return [];
  return text.replace(/\r?\n$/, "").split(/\r?\n/);
}

/**
 * Counts line-level additions and deletions between two UTF-8 text buffers.
 */
function countLineDiff(
  beforeBytes: Uint8Array | null,
  afterBytes: Uint8Array | null
): { additions: number; deletions: number } {
  const beforeLines = splitLines(beforeBytes);
  const afterLines = splitLines(afterBytes);

  // Use LCS for normal files; fall back to frequency map for very large files.
  if (beforeLines.length * afterLines.length <= 400_000) {
    const m = beforeLines.length;
    const n = afterLines.length;
    const prev = new Uint32Array(n + 1);
    const curr = new Uint32Array(n + 1);

    for (let i = 1; i <= m; i += 1) {
      for (let j = 1; j <= n; j += 1) {
        if (beforeLines[i - 1] === afterLines[j - 1]) {
          curr[j] = prev[j - 1] + 1;
        } else {
          curr[j] = prev[j] >= curr[j - 1] ? prev[j] : curr[j - 1];
        }
      }
      prev.set(curr);
      curr.fill(0);
    }

    const lcs = prev[n];
    return {
      additions: n - lcs,
      deletions: m - lcs,
    };
  }

  const counts = new Map<string, number>();
  for (const line of beforeLines) {
    counts.set(line, (counts.get(line) ?? 0) + 1);
  }
  let common = 0;
  for (const line of afterLines) {
    const c = counts.get(line) ?? 0;
    if (c > 0) {
      common += 1;
      counts.set(line, c - 1);
    }
  }
  return {
    additions: afterLines.length - common,
    deletions: beforeLines.length - common,
  };
}

/**
 * Computes changed files with additions and deletions for a single commit
 * by comparing its tree against its first parent's tree (or empty tree for root commits).
 */
export async function diffCommitFiles(
  repoDir: string,
  commitSha: string,
  firstParentSha?: string
): Promise<CommitFileChange[]> {
  const changes: CommitFileChange[] = [];

  if (!firstParentSha) {
    await git.walk({
      fs,
      dir: repoDir,
      trees: [git.TREE({ ref: commitSha })],
      map: async (filepath, [entry]) => {
        if (filepath === "." || !entry) return;
        const type = await entry.type();
        if (type !== "blob") return;
        const content = await entry.content();
        const { additions } = countLineDiff(null, content ?? null);
        changes.push({
          path: filepath,
          status: "added",
          additions,
          deletions: 0,
        });
      },
    });
    return changes.sort((a, b) => a.path.localeCompare(b.path));
  }

  await git.walk({
    fs,
    dir: repoDir,
    trees: [
      git.TREE({ ref: firstParentSha }),
      git.TREE({ ref: commitSha }),
    ],
    map: async (filepath, [beforeEntry, afterEntry]) => {
      if (filepath === ".") return;

      const beforeType = beforeEntry ? await beforeEntry.type() : null;
      const afterType = afterEntry ? await afterEntry.type() : null;

      if (beforeType === "tree" || afterType === "tree") {
        // If both are trees with identical OID, skip entire subtree!
        if (beforeType === "tree" && afterType === "tree" && beforeEntry && afterEntry) {
          const beforeOid = await beforeEntry.oid();
          const afterOid = await afterEntry.oid();
          if (beforeOid === afterOid) return null;
        }
        return undefined;
      }

      if (beforeType !== "blob" && afterType !== "blob") return;

      const beforeOid = beforeEntry && beforeType === "blob" ? await beforeEntry.oid() : null;
      const afterOid = afterEntry && afterType === "blob" ? await afterEntry.oid() : null;

      if (beforeOid === afterOid) return;

      const beforeContent =
        beforeEntry && beforeType === "blob" ? await beforeEntry.content() : null;
      const afterContent =
        afterEntry && afterType === "blob" ? await afterEntry.content() : null;

      const { additions, deletions } = countLineDiff(
        beforeContent ?? null,
        afterContent ?? null
      );

      const status: CommitFileChange["status"] = !beforeOid
        ? "added"
        : !afterOid
        ? "deleted"
        : "modified";

      changes.push({
        path: filepath,
        status,
        additions,
        deletions,
      });
    },
  });

  return changes.sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * Discovers all branches in a repository (preferring remote origin branches if present,
 * otherwise falling back to local refs/heads).
 */
async function discoverBranches(
  repoDir: string,
  preferredDefault?: string
): Promise<Array<{ name: string; ref: string; isDefault: boolean }>> {
  const remoteBranches = (
    await git.listBranches({ fs, dir: repoDir, remote: "origin" })
  ).filter((b) => b !== "HEAD");

  const useRemote = remoteBranches.length > 0;
  const rawNames = useRemote
    ? remoteBranches
    : (await git.listBranches({ fs, dir: repoDir })).filter((b) => b !== "HEAD");

  if (rawNames.length === 0) {
    // Handle detached HEAD repositories with at least one commit.
    try {
      await git.resolveRef({ fs, dir: repoDir, ref: "HEAD" });
      return [{ name: "HEAD", ref: "HEAD", isDefault: true }];
    } catch {
      throw RepoErrors.emptyRepo("repository");
    }
  }

  const defaultName =
    preferredDefault && rawNames.includes(preferredDefault)
      ? preferredDefault
      : rawNames.includes("main")
      ? "main"
      : rawNames.includes("master")
      ? "master"
      : rawNames.includes("develop")
      ? "develop"
      : rawNames[0];

  const sorted = [...rawNames].sort((a, b) => {
    if (a === defaultName) return -1;
    if (b === defaultName) return 1;
    return a.localeCompare(b);
  });

  return sorted.map((name) => ({
    name,
    ref: useRemote ? `refs/remotes/origin/${name}` : `refs/heads/${name}`,
    isDefault: name === defaultName,
  }));
}

/**
 * Builds the complete commit and branch graph from real Git objects in `repoDir`.
 * Tracks all containing branches per commit, preserves all parents for merge commits,
 * and assigns a deterministic lane index per branch.
 */
export async function buildCommitGraph(
  repoDir: string,
  options: BuildGraphOptions = {}
): Promise<CommitGraphData> {
  const { defaultBranch, enforceLimits = true } = options;
  const branchSpecs = await discoverBranches(repoDir, defaultBranch);

  if (enforceLimits) {
    assertBranchLimit(branchSpecs.length, MAX_BRANCHES);
  }

  const branches: Branch[] = [];
  const commitBranches = new Map<string, string[]>();
  const rawCommitEntries = new Map<
    string,
    Awaited<ReturnType<typeof git.log>>[number]
  >();

  for (let laneIndex = 0; laneIndex < branchSpecs.length; laneIndex += 1) {
    const spec = branchSpecs[laneIndex];
    let logEntries: Awaited<ReturnType<typeof git.log>> = [];
    try {
      logEntries = await git.log({
        fs,
        dir: repoDir,
        ref: spec.ref,
        depth: enforceLimits ? MAX_COMMITS_PER_BRANCH + 1 : undefined,
      });
    } catch {
      // Fallback to HEAD if a secondary remote ref is unavailable in a shallow clone.
      if (spec.isDefault) {
        logEntries = await git.log({
          fs,
          dir: repoDir,
          ref: "HEAD",
          depth: enforceLimits ? MAX_COMMITS_PER_BRANCH + 1 : undefined,
        });
      } else {
        continue;
      }
    }

    if (enforceLimits) {
      assertCommitLimit(spec.name, logEntries.length, MAX_COMMITS_PER_BRANCH);
    }

    branches.push({
      name: spec.name,
      headHash: logEntries[0]?.oid.slice(0, 7) ?? "",
      isDefault: spec.isDefault,
      laneIndex,
      color: BRANCH_COLORS[laneIndex % BRANCH_COLORS.length],
      commitCount: logEntries.length,
    });

    for (const entry of logEntries) {
      const existingBranches = commitBranches.get(entry.oid) ?? [];
      if (!existingBranches.includes(spec.name)) {
        existingBranches.push(spec.name);
        commitBranches.set(entry.oid, existingBranches);
      }
      if (!rawCommitEntries.has(entry.oid)) {
        rawCommitEntries.set(entry.oid, entry);
      }
    }
  }

  // Defensive fallback: if branch refs yielded 0 commits, read directly from HEAD.
  if (rawCommitEntries.size === 0) {
    try {
      const headEntries = await git.log({
        fs,
        dir: repoDir,
        ref: "HEAD",
        depth: enforceLimits ? MAX_COMMITS_PER_BRANCH : undefined,
      });
      for (const entry of headEntries) {
        rawCommitEntries.set(entry.oid, entry);
        commitBranches.set(entry.oid, [defaultBranch ?? "HEAD"]);
      }
    } catch {
      // Truly empty repository.
    }
  }

  const commits: Commit[] = [];
  for (const [oid, entry] of rawCommitEntries.entries()) {
    const { commit } = entry;
    const [subject, ...rest] = commit.message.trim().split(/\r?\n/);
    const body = rest.join("\n").trim();
    const parents = [...commit.parent];
    const containingBranches = commitBranches.get(oid) ?? [];
    const fileChanges = await diffCommitFiles(repoDir, oid, parents[0]);

    let insertions = 0;
    let deletions = 0;
    for (const change of fileChanges) {
      insertions += change.additions;
      deletions += change.deletions;
    }

    commits.push({
      hash: oid,
      shortHash: oid.slice(0, 7),
      message: subject || "(no commit message)",
      body: body || undefined,
      author: commit.author.name,
      email: commit.author.email,
      authorInitials: getInitials(commit.author.name),
      date: new Date(commit.author.timestamp * 1000).toISOString(),
      branch: containingBranches[0] ?? "",
      branches: containingBranches,
      isMerge: parents.length > 1,
      parents,
      filesChanged: fileChanges.length,
      insertions,
      deletions,
      files: fileChanges.map((f) => f.path),
    });
  }

  commits.sort((a, b) => b.date.localeCompare(a.date));

  return { branches, commits };
}

/**
 * Filters and paginates commits by branch, author, date range, file path, and text query.
 */
export function filterCommits(
  commits: Commit[],
  params: CommitFilterParams
): PaginatedCommitsResult {
  const { branch, author, dateFrom, dateTo, file, text } = params;
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(100, Math.max(1, params.limit ?? 50));

  const authorQuery = author?.trim().toLowerCase();
  const fileQuery = file?.trim().toLowerCase();
  const textQuery = text?.trim().toLowerCase();
  const fromMs = dateFrom ? Date.parse(dateFrom) : NaN;
  const toMs = dateTo ? Date.parse(dateTo) : NaN;

  const filtered = commits.filter((c) => {
    if (branch && branch !== "all") {
      const inBranch =
        c.branch === branch || (c.branches?.includes(branch) ?? false);
      if (!inBranch) return false;
    }

    if (authorQuery && authorQuery !== "all") {
      const authorMatch = c.author.toLowerCase().includes(authorQuery);
      const emailMatch = c.email?.toLowerCase().includes(authorQuery) ?? false;
      if (!authorMatch && !emailMatch) return false;
    }

    if (!Number.isNaN(fromMs) || !Number.isNaN(toMs)) {
      const commitMs = Date.parse(c.date);
      if (!Number.isNaN(fromMs) && commitMs < fromMs) return false;
      if (!Number.isNaN(toMs) && commitMs > toMs) return false;
    }

    if (fileQuery) {
      const hasFile = (c.files ?? []).some((f) =>
        f.toLowerCase().includes(fileQuery)
      );
      if (!hasFile) return false;
    }

    if (textQuery) {
      const haystack = [
        c.message,
        c.body ?? "",
        c.hash,
        c.shortHash,
        c.author,
      ]
        .join("\n")
        .toLowerCase();
      if (!haystack.includes(textQuery)) return false;
    }

    return true;
  });

  const total = filtered.length;
  const start = (page - 1) * limit;
  const paged = filtered.slice(start, start + limit);

  return {
    commits: paged,
    total,
    page,
    limit,
    hasMore: start + paged.length < total,
  };
}

/**
 * Extracts unique module directory prefixes from a list of changed file paths.
 */
export function extractTouchedModules(filePaths: string[]): string[] {
  const modules = new Set<string>();
  for (const fp of filePaths) {
    const parts = fp.split("/").filter(Boolean);
    if (parts.length <= 1) {
      modules.add("(root)");
    } else if (parts[0] === "src" && parts.length >= 3) {
      modules.add(`${parts[0]}/${parts[1]}`);
    } else if (parts.length >= 3 && (parts[0] === "packages" || parts[0] === "apps")) {
      modules.add(`${parts[0]}/${parts[1]}`);
    } else {
      modules.add(parts[0]);
    }
  }
  return Array.from(modules).sort();
}

/**
 * Resolves a full or unambiguous short commit hash and returns complete commit details.
 */
export async function getCommitDetail(
  repoDir: string,
  hashOrShortHash: string,
  graphData?: CommitGraphData
): Promise<CommitDetail> {
  const query = hashOrShortHash.trim().toLowerCase();
  if (!/^[0-9a-f]{4,40}$/.test(query)) {
    throw new RepoIngestionError(
      "INVALID_URL",
      `Invalid commit hash "${hashOrShortHash}".`,
      "Provide a 4 to 40 character hexadecimal commit hash.",
      400
    );
  }

  const graph =
    graphData ?? (await buildCommitGraph(repoDir, { enforceLimits: false }));

  const matches = graph.commits.filter(
    (c) => c.hash.toLowerCase() === query || c.hash.toLowerCase().startsWith(query)
  );

  if (matches.length === 0) {
    throw new RepoIngestionError(
      "INTERNAL_ERROR",
      `Commit "${hashOrShortHash}" was not found in this repository.`,
      "Verify the commit hash and ensure it belongs to one of the repository branches.",
      404
    );
  }

  if (matches.length > 1) {
    throw new RepoIngestionError(
      "INVALID_URL",
      `Short hash "${hashOrShortHash}" is ambiguous (${matches.length} matches).`,
      "Provide a longer commit hash prefix.",
      400
    );
  }

  const commit = matches[0];
  const files = await diffCommitFiles(repoDir, commit.hash, commit.parents[0]);
  const touchedModules = extractTouchedModules(files.map((f) => f.path));

  return {
    commit,
    parents: commit.parents,
    branches: commit.branches ?? (commit.branch ? [commit.branch] : []),
    files,
    touchedModules,
  };
}
