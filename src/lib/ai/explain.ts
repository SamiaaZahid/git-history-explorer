import fs from "node:fs";
import git from "isomorphic-git";
import type { CommitGraphData } from "@/lib/git/graph";
import { getCommitDetail } from "@/lib/git/graph";
import type { Commit, CommitDetail } from "@/lib/types";
import {
  completeChat,
  getLlmConfig,
  isLlmConfigured,
  readAiCache,
  streamChat,
  writeAiCache,
  type LlmMessage,
} from "./llm";

export interface ExplanationResult {
  summary: string;
  source: "ai" | "fallback";
  model: string;
  cached: boolean;
  omittedFiles: string[];
  truncatedFiles: string[];
  fallbackReason?: string;
}

export interface SizeLimitedDiff {
  diffText: string;
  truncatedFiles: string[];
  omittedFiles: string[];
}

const MAX_TOTAL_DIFF_CHARS = 10_000;
const MAX_FILE_DIFF_CHARS = 2_400;

const GROUNDING_SYSTEM_PROMPT = [
  "You are a factual Git history analyst.",
  "Follow these strict rules:",
  "1. Base every statement strictly on the provided commit message(s), changed files list, and diff snippets.",
  "2. State a reason ('why') ONLY when a commit message explicitly states one. If no reason is stated in the commit message, explicitly write that no reason was stated in the commit message.",
  "3. Never invent facts, side effects, or external context.",
  "4. Cite commit hashes and file paths for every claim.",
  "5. If any files or diff parts were truncated or omitted, explicitly list them at the end under 'Not analyzed / truncated'.",
].join("\n");

function isProbablyBinary(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, Math.min(bytes.length, 512));
  for (const b of sample) {
    if (b === 0) return true;
  }
  return false;
}

function formatLineSnippet(
  beforeBytes: Uint8Array | null,
  afterBytes: Uint8Array | null
): string {
  const decoder = new TextDecoder("utf-8", { fatal: false });
  const beforeLines = beforeBytes
    ? decoder.decode(beforeBytes).replace(/\r?\n$/, "").split(/\r?\n/)
    : [];
  const afterLines = afterBytes
    ? decoder.decode(afterBytes).replace(/\r?\n$/, "").split(/\r?\n/)
    : [];

  const beforeSet = new Set(beforeLines);
  const afterSet = new Set(afterLines);
  const lines: string[] = [];

  for (const line of beforeLines) {
    if (!afterSet.has(line)) lines.push(`- ${line}`);
  }
  for (const line of afterLines) {
    if (!beforeSet.has(line)) lines.push(`+ ${line}`);
  }

  return lines.join("\n");
}

/**
 * Extracts a size-limited diff for a commit, explicitly tracking any truncated or omitted files.
 */
export async function buildSizeLimitedDiff(
  repoDir: string,
  commitSha: string,
  firstParentSha?: string,
  maxTotalChars = MAX_TOTAL_DIFF_CHARS,
  maxFileChars = MAX_FILE_DIFF_CHARS
): Promise<SizeLimitedDiff> {
  const parts: string[] = [];
  const truncatedFiles: string[] = [];
  const omittedFiles: string[] = [];
  let remaining = maxTotalChars;

  const trees = firstParentSha
    ? [git.TREE({ ref: firstParentSha }), git.TREE({ ref: commitSha })]
    : [git.TREE({ ref: commitSha })];

  interface ChangedBlobEntry {
    filepath: string;
    beforeEntry: Awaited<ReturnType<typeof git.TREE>> extends never ? never : any;
    afterEntry: any;
    beforeType: string | null;
    afterType: string | null;
  }

  const changedEntries: ChangedBlobEntry[] = [];

  await git.walk({
    fs,
    dir: repoDir,
    trees,
    map: async (filepath, entries) => {
      if (filepath === ".") return;

      const beforeEntry = firstParentSha ? entries[0] : null;
      const afterEntry = firstParentSha ? entries[1] : entries[0];

      const beforeType = beforeEntry ? await beforeEntry.type() : null;
      const afterType = afterEntry ? await afterEntry.type() : null;

      if (beforeType === "tree" || afterType === "tree") {
        if (
          beforeType === "tree" &&
          afterType === "tree" &&
          beforeEntry &&
          afterEntry
        ) {
          const [bOid, aOid] = await Promise.all([
            beforeEntry.oid(),
            afterEntry.oid(),
          ]);
          if (bOid === aOid) return null;
        }
        return undefined;
      }

      if (beforeType !== "blob" && afterType !== "blob") return;

      const beforeOid =
        beforeEntry && beforeType === "blob" ? await beforeEntry.oid() : null;
      const afterOid =
        afterEntry && afterType === "blob" ? await afterEntry.oid() : null;
      if (beforeOid === afterOid) return;

      changedEntries.push({
        filepath,
        beforeEntry,
        afterEntry,
        beforeType,
        afterType,
      });
    },
  });

  changedEntries.sort((a, b) => a.filepath.localeCompare(b.filepath));

  for (const item of changedEntries) {
    const { filepath, beforeEntry, afterEntry, beforeType, afterType } = item;

    if (remaining <= 120) {
      omittedFiles.push(filepath);
      continue;
    }

    const beforeBytes =
      beforeEntry && beforeType === "blob"
        ? await beforeEntry.content()
        : null;
    const afterBytes =
      afterEntry && afterType === "blob" ? await afterEntry.content() : null;

    if (
      (beforeBytes && isProbablyBinary(beforeBytes)) ||
      (afterBytes && isProbablyBinary(afterBytes))
    ) {
      omittedFiles.push(`${filepath} (binary)`);
      continue;
    }

    let snippet = formatLineSnippet(beforeBytes ?? null, afterBytes ?? null);
    if (!snippet) {
      snippet = "(metadata or whitespace-only change)";
    }

    const allowedForFile = Math.min(maxFileChars, remaining - 60);
    if (snippet.length > allowedForFile) {
      snippet = `${snippet.slice(0, Math.max(0, allowedForFile))}\n... [truncated]`;
      truncatedFiles.push(filepath);
    }

    const block = `### ${filepath}\n${snippet}`;
    parts.push(block);
    remaining -= block.length + 2;
  }

  return {
    diffText: parts.join("\n\n"),
    truncatedFiles,
    omittedFiles,
  };
}

