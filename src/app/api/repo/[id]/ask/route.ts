import { NextResponse } from "next/server";
import { answerRepoQuestion } from "@/lib/ai/grounding";
import { resolveRepoData } from "@/lib/git/jobs";
import { analyzeRepositoryModules } from "@/lib/modules/analyzer";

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

  const result = await answerRepoQuestion(question, summary, commits, analysis);
  return NextResponse.json(result);
}
