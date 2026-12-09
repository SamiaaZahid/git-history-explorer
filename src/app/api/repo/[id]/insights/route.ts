import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getReposCacheRoot } from "@/lib/cache/paths";
import { computeRepoInsights } from "@/lib/git/insights";
import { resolveRepoData } from "@/lib/git/jobs";
import { analyzeRepositoryModules } from "@/lib/modules/analyzer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type InsightsPayload = ReturnType<typeof computeRepoInsights>;

const insightsMemoryCache = new Map<string, InsightsPayload>();
const inFlightInsights = new Map<string, Promise<InsightsPayload>>();
const MAX_INSIGHTS_CACHE = 12;

function setInsightsMemoryCache(key: string, value: InsightsPayload): void {
  if (insightsMemoryCache.size >= MAX_INSIGHTS_CACHE) {
    const oldest = insightsMemoryCache.keys().next().value;
    if (oldest) insightsMemoryCache.delete(oldest);
  }
  insightsMemoryCache.set(key, value);
}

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

  const { commits, summary, headSha } = resolved.manifest;
  const cacheKey = `${resolved.cacheKey}:${summary.defaultBranch}:${headSha}`;

  const memCached = insightsMemoryCache.get(cacheKey);
  if (memCached) {
    return NextResponse.json(memCached);
  }

  const existingFlight = inFlightInsights.get(cacheKey);
  if (existingFlight) {
    const result = await existingFlight;
    return NextResponse.json(result);
  }

  const insightsCachePath = path.join(
    getReposCacheRoot(),
    resolved.cacheKey,
    "insights.json"
  );

  // Fast path: return cached insights when matching the current analyzed snapshot
  try {
    const raw = await fs.readFile(insightsCachePath, "utf8");
    const cached = JSON.parse(raw) as InsightsPayload & {
      insightsVersion?: number;
      repo?: { analyzedAt?: string; totalCommits?: number };
    };
    if (
      cached.insightsVersion === 2 &&
      cached.repo?.analyzedAt === summary.analyzedAt &&
      cached.repo?.totalCommits === summary.totalCommits
    ) {
      setInsightsMemoryCache(cacheKey, cached);
      return NextResponse.json(cached);
    }
  } catch {
    // Cache miss; compute below.
  }

  const work = (async () => {
    const moduleAnalysis = await analyzeRepositoryModules(
      resolved.repoDir,
      summary.defaultBranch,
      commits,
      resolved.cacheKey
    );

    const insights = computeRepoInsights(summary, commits, moduleAnalysis);
    setInsightsMemoryCache(cacheKey, insights);

    // Persist insights cache asynchronously (non-blocking best-effort)
    void fs
      .mkdir(path.dirname(insightsCachePath), { recursive: true })
      .then(() =>
        fs.writeFile(
          insightsCachePath,
          JSON.stringify({ insightsVersion: 2, ...insights }),
          "utf8"
        )
      )
      .catch(() => {
        // Ignore cache write errors.
      });

    return insights;
  })().finally(() => {
    inFlightInsights.delete(cacheKey);
  });

  inFlightInsights.set(cacheKey, work);
  const insights = await work;
  return NextResponse.json(insights);
}