/**
 * Deterministic rule-based summary for a single commit (used when LLM is unconfigured or offline).
 */
export function buildFallbackCommitSummary(
  detail: CommitDetail,
  omittedFiles: string[],
  truncatedFiles: string[]
): string {
  const { commit, branches, files, touchedModules } = detail;
  const lines: string[] = [
    "[Rule-based summary — not AI-generated]",
    "",
    `Commit ${commit.shortHash} (${commit.hash}) by ${commit.author}:`,
    `- Subject: ${commit.message}`,
    commit.body
      ? `- Reason stated in commit message: ${commit.body}`
      : "- Reason ('why'): No extended reason was stated in the commit message.",
    `- Branches containing commit: ${branches.join(", ") || "unknown"}`,
    `- Scope: ${files.length} file(s) changed (+${commit.insertions} / -${commit.deletions} lines) across modules: ${
      touchedModules.join(", ") || "(root)"
    }.`,
  ];

  if (files.length > 0) {
    lines.push("", "Changed files:");
    for (const f of files.slice(0, 20)) {
      lines.push(`- ${f.path} (${f.status}, +${f.additions}/-${f.deletions})`);
    }
    if (files.length > 20) {
      lines.push(`- ... and ${files.length - 20} more file(s)`);
    }
  }

  if (truncatedFiles.length > 0 || omittedFiles.length > 0) {
    lines.push("", "Not analyzed / truncated:");
    if (truncatedFiles.length > 0) {
      lines.push(`- Truncated diffs: ${truncatedFiles.join(", ")}`);
    }
    if (omittedFiles.length > 0) {
      lines.push(`- Omitted files: ${omittedFiles.join(", ")}`);
    }
  }

  return lines.join("\n");
}

/**
 * Generates (or loads cached) explanation for a single commit, with optional streaming callback.
 */
