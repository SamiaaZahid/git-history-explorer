import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { answerRepoQuestion } from "@/lib/ai/grounding";
import { computeRepoInsights } from "@/lib/git/insights";
import type { ModuleAnalysisResult } from "@/lib/modules/analyzer";
import type { Commit, RepoSummary } from "@/lib/types";

describe("Strict grounding, citations, and insights calculations", () => {
  const originalKey = process.env.LLM_API_KEY;

  beforeAll(() => {
    process.env.LLM_API_KEY = "";
  });

  afterAll(() => {
    process.env.LLM_API_KEY = originalKey;
  });

  const summary: RepoSummary = {
    owner: "acme",
    name: "widget",
    fullName: "acme/widget",
    url: "https://github.com/acme/widget",
    description: "Acme widget repository",
    defaultBranch: "main",
    totalCommits: 2,
    totalBranches: 1,
    totalContributors: 2,
    totalFiles: 2,
    primaryLanguage: "TypeScript",
    analyzedAt: "2026-12-08T00:00:00.000Z",
  };

  const commits: Commit[] = [
    {
      hash: "1111111111111111111111111111111111111111",
      shortHash: "1111111",
      message: "feat(auth): add token verification",
      body: "Prevents unauthorized session access.",
      author: "Alice",
      authorInitials: "AL",
      date: "2026-12-01T10:00:00Z",
      branch: "main",
      parents: [],
      filesChanged: 1,
      insertions: 25,
      deletions: 2,
      files: ["src/auth/verify.ts"],
    },
    {
      hash: "2222222222222222222222222222222222222222",
      shortHash: "2222222",
      message: "fix(auth): handle expired tokens",
      author: "Bob",
      authorInitials: "BO",
      date: "2026-12-02T12:00:00Z",
      branch: "main",
      parents: ["1111111111111111111111111111111111111111"],
      filesChanged: 2,
      insertions: 10,
      deletions: 4,
      files: ["src/auth/verify.ts", "src/api/login.ts"],
    },
  ];

  const analysis: ModuleAnalysisResult = {
    defaultBranch: "main",
    headSha: "2222222222222222222222222222222222222222",
    analyzedAt: "2026-12-08T00:00:00.000Z",
    modules: [
      {
        id: "mod-src-auth",
        name: "src/auth",
        path: "src/auth",
        description: "Auth module",
        layer: "core",
        fileCount: 1,
        linesOfCode: 45,
        commitCount: 2,
        language: "TypeScript",
      },
      {
        id: "mod-src-api",
        name: "src/api",
        path: "src/api",
        description: "API module",
        layer: "entry",
        fileCount: 1,
        linesOfCode: 30,
        commitCount: 1,
        language: "TypeScript",
      },
    ],
    dependencies: [],
    moduleFiles: {
      "mod-src-auth": [
        { path: "src/auth/verify.ts", language: "TypeScript", lines: 45 },
      ],
      "mod-src-api": [
        { path: "src/api/login.ts", language: "TypeScript", lines: 30 },
      ],
    },
  };

  it("cites matching commit SHAs and files in rule-based fallback without LLM_API_KEY", async () => {
    const result = await answerRepoQuestion(
      "How does auth token verification work?",
      summary,
      commits,
      analysis
    );

    expect(result.source).toBe("fallback");
    expect(result.model).toBe("rule-based");
    expect(result.answer).toContain("[1111111]");
    expect(result.answer).toContain("Prevents unauthorized session access.");
    expect(result.citations.some((c) => c.kind === "commit" && c.label === "1111111")).toBe(true);
    expect(result.citations.some((c) => c.kind === "file" && c.ref === "src/auth/verify.ts")).toBe(true);
  });

  it("returns explicit insufficient-evidence fallback when query has no matching commits or files", async () => {
    const result = await answerRepoQuestion(
      "Where is the kubernetes helm chart configured?",
      summary,
      commits,
      analysis
    );

    expect(result.source).toBe("fallback");
    expect(result.citations).toEqual([]);
    expect(result.answer).toContain("Not enough evidence in the analyzed repository");
  });

  it("computes accurate contributor, hotspot, activity, and language insights", () => {
    const insights = computeRepoInsights(summary, commits, analysis);

    expect(insights.contributors).toHaveLength(2);
    expect(insights.contributors[0].name).toBe("Alice");
    expect(insights.contributors[0].additions).toBe(25);
    expect(insights.hotspots[0].path).toBe("src/auth/verify.ts");
    expect(insights.hotspots[0].churnCommits).toBe(2);
    expect(insights.hotspots[0].authors).toBe(2);
    expect(insights.hotspots[0].lines).toBe(45);
    expect(insights.languages[0]).toMatchObject({
      name: "TypeScript",
      files: 2,
      percentage: 100,
    });
    expect(insights.commitActivity).toHaveLength(2);
  });
});
