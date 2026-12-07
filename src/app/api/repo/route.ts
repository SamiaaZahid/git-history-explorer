import { NextResponse } from "next/server";
import { RepoErrors, RepoIngestionError } from "@/lib/git/errors";
import { startIngestionJob } from "@/lib/git/jobs";
import { parsePublicGitHubUrl } from "@/lib/git/validate";

export const runtime = "nodejs";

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
