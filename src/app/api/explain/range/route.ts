import { NextResponse } from "next/server";
import { explainRange } from "@/lib/ai/explain";
import { resolveRepoData } from "@/lib/git/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sseFrame(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/**
 * POST /api/explain/range
 * Body: { repoId: string, fromHash?: string, toHash?: string, branch?: string, stream?: boolean }
 * Explains a range of commits or a branch using AI (when configured) or a rule-based fallback.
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

  const { repoId, fromHash, toHash, branch, stream = true } = (body ?? {}) as {
    repoId?: unknown;
    fromHash?: unknown;
    toHash?: unknown;
    branch?: unknown;
    stream?: unknown;
  };

  if (typeof repoId !== "string") {
    return NextResponse.json(
      { code: "INVALID_PARAMS", message: "'repoId' string is required." },
      { status: 400 }
    );
  }

  const rangeParams = {
    fromHash: typeof fromHash === "string" ? fromHash : undefined,
    toHash: typeof toHash === "string" ? toHash : undefined,
    branch: typeof branch === "string" ? branch : undefined,
  };

  if (!rangeParams.branch && !(rangeParams.fromHash && rangeParams.toHash)) {
    return NextResponse.json(
      {
        code: "INVALID_PARAMS",
        message: "Provide either 'branch' or both 'fromHash' and 'toHash'.",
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
      const result = await explainRange(
        resolved.repoDir,
        graphData,
        rangeParams
      );
      return NextResponse.json(result);
    } catch (err) {
      return NextResponse.json(
        {
          code: "EXPLAIN_FAILED",
          message:
            err instanceof Error ? err.message : "Failed to explain range.",
        },
        { status: 400 }
      );
    }
  }

  const encoder = new TextEncoder();
  const readable = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        controller.enqueue(
          encoder.encode(
            sseFrame("status", { message: "Collecting range commits..." })
          )
        );
        const result = await explainRange(
          resolved.repoDir,
          graphData,
          rangeParams,
          (delta) => {
            controller.enqueue(encoder.encode(sseFrame("chunk", { delta })));
          }
        );
        controller.enqueue(encoder.encode(sseFrame("done", result)));
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to explain range.";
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
