import { NextResponse } from "next/server";
import type { IngestionProgressEvent } from "@/lib/git/ingest";
import { getIngestionJob } from "@/lib/git/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function formatSseEvent(event: IngestionProgressEvent): string {
  return `event: ${event.stage}\ndata: ${JSON.stringify(event)}\n\n`;
}

/**
 * GET /api/repo/[id]/events
 * Streams real-time repository ingestion progress via Server-Sent Events (SSE).
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const job = getIngestionJob(id);

  if (!job) {
    return NextResponse.json(
      {
        code: "JOB_NOT_FOUND",
        message: `Ingestion job "${id}" was not found.`,
        retryHint: "Submit the repository URL again via POST /api/repo.",
      },
      { status: 404 }
    );
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;

      const safeClose = () => {
        if (closed) return;
        closed = true;
        job.listeners.delete(onEvent);
        try {
          controller.close();
        } catch {
          // Stream may already be closed by client abort.
        }
      };

      const send = (event: IngestionProgressEvent) => {
        if (closed) return;
        controller.enqueue(encoder.encode(formatSseEvent(event)));
        if (event.stage === "done" || event.stage === "error") {
          safeClose();
        }
      };

      const onEvent = (event: IngestionProgressEvent) => {
        send(event);
      };

      // Replay buffered events so early progress is never missed.
      for (const pastEvent of job.events) {
        send(pastEvent);
        if (closed) return;
      }

      if (!job.completed) {
        job.listeners.add(onEvent);
      }

      request.signal.addEventListener("abort", () => {
        safeClose();
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