export async function explainCommit(
  repoDir: string,
  hashOrShortHash: string,
  graphData?: CommitGraphData,
  onChunk?: (delta: string) => void
): Promise<ExplanationResult> {
  const detail = await getCommitDetail(repoDir, hashOrShortHash, graphData);
  const config = getLlmConfig();
  const cacheScope = `commit-${detail.commit.hash}`;

  const cached = await readAiCache<ExplanationResult>(cacheScope, config.model);
  if (cached) {
    if (onChunk) onChunk(cached.value.summary);
    return { ...cached.value, cached: true };
  }

  const { diffText, truncatedFiles, omittedFiles } = await buildSizeLimitedDiff(
    repoDir,
    detail.commit.hash,
    detail.parents[0]
  );

  if (!isLlmConfigured()) {
    const summary = buildFallbackCommitSummary(
      detail,
      omittedFiles,
      truncatedFiles
    );
    if (onChunk) onChunk(summary);
    return {
      summary,
      source: "fallback",
      model: "rule-based",
      cached: false,
      omittedFiles,
      truncatedFiles,
      fallbackReason: "LLM_API_KEY is not configured.",
    };
  }

  const fileList = detail.files
    .map((f) => `- ${f.path} (${f.status}, +${f.additions}/-${f.deletions})`)
    .join("\n");

  const messages: LlmMessage[] = [
    { role: "system", content: GROUNDING_SYSTEM_PROMPT },
    {
      role: "user",
      content: [
        `Commit hash: ${detail.commit.hash} (short: ${detail.commit.shortHash})`,
        `Author: ${detail.commit.author}`,
        `Branches: ${detail.branches.join(", ")}`,
        `Commit message subject: ${detail.commit.message}`,
        `Commit message body: ${detail.commit.body ?? "(none provided)"}`,
        "",
        `Changed files (${detail.files.length}):`,
        fileList || "(none)",
        "",
        `Truncated files: ${truncatedFiles.length > 0 ? truncatedFiles.join(", ") : "none"}`,
        `Omitted files: ${omittedFiles.length > 0 ? omittedFiles.join(", ") : "none"}`,
        "",
        "Diff snippets:",
        diffText || "(no text diff available)",
      ].join("\n"),
    },
  ];

  try {
    const response = onChunk
      ? await streamChat(messages, onChunk)
      : await completeChat(messages);

    const result: ExplanationResult = {
      summary: response.content,
      source: "ai",
      model: response.model,
      cached: false,
      omittedFiles,
      truncatedFiles,
    };
    await writeAiCache(cacheScope, config.model, result);
    return result;
  } catch (err) {
    const summary = buildFallbackCommitSummary(
      detail,
      omittedFiles,
      truncatedFiles
    );
    if (onChunk) onChunk(summary);
    return {
      summary,
      source: "fallback",
      model: "rule-based",
      cached: false,
      omittedFiles,
      truncatedFiles,
      fallbackReason: err instanceof Error ? err.message : "LLM request failed.",
    };
  }
}

/**
 * Selects commits belonging to a range (`fromHash..toHash` or a target `branch`).
 */
export function selectRangeCommits(
  graphData: CommitGraphData,
  params: { fromHash?: string; toHash?: string; branch?: string }
): Commit[] {
  const { fromHash, toHash, branch } = params;

  if (branch) {
    const defaultBranch =
      graphData.branches.find((b) => b.isDefault)?.name ?? "main";
    if (branch === defaultBranch) {
      return graphData.commits.filter(
        (c) => c.branch === branch || (c.branches?.includes(branch) ?? false)
      );
    }
    return graphData.commits.filter((c) => {
      const inTarget =
        c.branch === branch || (c.branches?.includes(branch) ?? false);
      const inDefault =
        c.branch === defaultBranch ||
        (c.branches?.includes(defaultBranch) ?? false);
      return inTarget && !inDefault;
    });
  }

  if (fromHash && toHash) {
    const fromQ = fromHash.trim().toLowerCase();
    const toQ = toHash.trim().toLowerCase();
    const toIdx = graphData.commits.findIndex((c) =>
      c.hash.toLowerCase().startsWith(toQ)
    );
    const fromIdx = graphData.commits.findIndex((c) =>
      c.hash.toLowerCase().startsWith(fromQ)
    );
    if (toIdx === -1 || fromIdx === -1) return [];
    const start = Math.min(toIdx, fromIdx);
    const end = Math.max(toIdx, fromIdx);
    return graphData.commits.slice(start, end + 1);
  }

  return graphData.commits.slice(0, 10);
}

/**
 * Deterministic rule-based summary for a commit range.
 */
export function buildFallbackRangeSummary(
  commits: Commit[],
  rangeLabel: string,
  omittedFiles: string[],
  truncatedFiles: string[]
): string {
  const uniqueFiles = new Set<string>();
  let totalInsertions = 0;
  let totalDeletions = 0;

  for (const c of commits) {
    totalInsertions += c.insertions;
    totalDeletions += c.deletions;
    for (const f of c.files ?? []) {
      uniqueFiles.add(f);
    }
  }

  const lines: string[] = [
    "[Rule-based summary — not AI-generated]",
    "",
    `Range (${rangeLabel}): ${commits.length} commit(s), ${uniqueFiles.size} unique file(s) touched (+${totalInsertions} / -${totalDeletions} lines).`,
    "",
    "Commit breakdown:",
  ];

  for (const c of commits) {
    lines.push(
      `- ${c.shortHash} (${c.author}): ${c.message} [${c.filesChanged} file(s), +${c.insertions}/-${c.deletions}]`
    );
    if (c.body) {
      lines.push(`  Reason stated: ${c.body}`);
    }
  }

  if (truncatedFiles.length > 0 || omittedFiles.length > 0) {
    lines.push("", "Not analyzed / truncated:");
    if (truncatedFiles.length > 0) {
      lines.push(`- Truncated diffs: ${truncatedFiles.join(", ")}`);
    }
    if (omittedFiles.length > 0) {
      lines.push(`- Omitted files: ${omittedFiles.join(", ")}`);
    }
  }

  return lines.join("\n");
}

