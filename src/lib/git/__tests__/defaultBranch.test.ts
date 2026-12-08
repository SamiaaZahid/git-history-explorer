import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import git from "isomorphic-git";
import { afterAll, describe, expect, it } from "vitest";
import { analyzeRepositoryModules } from "@/lib/modules/analyzer";
import { buildCommitGraph } from "../graph";
import { resolveDefaultBranchName } from "../ingest";

const tempDirs: string[] = [];

async function makeFixtureRepo(defaultBranch: string): Promise<{
  dir: string;
  headSha: string;
}> {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "default-branch-"));
  tempDirs.push(dir);

  await git.init({ fs, dir, defaultBranch });
  await fsp.mkdir(path.join(dir, "src"), { recursive: true });
  await fsp.writeFile(
    path.join(dir, "src/index.ts"),
    `export const branch = "${defaultBranch}";\n`,
    "utf8"
  );
  await git.add({ fs, dir, filepath: "src/index.ts" });
  const headSha = await git.commit({
    fs,
    dir,
    message: `chore: init on ${defaultBranch}`,
    author: {
      name: "Tester",
      email: "tester@example.com",
      timestamp: 1_700_000_000,
      timezoneOffset: 0,
    },
  });

  return { dir, headSha };
}

describe("Dynamic default branch resolution", () => {
  afterAll(async () => {
    for (const dir of tempDirs) {
      await fsp.rm(dir, { recursive: true, force: true });
    }
  });

  it("resolves default branch from symref, then main, master, develop, and first branch", () => {
    expect(
      resolveDefaultBranchName(["main", "trunk"], "refs/heads/trunk")
    ).toBe("trunk");
    expect(
      resolveDefaultBranchName(["feature", "main", "master"])
    ).toBe("main");
    expect(
      resolveDefaultBranchName(["feature", "master", "develop"])
    ).toBe("master");
    expect(
      resolveDefaultBranchName(["feature", "develop"])
    ).toBe("develop");
    expect(
      resolveDefaultBranchName(["release-v1", "alpha"])
    ).toBe("release-v1");
  });

  it.each(["main", "master", "trunk"])(
    "builds commit graph and module map for fixture with default branch '%s'",
    async (branchName) => {
      const { dir } = await makeFixtureRepo(branchName);
      const graph = await buildCommitGraph(dir, {
        defaultBranch: branchName,
        enforceLimits: true,
      });

      const defaultBranch = graph.branches.find((b) => b.isDefault);
      expect(defaultBranch?.name).toBe(branchName);
      expect(graph.commits).toHaveLength(1);

      const modules = await analyzeRepositoryModules(dir, branchName, graph.commits);
      expect(modules.defaultBranch).toBe(branchName);
      expect(modules.modules.length).toBeGreaterThan(0);
    }
  );

  it("handles detached HEAD repositories without crashing", async () => {
    const { dir, headSha } = await makeFixtureRepo("trunk");
    // Delete the branch ref and point HEAD directly to the commit SHA.
    await git.deleteRef({ fs, dir, ref: "refs/heads/trunk" });
    await fsp.writeFile(path.join(dir, ".git", "HEAD"), `${headSha}\n`, "utf8");

    const graph = await buildCommitGraph(dir, { enforceLimits: true });
    expect(graph.branches[0].name).toBe("HEAD");
    expect(graph.commits).toHaveLength(1);

    const modules = await analyzeRepositoryModules(dir, "HEAD", graph.commits);
    expect(modules.modules.length).toBeGreaterThan(0);
  });

  it("throws EMPTY_REPO for an empty repository with no commits", async () => {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "empty-repo-"));
    tempDirs.push(dir);
    await git.init({ fs, dir, defaultBranch: "main" });

    await expect(
      buildCommitGraph(dir, { enforceLimits: true })
    ).rejects.toMatchObject({
      code: "EMPTY_REPO",
    });
  });
});
