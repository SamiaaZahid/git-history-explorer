import { NextResponse } from "next/server";
import { filterCommits } from "@/lib/git/graph";
import { resolveRepoData } from "@/lib/git/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/repo/[id]/commits
 * Returns paginated and filtered commits + branches for an ingested repository.
 * Query params: branch, author, dateFrom, dateTo, file, text, page, limit.
 */
export async function GET(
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

  const url = new URL(request.url);
  const sp = url.searchParams;

  const pageParam = Number(sp.get("page") ?? "1");
  const limitParam = Number(sp.get("limit") ?? "50");

  const result = filterCommits(resolved.manifest.commits, {
    branch: sp.get("branch") ?? undefined,
    author: sp.get("author") ?? undefined,
    dateFrom: sp.get("dateFrom") ?? undefined,
    dateTo: sp.get("dateTo") ?? undefined,
    file: sp.get("file") ?? undefined,
    text: sp.get("text") ?? undefined,
    page: Number.isFinite(pageParam) ? pageParam : 1,
    limit: Number.isFinite(limitParam) ? limitParam : 50,
  });

  return NextResponse.json({
    summary: resolved.manifest.summary,
    branches: resolved.manifest.branches,
    ...result,
  });
}
