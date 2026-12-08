import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getAiCacheDir,
  getCacheRoot,
  getReposCacheRoot,
  isServerlessOrReadOnlyCwd,
} from "../paths";

describe("cache path resolution", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("uses <cwd>/.cache locally when cwd is writable and not serverless", () => {
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
    delete process.env.AWS_LAMBDA_FUNCTION_NAME;

    expect(isServerlessOrReadOnlyCwd()).toBe(false);
    expect(getCacheRoot()).toBe(path.join(process.cwd(), ".cache"));
    expect(getReposCacheRoot()).toBe(
      path.join(process.cwd(), ".cache", "repos")
    );
    expect(getAiCacheDir()).toBe(path.join(process.cwd(), ".cache", "ai"));
  });

  it("uses temp cache directory when VERCEL env is set", () => {
    process.env.VERCEL = "1";
    const expectedBase = process.platform === "win32" ? os.tmpdir() : "/tmp";

    expect(isServerlessOrReadOnlyCwd()).toBe(true);
    expect(getCacheRoot()).toBe(
      path.join(expectedBase, "git-history-explorer-cache")
    );
    expect(getReposCacheRoot()).toBe(
      path.join(expectedBase, "git-history-explorer-cache", "repos")
    );
    expect(getAiCacheDir()).toBe(
      path.join(expectedBase, "git-history-explorer-cache", "ai")
    );
  });

  it("never resolves to /var/task/.cache when cwd is /var/task", () => {
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
    delete process.env.AWS_LAMBDA_FUNCTION_NAME;
    vi.spyOn(process, "cwd").mockReturnValue("/var/task");

    const root = getCacheRoot();
    expect(isServerlessOrReadOnlyCwd()).toBe(true);
    expect(root.startsWith("/var/task")).toBe(false);
    expect(root).toContain("git-history-explorer-cache");
  });

  it("falls back to temp cache directory when cwd is not writable", () => {
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
    delete process.env.AWS_LAMBDA_FUNCTION_NAME;
    vi.spyOn(fs, "accessSync").mockImplementation(() => {
      throw new Error("EROFS: read-only file system");
    });

    const expectedBase = process.platform === "win32" ? os.tmpdir() : "/tmp";
    expect(isServerlessOrReadOnlyCwd()).toBe(true);
    expect(getCacheRoot()).toBe(
      path.join(expectedBase, "git-history-explorer-cache")
    );
  });
});
