/**
 * Typed error codes for repository ingestion and validation.
 */
export type RepoErrorCode =
  | "INVALID_URL"
  | "PRIVATE_OR_NOT_FOUND"
  | "EMPTY_REPO"
  | "BRANCH_NOT_FOUND"
  | "CLONE_FAILED"
  | "REPO_TOO_LARGE"
  | "TOO_MANY_BRANCHES"
  | "TOO_MANY_COMMITS"
  | "NETWORK_ERROR"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

/**
 * Structured error thrown by the repository ingestion service,
 * carrying a machine-readable code, HTTP status, and user-facing retry hint.
 */
export class RepoIngestionError extends Error {
  readonly code: RepoErrorCode;
  readonly status: number;
  readonly retryHint: string;

  constructor(
    code: RepoErrorCode,
    message: string,
    retryHint: string,
    status = 400
  ) {
    super(message);
    this.name = "RepoIngestionError";
    this.code = code;
    this.status = status;
    this.retryHint = retryHint;
  }

  toJSON() {
    return {
      code: this.code,
      message: this.message,
      retryHint: this.retryHint,
    };
  }
}

/**
 * Factory helpers for each required ingestion failure mode.
 */
export const RepoErrors = {
  invalidUrl(detail?: string): RepoIngestionError {
    return new RepoIngestionError(
      "INVALID_URL",
      detail ??
        "Invalid GitHub repository URL. Provide a public URL like https://github.com/owner/repo.",
      "Check the URL format (https://github.com/owner/repo) without tokens, query parameters, or extra path segments.",
      400
    );
  },

  privateOrNotFound(): RepoIngestionError {
    return new RepoIngestionError(
      "PRIVATE_OR_NOT_FOUND",
      "This repository is private or does not exist. Only public GitHub repositories are supported.",
      "Verify the repository exists and is public on github.com, then try again.",
      404
    );
  },

  emptyRepo(fullName: string): RepoIngestionError {
    return new RepoIngestionError(
      "EMPTY_REPO",
      `Repository "${fullName}" is empty and has no commits or branches to analyze.`,
      "Choose a public repository with at least one commit.",
      422
    );
  },

  repoTooLarge(actualBytes: number, maxBytes: number): RepoIngestionError {
    const actualMb = (actualBytes / (1024 * 1024)).toFixed(1);
    const maxMb = (maxBytes / (1024 * 1024)).toFixed(0);
    return new RepoIngestionError(
      "REPO_TOO_LARGE",
      `Repository size (${actualMb} MB) exceeds the ${maxMb} MB evaluation limit.`,
      `Select a smaller repository under ${maxMb} MB.`,
      413
    );
  },

  tooManyBranches(count: number, maxBranches: number): RepoIngestionError {
    return new RepoIngestionError(
      "TOO_MANY_BRANCHES",
      `Repository has ${count} branches, exceeding the limit of ${maxBranches} branches.`,
      `Select a repository with at most ${maxBranches} branches.`,
      422
    );
  },

  tooManyCommits(
    branch: string,
    count: number,
    maxCommits: number
  ): RepoIngestionError {
    return new RepoIngestionError(
      "TOO_MANY_COMMITS",
      `Branch "${branch}" has more than ${maxCommits} reachable commits (found ${count}+).`,
      `Select a repository where each branch has at most ${maxCommits} commits.`,
      422
    );
  },

  rateLimited(): RepoIngestionError {
    return new RepoIngestionError(
      "RATE_LIMITED",
      "GitHub rate-limited the unauthenticated clone request.",
      "Wait a few minutes before retrying, or open a previously cached repository.",
      429
    );
  },

  networkFailure(detail?: string): RepoIngestionError {
    return new RepoIngestionError(
      "NETWORK_ERROR",
      detail
        ? `Could not reach GitHub (${detail}).`
        : "Could not reach GitHub over the network.",
      "Check your internet connection and retry, or open a previously cached repository.",
      502
    );
  },

  branchNotFound(branchName?: string): RepoIngestionError {
    return new RepoIngestionError(
      "BRANCH_NOT_FOUND",
      branchName
        ? `Could not find branch "${branchName}" in this repository.`
        : "Could not find a default branch in this repository.",
      "Verify the repository has at least one branch with commits and retry.",
      422
    );
  },

  cloneFailed(detail?: string): RepoIngestionError {
    return new RepoIngestionError(
      "CLONE_FAILED",
      detail
        ? `Could not clone this repository: ${detail}`
        : "Could not clone this repository.",
      "Verify the repository URL is public and try again.",
      500
    );
  },
};
