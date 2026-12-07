import { NextResponse } from "next/server";
import { resolveRepoData } from "@/lib/git/jobs";
import {
  analyzeRepositoryModules,
  generateModuleSummary,
} from "@/lib/modules/analyzer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/repo/[id]/modules/[name]
 * Returns module details including real files, dependsOn, usedBy,
 * and a cached factual responsibility summary grounded in the module's files.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; name: string }> }
) {
  const { id, name } = await context.params;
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

    const decoded = decodeURIComponent(name);
    const mod = analysis.modules.find(
      (m) => m.id === decoded || m.name === decoded || m.path === decoded
    );

    if (!mod) {
      return NextResponse.json(
        {
          code: "MODULE_NOT_FOUND",
          message: `Module "${decoded}" was not found in repository.`,
          retryHint: "Select an existing module from GET /api/repo/[id]/modules.",
        },
        { status: 404 }
      );
    }

    const files = analysis.moduleFiles[mod.id] ?? [];
    const dependsOn = analysis.dependencies.filter((d) => d.sourceId === mod.id);
    const usedBy = analysis.dependencies.filter((d) => d.targetId === mod.id);

    const summaryRes = await generateModuleSummary(
      mod,
      files,
      dependsOn,
      usedBy,
      analysis.headSha
    );

    return NextResponse.json({
      module: mod,
      files,
      dependsOn,
      usedBy,
      summary: summaryRes.summary,
      summarySource: summaryRes.source,
      model: summaryRes.model,
      cached: summaryRes.cached,
    });
  } catch (err) {
    return NextResponse.json(
      {
        code: "MODULE_DETAIL_FAILED",
        message:
          err instanceof Error
            ? err.message
            : "Failed to load module details.",
        retryHint: "Retry loading the module.",
      },
      { status: 500 }
    );
  }
}
