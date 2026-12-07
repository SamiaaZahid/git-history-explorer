import { NextResponse } from "next/server";
import { completeChat, getLlmConfig, isLlmConfigured } from "@/lib/ai/llm";
import { resolveRepoData } from "@/lib/git/jobs";
import { analyzeRepositoryModules } from "@/lib/modules/analyzer";
import type { Citation } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/repo/[id]/ask
 * Answers a repository question strictly from real commits and analyzed modules,
 * returning verifiable commit/file citations and a deterministic fallback if unconfigured.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const resolved = await resolveRepoData(id);

  if (!resolved) {
    return NextResponse.json(
      {
        code: "REPO_NOT_FOUND",
        message: `Analyzed repository "${id}" was not found in local cache.`,
        retryHint: "Analyze the repository first via POST /api/repo.",
      },
      { status: 404 }
    );
  }

  let body: { question?: unknown };
  try {
    body = (await request.json()) as { question?: unknown };
  } catch {
    return NextResponse.json(
      { code: "INVALID_BODY", message: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const question =
    typeof body.question === "string" ? body.question.trim() : "";
  if (!question) {
    return NextResponse.json(
      { code: "INVALID_QUESTION", message: "Question must be non-empty." },
      { status: 400 }
    );
  }

  const { summary, commits } = resolved.manifest;
  const analysis = await analyzeRepositoryModules(
    resolved.repoDir,
    summary.defaultBranch,
    commits,
    resolved.cacheKey
  );

  // Score commits and modules by keyword overlap with the question
  const tokens = question
    .toLowerCase()
    .split(/[^a-z0-9_./-]+/)
    .filter((t) => t.length >= 2);

  const scoredCommits = commits
    .map((c) => {
      const hay = `${c.message} ${c.body ?? ""} ${c.author} ${(c.files ?? []).join(" ")}`.toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 1;
      }
      return { commit: c, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);

  const scoredModules = analysis.modules
    .map((m) => {
      const files = analysis.moduleFiles[m.id] ?? [];
      const hay = `${m.name} ${m.language} ${files.map((f) => f.path).join(" ")}`.toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 1;
      }
      return { mod: m, files, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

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
          `- ${commit.shortHash}: "${commit.message}" by ${commit.author}` +
          (commit.body ? ` (stated reason: ${commit.body})` : " (no extended reason stated in commit message)")
      )
      .join("\n");
    const topMods = scoredModules
      .map(
        ({ mod }) =>
          `- ${mod.name} (${mod.fileCount} files, ${mod.linesOfCode} lines, ${mod.language})`
      )
      .join("\n");

    return [
      `[Rule-based answer — not AI-generated]`,
      `Repository: ${summary.fullName} (default branch: ${summary.defaultBranch}, ${summary.totalCommits} analyzed commits, ${analysis.modules.length} modules).`,
      "",
      "Relevant commits:",
      topCommits || "- No matching commits found.",
      "",
      "Relevant modules:",
      topMods || "- No matching modules found.",
    ].join("\n");
  };

  if (!isLlmConfigured()) {
    return NextResponse.json({
      answer: buildFallbackAnswer(),
      citations,
      source: "fallback",
      model: "rule-based",
    });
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
          "2. Never invent facts, reasons, or file names.",
          "3. State a 'why' only if a commit message explicitly states one.",
          "4. Cite specific commit short hashes and file paths for every claim.",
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

    return NextResponse.json({
      answer: completion.content,
      citations,
      source: "ai",
      model: completion.model,
    });
  } catch {
    return NextResponse.json({
      answer: buildFallbackAnswer(),
      citations,
      source: "fallback",
      model: config.model,
    });
  }
}