/**
 * Explains a range of commits (between two commits or across a branch) by summarizing
 * per commit and combining into a cohesive range summary.
 */
export async function explainRange(
  repoDir: string,
  graphData: CommitGraphData,
  params: { fromHash?: string; toHash?: string; branch?: string },
  onChunk?: (delta: string) => void
): Promise<ExplanationResult> {
  const rangeCommits = selectRangeCommits(graphData, params);
  if (rangeCommits.length === 0) {
    throw new Error("No commits matched the requested range.");
  }

  const rangeLabel = params.branch
    ? `branch:${params.branch}`
    : `${params.fromHash ?? "start"}..${params.toHash ?? "head"}`;

  const config = getLlmConfig();
  const cacheScope = `range-${rangeCommits[0].shortHash}-${
    rangeCommits[rangeCommits.length - 1].shortHash
  }-${rangeCommits.length}`;

  const cached = await readAiCache<ExplanationResult>(cacheScope, config.model);
  if (cached) {
    if (onChunk) onChunk(cached.value.summary);
    return { ...cached.value, cached: true };
  }

  // Summarize each commit (concurrency-limited in llm.ts, or rule-based fallback).
  const perCommitSummaries = await Promise.all(
    rangeCommits.map((c) => explainCommit(repoDir, c.hash, graphData))
  );

  const omittedSet = new Set<string>();
  const truncatedSet = new Set<string>();
  const uniqueFiles = new Set<string>();

  for (let i = 0; i < rangeCommits.length; i += 1) {
    for (const f of rangeCommits[i].files ?? []) uniqueFiles.add(f);
    for (const f of perCommitSummaries[i].omittedFiles) omittedSet.add(f);
    for (const f of perCommitSummaries[i].truncatedFiles) truncatedSet.add(f);
  }

  const omittedFiles = Array.from(omittedSet);
  const truncatedFiles = Array.from(truncatedSet);

  if (!isLlmConfigured()) {
    const summary = buildFallbackRangeSummary(
      rangeCommits,
      rangeLabel,
      omittedFiles,
      truncatedFiles
    );
    if (onChunk) onChunk(summary);
    return {
      summary,
      source: "fallback",
      model: "rule-based",
      cached: false,
      omittedFiles,
      truncatedFiles,
      fallbackReason: "LLM_API_KEY is not configured.",
    };
  }

  const commitDigest = rangeCommits
    .map((c, idx) => {
      return [
        `Commit ${c.shortHash} by ${c.author}: ${c.message}`,
        `Summary: ${perCommitSummaries[idx].summary}`,
      ].join("\n");
    })
    .join("\n\n");

  const messages: LlmMessage[] = [
    { role: "system", content: GROUNDING_SYSTEM_PROMPT },
    {
      role: "user",
      content: [
        `Range: ${rangeLabel}`,
        `Total commits: ${rangeCommits.length}`,
        `Unique files changed: ${uniqueFiles.size}`,
        `Files: ${Array.from(uniqueFiles).slice(0, 50).join(", ")}`,
        `Truncated files: ${truncatedFiles.length > 0 ? truncatedFiles.join(", ") : "none"}`,
        `Omitted files: ${omittedFiles.length > 0 ? omittedFiles.join(", ") : "none"}`,
        "",
        "Per-commit summaries:",
        commitDigest,
        "",
        "Synthesize a cohesive range summary mentioning the exact number of commits and unique files, citing commit hashes and file paths, and stating 'why' ONLY where commit messages state one.",
      ].join("\n"),
    },
  ];

  try {
    const response = onChunk
      ? await streamChat(messages, onChunk)
      : await completeChat(messages);

    const result: ExplanationResult = {
      summary: response.content,
      source: "ai",
      model: response.model,
      cached: false,
      omittedFiles,
      truncatedFiles,
    };
    await writeAiCache(cacheScope, config.model, result);
    return result;
  } catch (err) {
    const summary = buildFallbackRangeSummary(
      rangeCommits,
      rangeLabel,
      omittedFiles,
      truncatedFiles
    );
    if (onChunk) onChunk(summary);
    return {
      summary,
      source: "fallback",
      model: "rule-based",
      cached: false,
      omittedFiles,
      truncatedFiles,
      fallbackReason: err instanceof Error ? err.message : "LLM request failed.",
    };
  }
}
