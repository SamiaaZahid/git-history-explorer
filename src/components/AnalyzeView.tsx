"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { GlassPanel } from "@/components/GlassPanel";
import { saveActiveRepoId } from "@/lib/useActiveRepoId";
import type { AnalysisStep, RepoSummary } from "@/lib/types";

interface SseEventPayload {
  stage: "cloning" | "reading commits" | "mapping dependencies" | "done" | "error";
  message: string;
  progress?: number;
  data?: {
    summary: RepoSummary;
  };
  error?: {
    code: string;
    message: string;
    retryHint: string;
  };
}

const INITIAL_STEPS: AnalysisStep[] = [
  { id: "cloning", label: "Cloning repository", status: "active" },
  { id: "reading", label: "Reading commit history", status: "pending" },
  { id: "mapping", label: "Mapping branches & modules", status: "pending" },
  { id: "done", label: "Finalizing local cache", status: "pending" },
];

function extractRepoDisplayName(rawRepo: string | null): string {
  if (!rawRepo) return "No repository selected";
  return rawRepo
    .replace(/^https?:\/\/github\.com\//, "")
    .replace(/\.git$/, "")
    .replace(/\/$/, "");
}

/**
 * Real-time repository ingestion and indexing progress view (/analyze).
 * Connects to POST /api/repo and streams SSE events from /api/repo/[id]/events.
 */
export function AnalyzeView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawRepo = searchParams.get("repo");
  const requestedRepo = extractRepoDisplayName(rawRepo);

  const [steps, setSteps] = useState<AnalysisStep[]>(INITIAL_STEPS);
  const [progressPercent, setProgressPercent] = useState(5);
  const [summary, setSummary] = useState<RepoSummary | null>(null);
  const [cacheId, setCacheId] = useState<string | null>(null);
  const [errorState, setErrorState] = useState<{
    code: string;
    message: string;
    retryHint: string;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!rawRepo) return;

    let closed = false;
    let eventSource: EventSource | null = null;

    setSteps(INITIAL_STEPS);
    setProgressPercent(5);
    setErrorState(null);
    setSummary(null);
    setCacheId(null);

    async function start() {
      try {
        const res = await fetch("/api/repo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: rawRepo }),
        });

        const payload = (await res.json()) as {
          id?: string;
          fullName?: string;
          code?: string;
          message?: string;
          retryHint?: string;
        };

        if (!res.ok || !payload.id) {
          if (!closed) {
            setErrorState({
              code: payload.code ?? "INGESTION_FAILED",
              message: payload.message ?? "Failed to start repository analysis.",
              retryHint:
                payload.retryHint ??
                "Check the public GitHub repository URL and try again.",
            });
          }
          return;
        }

        const expectedCacheKey = payload.fullName
          ? payload.fullName.replace("/", "__")
          : null;

        eventSource = new EventSource(`/api/repo/${payload.id}/events`);

        const handleStage = (ev: MessageEvent) => {
          if (closed) return;
          const data = JSON.parse(ev.data) as SseEventPayload;
          if (typeof data.progress === "number") {
            setProgressPercent(Math.min(100, Math.max(0, data.progress)));
          }

          if (data.stage === "cloning") {
            setSteps([
              { id: "cloning", label: "Cloning repository", status: "active", detail: data.message },
              { id: "reading", label: "Reading commit history", status: "pending" },
              { id: "mapping", label: "Mapping branches & modules", status: "pending" },
              { id: "done", label: "Finalizing local cache", status: "pending" },
            ]);
          } else if (data.stage === "reading commits") {
            setSteps([
              { id: "cloning", label: "Cloning repository", status: "done" },
              { id: "reading", label: "Reading commit history", status: "active", detail: data.message },
              { id: "mapping", label: "Mapping branches & modules", status: "pending" },
              { id: "done", label: "Finalizing local cache", status: "pending" },
            ]);
          } else if (data.stage === "mapping dependencies") {
            setSteps([
              { id: "cloning", label: "Cloning repository", status: "done" },
              { id: "reading", label: "Reading commit history", status: "done" },
              { id: "mapping", label: "Mapping branches & modules", status: "active", detail: data.message },
              { id: "done", label: "Finalizing local cache", status: "pending" },
            ]);
          } else if (data.stage === "done") {
            setProgressPercent(100);
            setSteps([
              { id: "cloning", label: "Cloning repository", status: "done" },
              { id: "reading", label: "Reading commit history", status: "done" },
              { id: "mapping", label: "Mapping branches & modules", status: "done" },
              { id: "done", label: "Finalizing local cache", status: "done", detail: data.message },
            ]);
            const resolvedSummary = data.data?.summary ?? null;
            setSummary(resolvedSummary);
            const finalKey = resolvedSummary
              ? resolvedSummary.fullName.replace("/", "__")
              : expectedCacheKey;
            if (finalKey) {
              saveActiveRepoId(finalKey);
              setCacheId(finalKey);
              router.replace(`/overview?repo=${encodeURIComponent(finalKey)}`);
            }
            eventSource?.close();
          } else if (data.stage === "error") {
            setErrorState({
              code: data.error?.code ?? "INGESTION_ERROR",
              message: data.error?.message ?? data.message,
              retryHint:
                data.error?.retryHint ??
                "Verify the repository is public and retry.",
            });
            eventSource?.close();
          }
        };

        for (const stage of [
          "cloning",
          "reading commits",
          "mapping dependencies",
          "done",
          "error",
        ]) {
          eventSource.addEventListener(stage, handleStage);
        }

        eventSource.onerror = () => {
          if (closed) return;
          eventSource?.close();
        };
      } catch (err) {
        if (!closed) {
          setErrorState({
            code: "NETWORK_ERROR",
            message:
              err instanceof Error
                ? err.message
                : "Network error while analyzing repository.",
            retryHint: "Ensure the local Next.js server is running and retry.",
          });
        }
      }
    }

    void start();

    return () => {
      closed = true;
      eventSource?.close();
    };
  }, [rawRepo, attempt]);

  const completedCount = steps.filter((s) => s.status === "done").length;
  const activeIndex = steps.findIndex((s) => s.status === "active");
  const currentStepNumber =
    activeIndex >= 0 ? activeIndex + 1 : Math.max(completedCount, 1);

  return (
    <div className="min-h-screen flex flex-col bg-transparent text-on-surface">
      {/* Top Bar */}
      <header className="w-full max-w-5xl mx-auto px-gutter-lg py-gutter-lg flex items-center justify-between gap-4">
        <Link
          href="/"
          className="inline-flex items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-violet rounded-md"
        >
          <span className="w-9 h-9 rounded-md bg-primary-container border border-electric-violet/50 flex items-center justify-center text-on-primary-container">
            <span
              className="material-symbols-outlined text-title-md"
              aria-hidden="true"
            >
              account_tree
            </span>
          </span>
          <span className="font-title text-title-md text-on-surface">
            Git History Explorer
          </span>
        </Link>

        {cacheId && (
          <button
            type="button"
            onClick={() =>
              router.push(`/overview?repo=${encodeURIComponent(cacheId)}`)
            }
            className="px-4 py-2 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-electric-violet transition-colors duration-state-change"
          >
            Start Here
          </button>
        )}
      </header>

      {/* Main Loading / Error Container */}
      <main className="flex-1 flex items-center justify-center px-gutter-lg py-gutter-xl">
        {!rawRepo ? (
          <GlassPanel className="w-full max-w-xl p-8 text-center flex flex-col items-center gap-4">
            <span
              className="material-symbols-outlined text-headline-lg text-on-surface-variant"
              aria-hidden="true"
            >
              folder_off
            </span>
            <h1 className="font-title text-title-lg text-on-surface">
              No repository specified
            </h1>
            <p className="font-body text-body-md text-on-surface-variant">
              Enter a public GitHub repository URL on the landing page to start
              local analysis.
            </p>
            <Link
              href="/"
              className="px-4 py-2 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-electric-violet transition-colors duration-state-change"
            >
              Go to Landing
            </Link>
          </GlassPanel>
        ) : (
          <div className="w-full max-w-3xl flex flex-col gap-gutter-lg animate-view-enter">
            {/* Repository Banner */}
            <GlassPanel className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-11 h-11 rounded-md bg-primary-container border border-electric-violet/40 flex items-center justify-center text-on-primary-container shrink-0">
                  <span
                    className="material-symbols-outlined text-headline-md"
                    aria-hidden="true"
                  >
                    folder_data
                  </span>
                </div>
                <div className="flex flex-col gap-0.5 min-w-0">
                  <h1 className="font-mono text-title-md text-on-surface truncate">
                    {requestedRepo}
                  </h1>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    {summary ? (
                      <>
                        Default branch{" "}
                        <span className="font-mono text-mono-sm text-secondary">
                          {summary.defaultBranch}
                        </span>{" "}
                        • {summary.totalCommits.toLocaleString()} commits •{" "}
                        {summary.totalBranches} branches
                      </>
                    ) : (
                      "Cloning and indexing real Git history locally..."
                    )}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span className="font-mono text-headline-md text-secondary tabular-nums">
                  {progressPercent}%
                </span>
                {summary && (
                  <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                    {summary.totalFiles} files
                  </span>
                )}
              </div>
            </GlassPanel>

            {/* Active Loading Panel vs Error Panel */}
            {!errorState ? (
              <GlassPanel className="p-6 flex flex-col gap-6">
                <div className="flex items-center justify-between">
                  <h2 className="font-title text-title-md text-on-surface">
                    {cacheId ? "Analysis complete" : "Pipeline progress"}
                  </h2>
                  <span className="font-mono text-mono-sm text-on-primary-container">
                    Step {currentStepNumber} of {steps.length}
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="w-full h-2 rounded-full bg-surface-container-highest overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-electric-violet to-secondary transition-all duration-300"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>

                {/* Steps Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md items-stretch">
                  {steps.map((step) => {
                    const isDone = step.status === "done";
                    const isActive = step.status === "active";

                    return (
                      <div
                        key={step.id}
                        className={`h-full p-4 rounded-md border flex flex-col justify-between gap-3 ${
                          isDone
                            ? "bg-surface-container border-success/40"
                            : isActive
                            ? "bg-surface-container-high border-electric-violet"
                            : "bg-surface-container border-outline-variant opacity-75"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`material-symbols-outlined text-title-md ${
                              isDone
                                ? "text-success"
                                : isActive
                                ? "text-electric-violet"
                                : "text-on-surface-variant"
                            }`}
                            aria-hidden="true"
                          >
                            {isDone
                              ? "check_circle"
                              : isActive
                              ? "sync"
                              : "radio_button_unchecked"}
                          </span>
                          <span
                            className={`font-mono text-mono-sm uppercase ${
                              isDone
                                ? "text-success"
                                : isActive
                                ? "text-secondary"
                                : "text-on-surface-variant"
                            }`}
                          >
                            {step.status}
                          </span>
                        </div>
                        <div className="flex flex-col gap-1">
                          <p className="font-title text-title-md text-on-surface">
                            {step.label}
                          </p>
                          {step.detail && (
                            <p className="font-mono text-mono-sm text-on-surface-variant">
                              {step.detail}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {cacheId && (
                  <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                    <Link
                      href={`/explorer?id=${encodeURIComponent(cacheId)}`}
                      className="px-4 py-2 rounded-md bg-surface-container border border-outline-variant font-label text-label-lg text-on-surface hover:border-electric-violet transition-colors duration-state-change"
                    >
                      Go to History
                    </Link>
                    <Link
                      href={`/overview?id=${encodeURIComponent(cacheId)}`}
                      className="px-4 py-2 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-electric-violet transition-colors duration-state-change"
                    >
                      Start Here (Overview)
                    </Link>
                  </div>
                )}
              </GlassPanel>
            ) : (
              <GlassPanel className="p-6 border-error/50 flex flex-col gap-5">
                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-md bg-error/15 border border-error/40 flex items-center justify-center text-error shrink-0">
                    <span
                      className="material-symbols-outlined text-title-lg"
                      aria-hidden="true"
                    >
                      error
                    </span>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <h2 className="font-title text-title-lg text-on-surface">
                      Repository ingestion failed ({errorState.code})
                    </h2>
                    <p className="font-body text-body-md text-on-surface-variant">
                      {errorState.message}
                    </p>
                    <p className="font-mono text-mono-sm text-secondary">
                      {errorState.retryHint}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <Link
                    href="/"
                    className="px-4 py-2 rounded-md bg-surface-container border border-outline-variant font-label text-label-lg text-on-surface hover:border-electric-violet transition-colors duration-state-change"
                  >
                    Change Repository
                  </Link>
                  <button
                    type="button"
                    onClick={() => setAttempt((a) => a + 1)}
                    className="px-4 py-2 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-electric-violet transition-colors duration-state-change"
                  >
                    Retry Analysis
                  </button>
                </div>
              </GlassPanel>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
