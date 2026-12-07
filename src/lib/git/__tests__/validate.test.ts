import { describe, expect, it } from "vitest";
import { RepoIngestionError } from "../errors";
import { parsePublicGitHubUrl } from "../validate";

describe("parsePublicGitHubUrl", () => {
  it("accepts standard https://github.com/owner/repo URLs", () => {
    const result = parsePublicGitHubUrl("https://github.com/vercel/next.js");
    expect(result).toEqual({
      owner: "vercel",
      repo: "next.js",
      fullName: "vercel/next.js",
      canonicalUrl: "https://github.com/vercel/next.js",
      cloneUrl: "https://github.com/vercel/next.js.git",
      cacheKey: "vercel__next.js",
    });
  });

  it("accepts optional .git suffix and trailing slash", () => {
    const withGit = parsePublicGitHubUrl(
      "https://github.com/pmndrs/zustand.git/"
    );
    expect(withGit.fullName).toBe("pmndrs/zustand");
    expect(withGit.cacheKey).toBe("pmndrs__zustand");

    const withSlash = parsePublicGitHubUrl("github.com/xyflow/xyflow/");
    expect(withSlash.canonicalUrl).toBe("https://github.com/xyflow/xyflow");
  });

  it("rejects embedded tokens and credentials", () => {
    expect(() =>
      parsePublicGitHubUrl("https://ghp_1234567890abcdef@github.com/a/b")
    ).toThrow(RepoIngestionError);

    expect(() =>
      parsePublicGitHubUrl("https://user:pass@github.com/a/b")
    ).toThrow(RepoIngestionError);

    expect(() =>
      parsePublicGitHubUrl("https://github.com/a/b?token=secret")
    ).toThrow(RepoIngestionError);
  });

  it("rejects non-GitHub hosts, non-HTTPS schemes, and deep paths", () => {
    for (const bad of [
      "",
      "http://github.com/owner/repo",
      "https://gitlab.com/owner/repo",
      "https://github.com.evil.com/owner/repo",
      "https://github.com/owner",
      "https://github.com/owner/repo/tree/main",
      "git@github.com:owner/repo.git",
    ]) {
      expect(() => parsePublicGitHubUrl(bad)).toThrow(RepoIngestionError);
    }
  });
});
