import { NextResponse } from "next/server";
import { explainCommit } from "@/lib/ai/explain";
import { RepoIngestionError } from "@/lib/git/errors";
import { resolveRepoData } from "@/lib/git/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sseFrame(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/**
 * POST /api/explain/commit
 * Body: { repoId: string, hash: string, stream?: boolean }
 * Explains a single commit using AI (when configured) or a rule-based fallback.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { code: "INVALID_BODY", message: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const { repoId, hash, stream = true } = (body ?? {}) as {
    repoId?: unknown;
    hash?: unknown;
    stream?: unknown;
  };

  if (typeof repoId !== "string" || typeof hash !== "string") {
    return NextResponse.json(
      {
        code: "INVALID_PARAMS",
        message: "Both 'repoId' and 'hash' strings are required.",
      },
      { status: 400 }
    );
  }

  const resolved = await resolveRepoData(repoId);
  if (!resolved) {
    return NextResponse.json(
      {
        code: "REPO_NOT_FOUND",
        message: `Analyzed repository "${repoId}" was not found in local cache.`,
      },
      { status: 404 }
    );
  }

  const graphData = {
    branches: resolved.manifest.branches,
    commits: resolved.manifest.commits,
  };

  if (stream === false) {
    try {
      const result = await explainCommit(resolved.repoDir, hash, graphData);
      return NextResponse.json(result);
    } catch (err) {
      if (err instanceof RepoIngestionError) {
        return NextResponse.json(err.toJSON(), { status: err.status });
      }
      return NextResponse.json(
        {
          code: "EXPLAIN_FAILED",
          message:
            err instanceof Error ? err.message : "Failed to explain commit.",
        },
        { status: 500 }
      );
    }
  }

  const encoder = new TextEncoder();
  const readable = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        controller.enqueue(
          encoder.encode(
            sseFrame("status", { message: `Analyzing commit ${hash}...` })
          )
        );
        const result = await explainCommit(
          resolved.repoDir,
          hash,
          graphData,
          (delta) => {
            controller.enqueue(encoder.encode(sseFrame("chunk", { delta })));
          }
        );
        controller.enqueue(encoder.encode(sseFrame("done", result)));
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to explain commit.";
        controller.enqueue(encoder.encode(sseFrame("error", { message })));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
