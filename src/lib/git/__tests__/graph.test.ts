import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import git from "isomorphic-git";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  buildCommitGraph,
  filterCommits,
  getCommitDetail,
  type CommitGraphData,
} from "../graph";

interface FixtureCommits {
  rootSha: string;
  featMergedSha: string;
  mainSecondSha: string;
  mergeSha: string;
  unmergedSha: string;
}

async function commitFile(
  dir: string,
  filePath: string,
  content: string,
  message: string,
  author: { name: string; email: string; timestamp: number },
  parent?: string[]
): Promise<string> {
  const fullPath = path.join(dir, filePath);
  await fsp.mkdir(path.dirname(fullPath), { recursive: true });
  await fsp.writeFile(fullPath, content, "utf8");
  await git.add({ fs, dir, filepath: filePath });

  const tree = await git.writeTree({
    fs,
    dir,
    tree: undefined as never,
  }).catch(() => undefined);
  void tree;

  return git.commit({
    fs,
    dir,
    message,
    author: {
      name: author.name,
      email: author.email,
      timestamp: author.timestamp,
      timezoneOffset: 0,
    },
    ...(parent ? { parent } : {}),
  });
}

describe("commit and branch graph data layer", () => {
  let repoDir = "";
  let fixture: FixtureCommits;
  let graph: CommitGraphData;

  beforeAll(async () => {
    repoDir = await fsp.mkdtemp(path.join(os.tmpdir(), "git-graph-fixture-"));
    await git.init({ fs, dir: repoDir, defaultBranch: "main" });

    // 1. Root commit on main
    await fsp.writeFile(path.join(repoDir, "README.md"), "# Fixture\n", "utf8");
    await git.add({ fs, dir: repoDir, filepath: "README.md" });
    const rootSha = await commitFile(
      repoDir,
      "src/core/index.ts",
      "export const version = 1;\n",
      "chore: initial core setup",
      { name: "Alice", email: "alice@example.com", timestamp: 1_700_000_000 }
    );

    // 2. Branch feat/merged from root
    await git.branch({ fs, dir: repoDir, ref: "feat/merged", object: rootSha });
    await git.checkout({ fs, dir: repoDir, ref: "feat/merged" });
    const featMergedSha = await commitFile(
      repoDir,
      "src/auth/login.ts",
      "export function login() {\n  return true;\n}\n",
      "feat(auth): add login helper\n\nNeeded for session tests.",
      { name: "Bob", email: "bob@example.com", timestamp: 1_700_001_000 }
    );

    // 3. Advance main
    await git.checkout({ fs, dir: repoDir, ref: "main" });
    const mainSecondSha = await commitFile(
      repoDir,
      "src/core/index.ts",
      "export const version = 2;\nexport const ready = true;\n",
      "feat(core): bump version to 2",
      { name: "Alice", email: "alice@example.com", timestamp: 1_700_002_000 }
    );

    // 4. Create 2-parent merge commit on main merging feat/merged
    await fsp.mkdir(path.join(repoDir, "src/auth"), { recursive: true });
    await fsp.writeFile(
      path.join(repoDir, "src/auth/login.ts"),
      "export function login() {\n  return true;\n}\n",
      "utf8"
    );
    await git.add({ fs, dir: repoDir, filepath: "src/auth/login.ts" });
    const mergeSha = await git.commit({
      fs,
      dir: repoDir,
      message: "merge: integrate feat/merged into main",
      parent: [mainSecondSha, featMergedSha],
      author: {
        name: "Alice",
        email: "alice@example.com",
        timestamp: 1_700_003_000,
        timezoneOffset: 0,
      },
    });

    // 5. Create unmerged branch feat/unmerged from root
    await git.branch({
      fs,
      dir: repoDir,
      ref: "feat/unmerged",
      object: rootSha,
    });
    await git.checkout({ fs, dir: repoDir, ref: "feat/unmerged" });
    const unmergedSha = await commitFile(
      repoDir,
      "src/workers/pool.ts",
      "export const maxWorkers = 4;\n",
      "feat(workers): add worker pool",
      { name: "Carol", email: "carol@example.com", timestamp: 1_700_004_000 }
    );

    fixture = {
      rootSha,
      featMergedSha,
      mainSecondSha,
      mergeSha,
      unmergedSha,
    };

    graph = await buildCommitGraph(repoDir, {
      defaultBranch: "main",
      enforceLimits: true,
    });
  });

  afterAll(async () => {
    if (repoDir) {
      await fsp.rm(repoDir, { recursive: true, force: true });
    }
  });

  it("discovers all branches including unmerged branches and assigns distinct lanes", () => {
    expect(graph.branches.map((b) => b.name)).toEqual([
      "main",
      "feat/merged",
      "feat/unmerged",
    ]);
    expect(graph.branches.map((b) => b.laneIndex)).toEqual([0, 1, 2]);
    expect(graph.branches[0].isDefault).toBe(true);
  });

  it("marks merge commits, preserves all parents, and tracks branch containment", () => {
    const mergeCommit = graph.commits.find((c) => c.hash === fixture.mergeSha);
    expect(mergeCommit).toBeDefined();
    expect(mergeCommit?.isMerge).toBe(true);
    expect(mergeCommit?.parents).toEqual([
      fixture.mainSecondSha,
      fixture.featMergedSha,
    ]);
    expect(mergeCommit?.branches).toEqual(["main"]);

    const rootCommit = graph.commits.find((c) => c.hash === fixture.rootSha);
    expect(rootCommit?.branches).toEqual(
      expect.arrayContaining(["main", "feat/merged", "feat/unmerged"])
    );

    const unmergedCommit = graph.commits.find(
      (c) => c.hash === fixture.unmergedSha
    );
    expect(unmergedCommit?.branches).toEqual(["feat/unmerged"]);
    expect(unmergedCommit?.email).toBe("carol@example.com");
  });

  it("filters commits by branch, author, date range, file, text, and paginates", () => {
    const byBranch = filterCommits(graph.commits, { branch: "feat/unmerged" });
    expect(byBranch.commits.map((c) => c.hash)).toEqual([
      fixture.unmergedSha,
      fixture.rootSha,
    ]);

    const byAuthor = filterCommits(graph.commits, { author: "bob" });
    expect(byAuthor.commits.map((c) => c.hash)).toEqual([
      fixture.featMergedSha,
    ]);

    const byFile = filterCommits(graph.commits, { file: "src/workers/pool.ts" });
    expect(byFile.commits.map((c) => c.hash)).toEqual([fixture.unmergedSha]);

    const byText = filterCommits(graph.commits, { text: "session tests" });
    expect(byText.commits.map((c) => c.hash)).toEqual([fixture.featMergedSha]);

    const byDate = filterCommits(graph.commits, {
      dateFrom: new Date(1_700_002_500 * 1000).toISOString(),
      dateTo: new Date(1_700_003_500 * 1000).toISOString(),
    });
    expect(byDate.commits.map((c) => c.hash)).toEqual([fixture.mergeSha]);

    const page1 = filterCommits(graph.commits, { page: 1, limit: 2 });
    expect(page1.commits).toHaveLength(2);
    expect(page1.total).toBe(5);
    expect(page1.hasMore).toBe(true);

    const page3 = filterCommits(graph.commits, { page: 3, limit: 2 });
    expect(page3.commits).toHaveLength(1);
    expect(page3.hasMore).toBe(false);
  });

  it("resolves short and full hashes in getCommitDetail with file diffs and touched modules", async () => {
    const shortDetail = await getCommitDetail(
      repoDir,
      fixture.unmergedSha.slice(0, 7),
      graph
    );
    expect(shortDetail.commit.hash).toBe(fixture.unmergedSha);
    expect(shortDetail.branches).toEqual(["feat/unmerged"]);
    expect(shortDetail.touchedModules).toEqual(["src/workers"]);
    expect(shortDetail.files).toEqual([
      {
        path: "src/workers/pool.ts",
        status: "added",
        additions: 1,
        deletions: 0,
      },
    ]);

    const mergeDetail = await getCommitDetail(repoDir, fixture.mergeSha, graph);
    expect(mergeDetail.parents).toEqual([
      fixture.mainSecondSha,
      fixture.featMergedSha,
    ]);
  });
});
