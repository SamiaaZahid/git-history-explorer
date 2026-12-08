import { afterEach, describe, expect, it } from "vitest";
import {
  _resetDbSchemaStateForTests,
  ensureDbSchema,
  isDatabaseConfigured,
  listReposFromDb,
  readModuleSnapshotFromDb,
  readRepoManifestFromDb,
  saveModuleSnapshotToDb,
  saveRepoManifestToDb,
} from "../neon";
import type { CachedRepoManifest } from "@/lib/git/ingest";
import type { ModuleAnalysisResult } from "@/lib/modules/analyzer";

describe("Neon PostgreSQL persistence with graceful .cache/ fallback", () => {
  const originalDbUrl = process.env.DATABASE_URL;

  afterEach(() => {
    process.env.DATABASE_URL = originalDbUrl;
    _resetDbSchemaStateForTests();
  });

  const sampleManifest: CachedRepoManifest = {
    url: "https://github.com/acme/demo",
    headSha: "abcdef1234567890",
    cachedAt: "2026-12-08T00:00:00.000Z",
    summary: {
      owner: "acme",
      name: "demo",
      fullName: "acme/demo",
      url: "https://github.com/acme/demo",
      description: "Demo",
      defaultBranch: "main",
      totalCommits: 1,
      totalBranches: 1,
      totalContributors: 1,
      totalFiles: 1,
      primaryLanguage: "TypeScript",
      analyzedAt: "2026-12-08T00:00:00.000Z",
    },
    branches: [],
    commits: [],
  };

  const sampleModules: ModuleAnalysisResult = {
    defaultBranch: "main",
    headSha: "abcdef1234567890",
    analyzedAt: "2026-12-08T00:00:00.000Z",
    modules: [],
    dependencies: [],
    moduleFiles: {},
  };

  it("reports unconfigured and gracefully falls back when DATABASE_URL is unset", async () => {
    delete process.env.DATABASE_URL;
    _resetDbSchemaStateForTests();

    expect(isDatabaseConfigured()).toBe(false);
    expect(await ensureDbSchema()).toBe(false);
    expect(await saveRepoManifestToDb("acme__demo", sampleManifest)).toBe(false);
    expect(await readRepoManifestFromDb("acme__demo")).toBeNull();
    expect(await listReposFromDb()).toEqual([]);
    expect(await saveModuleSnapshotToDb("acme__demo", sampleModules)).toBe(false);
    expect(await readModuleSnapshotFromDb("acme__demo", "abcdef1234567890")).toBeNull();
  });

  it("gracefully falls back without throwing when DATABASE_URL is unreachable or invalid", async () => {
    process.env.DATABASE_URL = "postgresql://user:pass@127.0.0.1:1/nonexistent";
    _resetDbSchemaStateForTests();

    expect(isDatabaseConfigured()).toBe(true);
    expect(await saveRepoManifestToDb("acme__demo", sampleManifest)).toBe(false);
    expect(await readRepoManifestFromDb("acme__demo")).toBeNull();
    expect(await listReposFromDb()).toEqual([]);
  });
});
