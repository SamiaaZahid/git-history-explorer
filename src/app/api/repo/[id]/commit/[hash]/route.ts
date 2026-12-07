import { NextResponse } from "next/server";
import { RepoIngestionError } from "@/lib/git/errors";
import { getCommitDetail } from "@/lib/git/graph";
import { resolveRepoData } from "@/lib/git/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/repo/[id]/commit/[hash]
 * Returns full commit details including all parents, per-file additions/deletions,
 * containing branches, and touched modules. Supports full and short hashes.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; hash: string }> }
) {
  const { id, hash } = await context.params;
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
    const detail = await getCommitDetail(resolved.repoDir, hash, {
      branches: resolved.manifest.branches,
      commits: resolved.manifest.commits,
    });
    return NextResponse.json(detail);
  } catch (err) {
    if (err instanceof RepoIngestionError) {
      return NextResponse.json(err.toJSON(), { status: err.status });
    }
    return NextResponse.json(
      {
        code: "INTERNAL_ERROR",
        message: "Failed to inspect commit details.",
        retryHint: "Verify the commit hash and retry.",
      },
      { status: 500 }
    );
  }
}
