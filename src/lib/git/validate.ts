import { RepoErrors } from "./errors";

/** Normalized components of a validated public GitHub repository URL. */
export interface ParsedGitHubRepo {
  owner: string;
  repo: string;
  fullName: string;
  /** Canonical web URL: https://github.com/<owner>/<repo> */
  canonicalUrl: string;
  /** Git HTTP clone URL: https://github.com/<owner>/<repo>.git */
  cloneUrl: string;
  /** Filesystem-safe cache folder name: <owner>__<repo> */
  cacheKey: string;
}

const OWNER_REGEX = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const REPO_REGEX = /^[A-Za-z0-9_.-]{1,100}$/;
const TOKEN_PATTERN = /(ghp_|github_pat_|gho_|ghu_|ghs_|ghr_)/i;

/**
 * Validates and normalizes a public GitHub repository URL.
 * Accepts `https://github.com/owner/repo` or `github.com/owner/repo`
 * with optional `.git` suffix and optional trailing slash.
 * Rejects tokens, embedded credentials, query strings, non-GitHub hosts, and extra path segments.
 */
export function parsePublicGitHubUrl(rawInput: string): ParsedGitHubRepo {
  if (typeof rawInput !== "string") {
    throw RepoErrors.invalidUrl();
  }

  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw RepoErrors.invalidUrl("Repository URL cannot be empty.");
  }

  if (TOKEN_PATTERN.test(trimmed) || trimmed.includes("@")) {
    throw RepoErrors.invalidUrl(
      "Embedded credentials or GitHub tokens are not allowed."
    );
  }

  const withScheme = trimmed.startsWith("github.com/")
    ? `https://${trimmed}`
    : trimmed;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw RepoErrors.invalidUrl();
  }

  if (parsed.protocol !== "https:") {
    throw RepoErrors.invalidUrl("Only https://github.com URLs are supported.");
  }

  if (parsed.hostname.toLowerCase() !== "github.com") {
    throw RepoErrors.invalidUrl("Only github.com repositories are supported.");
  }

  if (parsed.username || parsed.password) {
    throw RepoErrors.invalidUrl(
      "Embedded credentials or GitHub tokens are not allowed."
    );
  }

  if (parsed.search || parsed.hash) {
    throw RepoErrors.invalidUrl(
      "Query parameters and URL fragments are not allowed."
    );
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length !== 2) {
    throw RepoErrors.invalidUrl(
      "URL must point directly to a repository: https://github.com/owner/repo."
    );
  }

  const owner = segments[0];
  let repo = segments[1];
  if (repo.endsWith(".git")) {
    repo = repo.slice(0, -4);
  }

  if (!OWNER_REGEX.test(owner)) {
    throw RepoErrors.invalidUrl(`Invalid GitHub owner name: "${owner}".`);
  }

  if (!REPO_REGEX.test(repo) || repo === "." || repo === "..") {
    throw RepoErrors.invalidUrl(`Invalid GitHub repository name: "${repo}".`);
  }

  const fullName = `${owner}/${repo}`;
  return {
    owner,
    repo,
    fullName,
    canonicalUrl: `https://github.com/${fullName}`,
    cloneUrl: `https://github.com/${fullName}.git`,
    cacheKey: `${owner}__${repo}`,
  };
}
