import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { RepoIngestionError } from "../errors";
import {
  assertBranchLimit,
  assertCommitLimit,
  assertSizeLimit,
  getDirectorySizeBytes,
  MAX_BRANCHES,
  MAX_COMMITS_PER_BRANCH,
  MAX_REPO_BYTES,
  removeDirectorySafe,
} from "../limits";

describe("repository limit enforcement", () => {
  it("allows values at or below configured limits", () => {
    expect(() => assertBranchLimit(MAX_BRANCHES)).not.toThrow();
    expect(() =>
      assertCommitLimit("main", MAX_COMMITS_PER_BRANCH)
    ).not.toThrow();
    expect(() => assertSizeLimit(MAX_REPO_BYTES)).not.toThrow();
  });

  it("throws TOO_MANY_BRANCHES when branch count exceeds 10", () => {
    try {
      assertBranchLimit(MAX_BRANCHES + 1);
      expect.fail("Expected assertBranchLimit to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(RepoIngestionError);
      expect((err as RepoIngestionError).code).toBe("TOO_MANY_BRANCHES");
    }
  });

  it("throws TOO_MANY_COMMITS when branch commits exceed 100", () => {
    try {
      assertCommitLimit("feat/large", MAX_COMMITS_PER_BRANCH + 1);
      expect.fail("Expected assertCommitLimit to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(RepoIngestionError);
      const repoErr = err as RepoIngestionError;
      expect(repoErr.code).toBe("TOO_MANY_COMMITS");
      expect(repoErr.message).toContain("feat/large");
    }
  });

  it("throws REPO_TOO_LARGE when size exceeds 50 MB", () => {
    try {
      assertSizeLimit(MAX_REPO_BYTES + 1);
      expect.fail("Expected assertSizeLimit to throw");
    } catch (err) {
      expect(err).toBeInstanceOf(RepoIngestionError);
      expect((err as RepoIngestionError).code).toBe("REPO_TOO_LARGE");
    }
  });

  it("measures directory size and cleans up partial directories", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "git-limit-test-"));
    const nestedDir = path.join(tempDir, "nested");
    await fs.mkdir(nestedDir, { recursive: true });
    await fs.writeFile(path.join(tempDir, "a.bin"), Buffer.alloc(1024));
    await fs.writeFile(path.join(nestedDir, "b.bin"), Buffer.alloc(2048));

    const size = await getDirectorySizeBytes(tempDir);
    expect(size).toBe(3072);

    await removeDirectorySafe(tempDir);
    const sizeAfterCleanup = await getDirectorySizeBytes(tempDir);
    expect(sizeAfterCleanup).toBe(0);
  });
});
