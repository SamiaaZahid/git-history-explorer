import { NextResponse } from "next/server";
import { computeRepoInsights } from "@/lib/git/insights";
import { resolveRepoData } from "@/lib/git/jobs";
import { analyzeRepositoryModules } from "@/lib/modules/analyzer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/repo/[id]/insights
 * Computes real contributor stats, commit activity buckets, file churn hotspots,
 * and language breakdown from the cached repository manifest and default branch tree.
 */
export async function GET(
  _request: Request,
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

  const { commits, summary } = resolved.manifest;
  const moduleAnalysis = await analyzeRepositoryModules(
    resolved.repoDir,
    summary.defaultBranch,
    commits,
    resolved.cacheKey
  );

  const insights = computeRepoInsights(summary, commits, moduleAnalysis);
  return NextResponse.json(insights);
}
