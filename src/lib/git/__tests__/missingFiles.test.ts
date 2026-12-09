import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import git from "isomorphic-git";
import { afterEach, describe, expect, it } from "vitest";
import { buildCommitGraph } from "../graph";
import { detectMissingFiles } from "../missingFiles";

const tempDirs: string[] = [];

async function makeTempRepo(): Promise<string> {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "git-missing-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fsp.rm(dir, { recursive: true, force: true });
    }
  }
});

describe("detectMissingFiles (deterministic Git & AST/import analysis)", () => {
  it("detects deleted Git history files, broken relative imports, and missing standard files", async () => {
    const dir = await makeTempRepo();
    await git.init({ fs, dir, defaultBranch: "main" });

    const author = {
      name: "Ada Lovelace",
      email: "ada@example.com",
      timestamp: 1_700_000_000,
      timezoneOffset: 0,
    };

    await fsp.mkdir(path.join(dir, "src"), { recursive: true });
    await fsp.writeFile(path.join(dir, "README.md"), "# Test Repo\n", "utf8");
    await fsp.writeFile(
      path.join(dir, "src", "obsolete.ts"),
      "export const legacy = 1;\n",
      "utf8"
    );
    await fsp.writeFile(
      path.join(dir, "src", "index.ts"),
      'import { legacy } from "./obsolete";\nexport const val = legacy;\n',
      "utf8"
    );

    await git.add({ fs, dir, filepath: "README.md" });
    await git.add({ fs, dir, filepath: "src/obsolete.ts" });
    await git.add({ fs, dir, filepath: "src/index.ts" });
    await git.commit({
      fs,
      dir,
      author,
      message: "feat: initial files",
    });

    // Second commit deletes src/obsolete.ts and introduces a broken import in src/index.ts
    await fsp.rm(path.join(dir, "src", "obsolete.ts"));
    await fsp.writeFile(
      path.join(dir, "src", "index.ts"),
      'import { missingFn } from "./missingHelper";\nexport const val = missingFn();\n',
      "utf8"
    );
    await git.remove({ fs, dir, filepath: "src/obsolete.ts" });
    await git.add({ fs, dir, filepath: "src/index.ts" });
    const deleteSha = await git.commit({
      fs,
      dir,
      author: { ...author, timestamp: 1_700_001_000 },
      message: "refactor: remove obsolete module",
    });

    const graph = await buildCommitGraph(dir, {
      defaultBranch: "main",
      enforceLimits: false,
    });

    const { report, brokenEdges } = await detectMissingFiles(
      dir,
      "main",
      graph.commits
    );

    // 1. Deleted file from Git history
    expect(report.deletedFiles).toHaveLength(1);
    expect(report.deletedFiles[0]).toMatchObject({
      category: "deleted_from_git",
      path: "src/obsolete.ts",
      commitHash: deleteSha,
      shortHash: deleteSha.slice(0, 7),
      author: "Ada Lovelace",
    });

    // 2. Broken relative import
    expect(report.brokenImports).toHaveLength(1);
    expect(report.brokenImports[0]).toMatchObject({
      category: "broken_import",
      path: "src/missingHelper",
      importedFrom: "src/index.ts",
      specifier: "./missingHelper",
    });
    expect(brokenEdges).toHaveLength(1);
    expect(brokenEdges[0].specifier).toBe("./missingHelper");

    // 3. Missing standard files (.gitignore and LICENSE missing; README.md present)
    const missingStdPaths = report.missingStandardFiles.map((f) => f.path);
    expect(missingStdPaths).toContain(".gitignore");
    expect(missingStdPaths).toContain("LICENSE");
    expect(missingStdPaths).not.toContain("README.md");

    // 4. Tracked file, folder counts, and hierarchical tree
    expect(report.totalTrackedFiles).toBe(2);
    expect(report.totalFolders).toBeGreaterThanOrEqual(1);
    expect(report.tree).toBeDefined();
    const srcNode = report.tree?.find((n) => n.name === "src" && n.type === "dir");
    expect(srcNode).toBeDefined();
    expect(srcNode?.children?.some((c) => c.name === "index.ts" && c.type === "file")).toBe(true);
  }, 15_000);
});
