import { completeChat, getLlmConfig, isLlmConfigured } from "@/lib/ai/llm";
import type { ModuleAnalysisResult } from "@/lib/modules/analyzer";
import type { Citation, Commit, RepoSummary } from "@/lib/types";

export interface GroundedAskResult {
  answer: string;
  citations: Citation[];
  source: "ai" | "fallback";
  model: string;
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "what",
  "when",
  "where",
  "which",
  "who",
  "how",
  "why",
  "are",
  "was",
  "were",
  "does",
  "did",
  "have",
  "has",
  "had",
  "into",
  "about",
  "repo",
  "repository",
  "code",
  "codebase",
]);

const BROAD_OVERVIEW_TERMS = new Set([
  "module",
  "modules",
  "commit",
  "commits",
  "recent",
  "architecture",
  "structure",
  "organized",
  "overview",
  "summary",
  "files",
  "depend",
  "dependencies",
  "reason",
  "reasons",
]);

export function tokenizeQuestion(question: string): string[] {
  return question
    .toLowerCase()
    .split(/[^a-z0-9_./-]+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

/**
 * Answers a repository question strictly from real commits and analyzed modules,
 * citing verifiable commit hashes and file paths, and refusing to invent facts
 * when there is not enough evidence in the analyzed repository.
 */
export async function answerRepoQuestion(
  question: string,
  summary: RepoSummary,
  commits: Commit[],
  analysis: ModuleAnalysisResult
): Promise<GroundedAskResult> {
  const tokens = tokenizeQuestion(question);
  const isBroadOverview = tokens.some((t) => BROAD_OVERVIEW_TERMS.has(t));

  const scoredCommits = commits
    .map((c) => {
      const hay = `${c.hash} ${c.shortHash} ${c.message} ${c.body ?? ""} ${c.author} ${(
        c.files ?? []
      ).join(" ")}`.toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 1;
      }
      return { commit: c, score };
    })
    .filter((item) => item.score > 0 || isBroadOverview)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);

  const scoredModules = analysis.modules
    .map((m) => {
      const files = analysis.moduleFiles[m.id] ?? [];
      const hay = `${m.name} ${m.path} ${m.language} ${files
        .map((f) => f.path)
        .join(" ")}`.toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 1;
      }
      return { mod: m, files, score };
    })
    .filter((item) => item.score > 0 || isBroadOverview)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  const hasEvidence =
    scoredCommits.some((c) => c.score > 0) ||
    scoredModules.some((m) => m.score > 0) ||
    (isBroadOverview && (commits.length > 0 || analysis.modules.length > 0));

  if (!hasEvidence) {
    return {
      answer: `Not enough evidence in the analyzed repository (${summary.fullName}) to answer "${question}". No matching commits or module files were found for those terms.`,
      citations: [],
      source: "fallback",
      model: isLlmConfigured() ? getLlmConfig().model : "rule-based",
    };
  }

  const citations: Citation[] = [];
  for (const { commit } of scoredCommits.slice(0, 4)) {
    citations.push({
      id: `cit-commit-${commit.shortHash}`,
      kind: "commit",
      label: commit.shortHash,
      ref: commit.hash,
      snippet: `${commit.message} (${commit.author})`,
    });
  }
  for (const { mod, files } of scoredModules.slice(0, 3)) {
    const sampleFile = files[0];
    if (sampleFile) {
      citations.push({
        id: `cit-file-${mod.id}`,
        kind: "file",
        label: sampleFile.path,
        ref: sampleFile.path,
        lineRange: `L1-L${Math.max(1, sampleFile.lines)}`,
        snippet: `Module ${mod.name} (${mod.fileCount} files, ${mod.language})`,
      });
    }
  }

  const buildFallbackAnswer = (): string => {
    const topCommits = scoredCommits
      .map(
        ({ commit }) =>
          `- [${commit.shortHash}] "${commit.message}" by ${commit.author}` +
          (commit.body
            ? ` (stated reason: ${commit.body})`
            : " (no extended reason stated in commit message)")
      )
      .join("\n");
    const topMods = scoredModules
      .map(
        ({ mod, files }) =>
          `- ${mod.name} (${mod.fileCount} files, ${mod.linesOfCode} lines, ${mod.language}${
            files[0] ? `, e.g. ${files[0].path}` : ""
          })`
      )
      .join("\n");

    return [
      "[Rule-based answer — not AI-generated]",
      `Repository: ${summary.fullName} (default branch: ${summary.defaultBranch}, ${summary.totalCommits} analyzed commits, ${analysis.modules.length} modules).`,
      "",
      "Matching commits:",
      topCommits || "- No matching commits found.",
      "",
      "Matching modules:",
      topMods || "- No matching modules found.",
    ].join("\n");
  };

  if (!isLlmConfigured()) {
    return {
      answer: buildFallbackAnswer(),
      citations,
      source: "fallback",
      model: "rule-based",
    };
  }

  const commitContext = scoredCommits
    .map(
      ({ commit }) =>
        `- ${commit.shortHash} (${commit.hash}) | ${commit.author} | ${commit.date} | Subject: ${commit.message}${
          commit.body ? ` | Body: ${commit.body}` : ""
        } | Files: ${(commit.files ?? []).slice(0, 8).join(", ")}`
    )
    .join("\n");

  const moduleContext = scoredModules
    .map(
      ({ mod, files }) =>
        `- Module ${mod.name} (${mod.fileCount} files, ${mod.linesOfCode} lines, ${mod.language}): ${files
          .slice(0, 8)
          .map((f) => f.path)
          .join(", ")}`
    )
    .join("\n");

  const config = getLlmConfig();
  try {
    const completion = await completeChat([
      {
        role: "system",
        content: [
          "You are a factual repository analyst.",
          "1. Answer strictly from the provided commits and module file lists.",
          "2. If the provided context does not contain enough evidence to answer, explicitly say: 'Not enough evidence in the analyzed repository.'",
          "3. Never invent facts, reasons, or file names.",
          "4. State a 'why' only if a commit message explicitly states one.",
          "5. Cite specific commit short hashes and file paths for every claim.",
        ].join("\n"),
      },
      {
        role: "user",
        content: [
          `Repository: ${summary.fullName} (${summary.defaultBranch})`,
          `Question: ${question}`,
          "",
          "Relevant commits:",
          commitContext || "(none)",
          "",
          "Relevant modules:",
          moduleContext || "(none)",
        ].join("\n"),
      },
    ]);

    return {
      answer: completion.content,
      citations,
      source: "ai",
      model: completion.model,
    };
  } catch {
    return {
      answer: buildFallbackAnswer(),
      citations,
      source: "fallback",
      model: config.model,
    };
  }
}
