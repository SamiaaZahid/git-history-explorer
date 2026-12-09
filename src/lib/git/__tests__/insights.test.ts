import { describe, expect, it } from "vitest";
import { computeRepoInsights } from "../insights";
import type { ModuleAnalysisResult } from "@/lib/modules/analyzer";
import type { Commit, RepoSummary } from "@/lib/types";

const BASE_SUMMARY: RepoSummary = {
  owner: "acme",
  name: "widget",
  fullName: "acme/widget",
  url: "https://github.com/acme/widget",
  description: "Test repository",
  defaultBranch: "main",
  totalCommits: 4,
  totalBranches: 1,
  totalContributors: 4,
  totalFiles: 3,
  primaryLanguage: "TypeScript",
  analyzedAt: "2026-12-09T00:00:00Z",
};

const EMPTY_MODULES: ModuleAnalysisResult = {
  defaultBranch: "main",
  headSha: "1111111111111111111111111111111111111111",
  analyzedAt: "2026-12-09T00:00:00Z",
  modules: [],
  dependencies: [],
  moduleFiles: {},
};

function makeCommit(
  hash: string,
  author: string,
  email: string | undefined,
  files: string[]
): Commit {
  return {
    hash,
    shortHash: hash.slice(0, 7),
    message: "feat: update module",
    author,
    email,
    authorInitials: author.slice(0, 2).toUpperCase(),
    date: "2026-12-08T12:00:00Z",
    branch: "main",
    parents: [],
    filesChanged: files.length,
    insertions: 10,
    deletions: 2,
    files,
  };
}

describe("computeRepoInsights contributor GitHub identity & avatar resolution", () => {
  it("resolves GitHub username and avatar URLs from Git author metadata", () => {
    const commits: Commit[] = [
      makeCommit(
        "1111111111111111111111111111111111111111",
        "Alice Dev",
        "424242+alice-gh@users.noreply.github.com",
        ["src/index.ts"]
      ),
      makeCommit(
        "2222222222222222222222222222222222222222",
        "Bob Dev",
        "bob-gh@users.noreply.github.com",
        ["src/app.ts"]
      ),
      makeCommit(
        "3333333333333333333333333333333333333333",
        "octocat",
        "octocat@example.com",
        ["src/utils.ts"]
      ),
      makeCommit(
        "4444444444444444444444444444444444444444",
        "Jane Doe",
        "jane@example.com",
        ["README.md"]
      ),
    ];

    const insights = computeRepoInsights(BASE_SUMMARY, commits, EMPTY_MODULES);
    const byName = new Map(insights.contributors.map((c) => [c.name, c]));

    expect(byName.get("Alice Dev")?.githubUsername).toBe("alice-gh");
    expect(byName.get("Alice Dev")?.avatarUrl).toBe(
      "https://avatars.githubusercontent.com/u/424242?s=64&v=4"
    );

    expect(byName.get("Bob Dev")?.githubUsername).toBe("bob-gh");
    expect(byName.get("Bob Dev")?.avatarUrl).toBe(
      "https://github.com/bob-gh.png?size=64"
    );

    expect(byName.get("octocat")?.githubUsername).toBe("octocat");
    expect(byName.get("octocat")?.avatarUrl).toBe(
      "https://github.com/octocat.png?size=64"
    );

    expect(byName.get("Jane Doe")?.githubUsername).toBeUndefined();
    expect(byName.get("Jane Doe")?.avatarUrl).toMatch(
      /^https:\/\/www\.gravatar\.com\/avatar\/[a-f0-9]{64}\?s=64&d=404$/
    );
  });
});
