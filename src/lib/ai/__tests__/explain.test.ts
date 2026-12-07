import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import git from "isomorphic-git";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildCommitGraph, type CommitGraphData } from "@/lib/git/graph";
import {
  buildSizeLimitedDiff,
  explainCommit,
  explainRange,
} from "../explain";
import { buildAiCacheKey, readAiCache, writeAiCache } from "../llm";

describe("AI commit & range explanations and fallback", () => {
  let repoDir = "";
  let commitNoReason = "";
  let commitWithReason = "";
  let graph: CommitGraphData;
  const originalKey = process.env.LLM_API_KEY;

  beforeAll(async () => {
    process.env.LLM_API_KEY = "";
    repoDir = await fsp.mkdtemp(path.join(os.tmpdir(), "ai-explain-fixture-"));
    await git.init({ fs, dir: repoDir, defaultBranch: "main" });

    // Commit 1: no reason body, includes a large file to test diff truncation
    const largeContent = Array.from(
      { length: 80 },
      (_, idx) => `export const line_${idx} = ${idx};`
    ).join("\n");
    await fsp.mkdir(path.join(repoDir, "src/core"), { recursive: true });
    await fsp.writeFile(path.join(repoDir, "src/core/big.ts"), largeContent, "utf8");
    await fsp.writeFile(
      path.join(repoDir, "src/core/small.ts"),
      Array.from({ length: 12 }, (_, idx) => `export const ok_${idx} = true;`).join(
        "\n"
      ) + "\n",
      "utf8"
    );
    await git.add({ fs, dir: repoDir, filepath: "src/core/big.ts" });
    await git.add({ fs, dir: repoDir, filepath: "src/core/small.ts" });
    commitNoReason = await git.commit({
      fs,
      dir: repoDir,
      message: "feat(core): add big and small modules",
      author: {
        name: "Alice",
        email: "alice@example.com",
        timestamp: 1_700_000_000,
        timezoneOffset: 0,
      },
    });

    // Commit 2: includes explicit reason in commit message body
    await fsp.writeFile(
      path.join(repoDir, "src/core/small.ts"),
      "export const ok = false;\n",
      "utf8"
    );
    await git.add({ fs, dir: repoDir, filepath: "src/core/small.ts" });
    commitWithReason = await git.commit({
      fs,
      dir: repoDir,
      message:
        "fix(core): default ok flag to false\n\nPrevents premature initialization before config loads.",
      author: {
        name: "Bob",
        email: "bob@example.com",
        timestamp: 1_700_001_000,
        timezoneOffset: 0,
      },
    });

    graph = await buildCommitGraph(repoDir, {
      defaultBranch: "main",
      enforceLimits: true,
    });
  });

  afterAll(async () => {
    process.env.LLM_API_KEY = originalKey;
    if (repoDir) {
      await fsp.rm(repoDir, { recursive: true, force: true });
    }
  });

  it("writes and reads disk cache entries keyed by scope and model", async () => {
    const cacheDir = await fsp.mkdtemp(path.join(os.tmpdir(), "ai-cache-test-"));
    try {
      const key = buildAiCacheKey("commit-abc123", "openai/gpt-4o-mini");
      expect(key).toBe("commit-abc123__openai_gpt-4o-mini");

      await writeAiCache(
        "commit-abc123",
        "openai/gpt-4o-mini",
        "cached summary",
        cacheDir
      );
      const hit = await readAiCache<string>(
        "commit-abc123",
        "openai/gpt-4o-mini",
        cacheDir
      );
      expect(hit?.value).toBe("cached summary");
    } finally {
      await fsp.rm(cacheDir, { recursive: true, force: true });
    }
  });

  it("tracks truncated and omitted files when diff exceeds budget", async () => {
    const limited = await buildSizeLimitedDiff(
      repoDir,
      commitNoReason,
      undefined,
      190,
      110
    );
    expect(limited.truncatedFiles.length).toBeGreaterThan(0);
    expect(limited.omittedFiles.length).toBeGreaterThan(0);
  });

  it("produces deterministic rule-based fallback for commits and respects why rules", async () => {
    const noReasonRes = await explainCommit(repoDir, commitNoReason, graph);
    expect(noReasonRes.source).toBe("fallback");
    expect(noReasonRes.summary).toContain("[Rule-based summary — not AI-generated]");
    expect(noReasonRes.summary).toContain(
      "No extended reason was stated in the commit message."
    );

    const withReasonRes = await explainCommit(repoDir, commitWithReason, graph);
    expect(withReasonRes.source).toBe("fallback");
    expect(withReasonRes.summary).toContain(
      "Prevents premature initialization before config loads."
    );
  });

  it("produces deterministic rule-based fallback for commit ranges with exact counts", async () => {
    const rangeRes = await explainRange(repoDir, graph, {
      fromHash: commitNoReason,
      toHash: commitWithReason,
    });
    expect(rangeRes.source).toBe("fallback");
    expect(rangeRes.summary).toContain("[Rule-based summary — not AI-generated]");
    expect(rangeRes.summary).toContain("2 commit(s), 2 unique file(s) touched");
  });
});
