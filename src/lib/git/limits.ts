import fs from "node:fs/promises";
import path from "node:path";
import { RepoErrors } from "./errors";

/** Maximum number of branches allowed per analyzed repository. */
export const MAX_BRANCHES = 10;

/** Maximum reachable commits allowed per branch. */
export const MAX_COMMITS_PER_BRANCH = 100;

/** Maximum repository disk footprint allowed (50 MB). */
export const MAX_REPO_BYTES = 50 * 1024 * 1024;

/**
 * Throws TOO_MANY_BRANCHES if the repository exceeds MAX_BRANCHES.
 */
export function assertBranchLimit(
  branchCount: number,
  maxBranches = MAX_BRANCHES
): void {
  if (branchCount > maxBranches) {
    throw RepoErrors.tooManyBranches(branchCount, maxBranches);
  }
}

/**
 * Throws TOO_MANY_COMMITS if a branch exceeds MAX_COMMITS_PER_BRANCH.
 */
export function assertCommitLimit(
  branchName: string,
  commitCount: number,
  maxCommits = MAX_COMMITS_PER_BRANCH
): void {
  if (commitCount > maxCommits) {
    throw RepoErrors.tooManyCommits(branchName, commitCount, maxCommits);
  }
}

/**
 * Throws REPO_TOO_LARGE if directory size exceeds MAX_REPO_BYTES.
 */
export function assertSizeLimit(
  bytes: number,
  maxBytes = MAX_REPO_BYTES
): void {
  if (bytes > maxBytes) {
    throw RepoErrors.repoTooLarge(bytes, maxBytes);
  }
}

/**
 * Recursively computes total file size in bytes for a directory.
 */
export async function getDirectorySizeBytes(dirPath: string): Promise<number> {
  let total = 0;
  let entries;
  try {
    entries = await fs.readdir(dirPath, { withFileTypes: true });
  } catch {
    return 0;
  }

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      total += await getDirectorySizeBytes(fullPath);
    } else if (entry.isFile()) {
      try {
        const stat = await fs.stat(fullPath);
        total += stat.size;
      } catch {
        // Ignore transient files removed concurrently during clone.
      }
    }
  }
  return total;
}

/**
 * Removes a directory and all its contents safely.
 */
export async function removeDirectorySafe(dirPath: string): Promise<void> {
  await fs.rm(dirPath, { recursive: true, force: true });
}
