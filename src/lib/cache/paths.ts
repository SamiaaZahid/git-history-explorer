import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const SERVERLESS_CACHE_DIR = "git-history-explorer-cache";

function isWritableDir(dirPath: string): boolean {
  try {
    fs.accessSync(dirPath, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns true when running in a serverless environment (e.g. Vercel)
 * or when the current working directory is read-only (e.g. `/var/task`).
 */
export function isServerlessOrReadOnlyCwd(): boolean {
  if (
    process.env.VERCEL ||
    process.env.VERCEL_ENV ||
    process.env.AWS_LAMBDA_FUNCTION_NAME
  ) {
    return true;
  }

  const cwd = process.cwd();
  if (cwd === "/var/task" || cwd.startsWith("/var/task/")) {
    return true;
  }

  return !isWritableDir(cwd);
}

/**
 * Resolves the root cache directory.
 * Uses `/tmp/git-history-explorer-cache` on Vercel/serverless or read-only
 * working directories, and `<cwd>/.cache` locally.
 */
export function getCacheRoot(): string {
  if (isServerlessOrReadOnlyCwd()) {
    const tmpBase = process.platform === "win32" ? os.tmpdir() : "/tmp";
    return path.join(tmpBase, SERVERLESS_CACHE_DIR);
  }
  return path.join(process.cwd(), ".cache");
}

/**
 * Resolves the repository cache directory (`.../repos`).
 */
export function getReposCacheRoot(): string {
  return path.join(getCacheRoot(), "repos");
}

/**
 * Resolves the AI response cache directory (`.../ai`).
 */
export function getAiCacheDir(): string {
  return path.join(getCacheRoot(), "ai");
}
