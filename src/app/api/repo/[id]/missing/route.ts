import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getReposCacheRoot } from "@/lib/cache/paths";
import { resolveRepoData } from "@/lib/git/jobs";
import { detectMissingFiles } from "@/lib/git/missingFiles";
import { analyzeRepositoryModules } from "@/lib/modules/analyzer";
import type { BrokenModuleEdge, MissingFilesReport } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface MissingPayload {
  headSha: string;
  report: MissingFilesReport;
  brokenEdges: BrokenModuleEdge[];
}

const memoryCache = new Map<string, MissingPayload>();
const MAX_MEMORY_CACHE = 16;

function setMemoryCache(key: string, value: MissingPayload): void {
  if (memoryCache.size >= MAX_MEMORY_CACHE) {
    const oldest = memoryCache.keys().next().value;
    if (oldest) memoryCache.delete(oldest);
  }
  memoryCache.set(key, value);
}

/**
 * GET /api/repo/[id]/missing
 * Deterministically returns deleted Git history files, unresolved relative imports,
 * missing standard repository files, and tracked file/folder structure summary.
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

  const { summary, commits, headSha } = resolved.manifest;
  const cacheKey = `${resolved.cacheKey}:${summary.defaultBranch}:${headSha}`;

  const memHit = memoryCache.get(cacheKey);
  if (memHit) {
    return NextResponse.json(memHit);
  }

  const diskPath = path.join(
    getReposCacheRoot(),
    resolved.cacheKey,
    "missing.json"
  );

  try {
    const raw = await fs.readFile(diskPath, "utf8");
    const parsed = JSON.parse(raw) as MissingPayload;
    if (parsed.headSha === headSha && parsed.report) {
      setMemoryCache(cacheKey, parsed);
      return NextResponse.json(parsed);
    }
  } catch {
    // Disk cache miss; compute below.
  }

  try {
    const moduleAnalysis = await analyzeRepositoryModules(
      resolved.repoDir,
      summary.defaultBranch,
      commits,
      resolved.cacheKey
    );

    const { report, brokenEdges } = await detectMissingFiles(
      resolved.repoDir,
      summary.defaultBranch,
      commits,
      moduleAnalysis.modules
    );

    const payload: MissingPayload = {
      headSha,
      report,
      brokenEdges,
    };
    setMemoryCache(cacheKey, payload);

    void fs
      .mkdir(path.dirname(diskPath), { recursive: true })
      .then(() => fs.writeFile(diskPath, JSON.stringify(payload), "utf8"))
      .catch(() => {
        // Best-effort disk cache write; ignore on read-only/ephemeral filesystems.
      });

    return NextResponse.json(payload);
  } catch (err) {
    return NextResponse.json(
      {
        code: "MISSING_ANALYSIS_FAILED",
        message:
          err instanceof Error
            ? err.message
            : "Failed to scan repository for missing files.",
        retryHint: "Retry after repository ingestion completes.",
      },
      { status: 500 }
    );
  }
}
