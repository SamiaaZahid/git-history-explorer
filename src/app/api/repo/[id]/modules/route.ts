import { NextResponse } from "next/server";
import { resolveRepoData } from "@/lib/git/jobs";
import { analyzeRepositoryModules } from "@/lib/modules/analyzer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/repo/[id]/modules
 * Returns the static AST/import-based Module[] and Dependency[] graph
 * computed strictly from the repository's default branch.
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

  try {
    const analysis = await analyzeRepositoryModules(
      resolved.repoDir,
      resolved.manifest.summary.defaultBranch,
      resolved.manifest.commits,
      resolved.cacheKey
    );

    return NextResponse.json({
      summary: resolved.manifest.summary,
      defaultBranch: analysis.defaultBranch,
      headSha: analysis.headSha,
      analyzedAt: analysis.analyzedAt,
      modules: analysis.modules,
      dependencies: analysis.dependencies,
    });
  } catch (err) {
    return NextResponse.json(
      {
        code: "MODULE_ANALYSIS_FAILED",
        message:
          err instanceof Error
            ? err.message
            : "Failed to analyze repository modules.",
        retryHint: "Ensure the repository has a valid default branch and retry.",
      },
      { status: 500 }
    );
  }
}
