import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import git from "isomorphic-git";
import { afterAll, describe, expect, it } from "vitest";
import {
  analyzeRepositoryModules,
  generateModuleSummary,
} from "../analyzer";

const tempDirs: string[] = [];

async function createGitFixture(
  files: Record<string, string>,
  defaultBranch = "main"
): Promise<string> {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "mod-analyzer-"));
  tempDirs.push(dir);
  await git.init({ fs, dir, defaultBranch });

  for (const [relPath, content] of Object.entries(files)) {
    const full = path.join(dir, relPath);
    await fsp.mkdir(path.dirname(full), { recursive: true });
    await fsp.writeFile(full, content, "utf8");
    await git.add({ fs, dir, filepath: relPath });
  }

  await git.commit({
    fs,
    dir,
    message: "chore: initial fixture",
    author: {
      name: "Test",
      email: "test@example.com",
      timestamp: 1_700_000_000,
      timezoneOffset: 0,
    },
  });

  return dir;
}

describe("Module dependency analyzer (default branch, no AI for structure)", () => {
  afterAll(async () => {
    for (const dir of tempDirs) {
      await fsp.rm(dir, { recursive: true, force: true });
    }
  });

  it("detects src/* and packages/* modules and resolves JS/TS relative, tsconfig paths, and workspace imports", async () => {
    const repoDir = await createGitFixture({
      "package.json": JSON.stringify({
        name: "monorepo-root",
        workspaces: ["packages/*"],
      }),
      "tsconfig.json": JSON.stringify({
        compilerOptions: {
          baseUrl: ".",
          paths: {
            "@/*": ["src/*"],
          },
        },
      }),
      "packages/shared/package.json": JSON.stringify({
        name: "@acme/shared",
      }),
      "packages/shared/src/index.ts": "export const VERSION = '1.0.0';\n",
      "src/core/engine.ts": [
        "import { VERSION } from '@acme/shared';",
        "export function run() { return VERSION; }",
      ].join("\n"),
      "src/utils/logger.ts": "export function log(msg: string) { return msg; }\n",
      "src/app/main.ts": [
        "import { run } from '../core/engine';",
        "import { log } from '@/utils/logger';",
        "const lazy = () => import('../utils/logger');",
        "const req = require('@acme/shared');",
        "export { run } from '../core/engine';",
        "export const boot = () => [run(), log('ok'), lazy, req];",
      ].join("\n"),
    });

    const result = await analyzeRepositoryModules(repoDir, "main");
    const moduleNames = result.modules.map((m) => m.name).sort();
    expect(moduleNames).toEqual([
      "packages/shared",
      "src/app",
      "src/core",
      "src/utils",
    ]);

    const appMod = result.modules.find((m) => m.name === "src/app")!;
    const coreMod = result.modules.find((m) => m.name === "src/core")!;
    const utilsMod = result.modules.find((m) => m.name === "src/utils")!;
    const sharedMod = result.modules.find((m) => m.name === "packages/shared")!;

    expect(appMod.fileCount).toBe(1);
    expect(appMod.linesOfCode).toBe(6);
    expect(appMod.language).toBe("TypeScript");

    const appToCore = result.dependencies.find(
      (d) => d.sourceId === appMod.id && d.targetId === coreMod.id
    );
    const appToUtils = result.dependencies.find(
      (d) => d.sourceId === appMod.id && d.targetId === utilsMod.id
    );
    const appToShared = result.dependencies.find(
      (d) => d.sourceId === appMod.id && d.targetId === sharedMod.id
    );
    const coreToShared = result.dependencies.find(
      (d) => d.sourceId === coreMod.id && d.targetId === sharedMod.id
    );

    expect(appToCore?.importCount).toBe(2); // import + export-from
    expect(appToUtils?.importCount).toBe(2); // tsconfig @/* + dynamic import()
    expect(appToShared?.importCount).toBe(1); // require('@acme/shared')
    expect(coreToShared?.importCount).toBe(1);
    expect(appToCore?.exampleFiles?.[0]).toContain("src/app/main.ts");
  });

  it("parses Python absolute and relative imports across modules", async () => {
    const repoDir = await createGitFixture({
      "core/__init__.py": "",
      "core/db.py": "def connect():\n    return True\n",
      "api/__init__.py": "",
      "api/routes.py": [
        "import core.db",
        "from ..core.db import connect",
        "def handler():",
        "    return connect()",
      ].join("\n"),
    });

    const result = await analyzeRepositoryModules(repoDir, "main");
    const apiMod = result.modules.find((m) => m.name === "api")!;
    const coreMod = result.modules.find((m) => m.name === "core")!;

    expect(apiMod.language).toBe("Python");
    expect(coreMod.fileCount).toBe(2);

    const edge = result.dependencies.find(
      (d) => d.sourceId === apiMod.id && d.targetId === coreMod.id
    );
    expect(edge).toBeDefined();
    expect(edge?.importCount).toBe(2);
  });

  it("parses Java package declarations and import statements", async () => {
    const repoDir = await createGitFixture({
      "model/src/com/example/model/User.java": [
        "package com.example.model;",
        "public class User { }",
      ].join("\n"),
      "service/src/com/example/service/UserService.java": [
        "package com.example.service;",
        "import com.example.model.User;",
        "public class UserService { User u; }",
      ].join("\n"),
    });

    const result = await analyzeRepositoryModules(repoDir, "main");
    const modelMod = result.modules.find((m) => m.name === "model")!;
    const serviceMod = result.modules.find((m) => m.name === "service")!;

    expect(modelMod.language).toBe("Java");
    expect(serviceMod.language).toBe("Java");

    const edge = result.dependencies.find(
      (d) => d.sourceId === serviceMod.id && d.targetId === modelMod.id
    );
    expect(edge).toBeDefined();
    expect(edge?.importCount).toBe(1);
    expect(edge?.symbols).toContain("User");
  });

  it("falls back cleanly to folder structure for unsupported languages and generates deterministic summaries", async () => {
    const originalKey = process.env.LLM_API_KEY;
    process.env.LLM_API_KEY = "";
    try {
      const repoDir = await createGitFixture({
        "engine/main.rs": "fn main() {\n    println!(\"hi\");\n}\n",
        "docs/guide.md": "# Guide\nSome docs\n",
      });

      const result = await analyzeRepositoryModules(repoDir, "main");
      expect(result.modules.map((m) => m.name).sort()).toEqual([
        "docs",
        "engine",
      ]);
      expect(result.dependencies).toEqual([]);

      const engineMod = result.modules.find((m) => m.name === "engine")!;
      expect(engineMod.language).toBe("Rust");
      expect(engineMod.fileCount).toBe(1);
      expect(engineMod.linesOfCode).toBe(4);

      const summary = await generateModuleSummary(
        engineMod,
        result.moduleFiles[engineMod.id],
        [],
        [],
        result.headSha
      );
      expect(summary.source).toBe("fallback");
      expect(summary.summary).toContain("engine/main.rs");
    } finally {
      process.env.LLM_API_KEY = originalKey;
    }
  });
});
