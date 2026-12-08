import fsp from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getReposCacheRoot } from "@/lib/cache/paths";
import { listReposFromDb } from "@/lib/db/neon";
import { RepoErrors, RepoIngestionError } from "@/lib/git/errors";
import { readCachedManifest } from "@/lib/git/ingest";
import { startIngestionJob } from "@/lib/git/jobs";
import { parsePublicGitHubUrl } from "@/lib/git/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/repo
 * Lists locally cached repositories sorted by most recently analyzed.
 */
export async function GET() {
  const cacheRoot = getReposCacheRoot();
  const byId = new Map<
    string,
    { id: string; cachedAt: string; summary: import("@/lib/types").RepoSummary }
  >();

  try {
    const entries = await fsp.readdir(cacheRoot, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const manifest = await readCachedManifest(entry.name);
      if (manifest) {
        byId.set(entry.name, {
          id: entry.name,
          cachedAt: manifest.cachedAt,
          summary: manifest.summary,
        });
      }
    }
  } catch {
    // .cache/repos may not exist yet.
  }

  const dbRepos = await listReposFromDb();
  for (const item of dbRepos) {
    if (!byId.has(item.id)) {
      byId.set(item.id, item);
    }
  }

  const repos = Array.from(byId.values()).sort((a, b) =>
    b.cachedAt.localeCompare(a.cachedAt)
  );
  return NextResponse.json({ repos });
}

/**
 * POST /api/repo
 * Validates a public GitHub repository URL and starts an asynchronous ingestion job.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    const err = RepoErrors.invalidUrl("Request body must be valid JSON.");
    return NextResponse.json(err.toJSON(), { status: err.status });
  }

  const rawUrl =
    typeof body === "object" && body !== null && "url" in body
      ? (body as { url?: unknown }).url
      : undefined;

  if (typeof rawUrl !== "string") {
    const err = RepoErrors.invalidUrl("Missing required 'url' string field.");
    return NextResponse.json(err.toJSON(), { status: err.status });
  }

  try {
    const parsed = parsePublicGitHubUrl(rawUrl);
    const job = startIngestionJob(parsed.canonicalUrl, parsed.fullName);

    return NextResponse.json(
      {
        id: job.id,
        owner: parsed.owner,
        repo: parsed.repo,
        fullName: parsed.fullName,
        canonicalUrl: parsed.canonicalUrl,
      },
      { status: 202 }
    );
  } catch (err) {
    if (err instanceof RepoIngestionError) {
      return NextResponse.json(err.toJSON(), { status: err.status });
    }
    const fallback = RepoErrors.invalidUrl();
    return NextResponse.json(fallback.toJSON(), { status: fallback.status });
  }
}
