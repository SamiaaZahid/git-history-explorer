import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { computeRepoInsights } from "@/lib/git/insights";
import { resolveRepoData } from "@/lib/git/jobs";
import { analyzeRepositoryModules } from "@/lib/modules/analyzer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/repo/[id]/insights
 * Returns cached or freshly computed contributor stats, commit activity buckets,
 * file churn hotspots, and language breakdown from real Git metadata.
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
  const insightsCachePath = path.join(
    process.cwd(),
    ".cache",
    "repos",
    resolved.cacheKey,
    "insights.json"
  );

  // Fast path: return cached insights when matching the current analyzed snapshot
  try {
    const raw = await fs.readFile(insightsCachePath, "utf8");
    const cached = JSON.parse(raw) as {
      repo?: { analyzedAt?: string; totalCommits?: number };
    };
    if (
      cached.repo?.analyzedAt === summary.analyzedAt &&
      cached.repo?.totalCommits === summary.totalCommits
    ) {
      return NextResponse.json(cached);
    }
  } catch {
    // Cache miss; compute below.
  }

  const moduleAnalysis = await analyzeRepositoryModules(
    resolved.repoDir,
    summary.defaultBranch,
    commits,
    resolved.cacheKey
  );

  const insights = computeRepoInsights(summary, commits, moduleAnalysis);

  // Persist insights cache asynchronously (non-blocking best-effort)
  void fs
    .mkdir(path.dirname(insightsCachePath), { recursive: true })
    .then(() =>
      fs.writeFile(insightsCachePath, JSON.stringify(insights), "utf8")
    )
    .catch(() => {
      // Ignore cache write errors.
    });

  return NextResponse.json(insights);
}
