"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { GlassPanel } from "@/components/GlassPanel";
import type { AnalysisStep, RepoSummary } from "@/lib/types";

interface AnalyzeViewProps {
  /** Default repository metadata when no query param overrides it. */
  repo: RepoSummary;
  /** Pipeline steps to display in the progress grid. */
  steps: AnalysisStep[];
}

function extractRepoDisplayName(rawRepo: string | null, fallback: string): string {
  if (!rawRepo) return fallback;
  return rawRepo
    .replace(/^https?:\/\/github\.com\//, "")
    .replace(/\.git$/, "")
    .replace(/\/$/, "");
}

/**
 * Repository indexing and pipeline progress view (/analyze).
 */
export function AnalyzeView({ repo, steps }: AnalyzeViewProps) {
  const searchParams = useSearchParams();
  const [showError, setShowError] = useState(false);

  const requestedRepo = extractRepoDisplayName(
    searchParams.get("repo"),
    repo.fullName
  );

  const completedCount = steps.filter((s) => s.status === "done").length;
  const activeIndex = steps.findIndex((s) => s.status === "active");
  const currentStepNumber =
    activeIndex >= 0 ? activeIndex + 1 : Math.max(completedCount, 1);
  const progressPercent =
    steps.length > 0
      ? Math.round(((completedCount + (activeIndex >= 0 ? 0.5 : 0)) / steps.length) * 100)
      : 0;

  return (
    <div className="min-h-screen flex flex-col bg-background text-on-surface">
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

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowError((prev) => !prev)}
            className="px-3.5 py-2 rounded-md bg-surface-container border border-outline-variant font-mono text-mono-sm text-on-surface-variant hover:text-on-surface hover:border-electric-violet transition-colors duration-state-change"
          >
            {showError ? "Preview Loading State" : "Preview Error State"}
          </button>
          <Link
            href="/explorer"
            className="px-4 py-2 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-electric-violet transition-colors duration-state-change"
          >
            Skip to Explorer
          </Link>
        </div>
      </header>

      {/* Main Loading / Error Container */}
      <main className="flex-1 flex items-center justify-center px-gutter-lg py-gutter-xl">
        <div className="w-full max-w-3xl flex flex-col gap-gutter-lg">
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
                  Indexing branch{" "}
                  <span className="font-mono text-mono-sm text-secondary">
                    {repo.defaultBranch}
                  </span>{" "}
                  • {repo.totalCommits.toLocaleString()} commits
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className="font-mono text-headline-md text-secondary tabular-nums">
                {progressPercent}%
              </span>
              <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                {repo.totalFiles} files
              </span>
            </div>
          </GlassPanel>

          {/* Active Loading Panel vs Error Panel */}
          {!showError ? (
            <GlassPanel className="p-6 flex flex-col gap-6">
              <div className="flex items-center justify-between">
                <h2 className="font-title text-title-md text-on-surface">
                  Pipeline progress
                </h2>
                <span className="font-mono text-mono-sm text-on-primary-container">
                  Step {currentStepNumber} of {steps.length}
                </span>
              </div>

              {/* Progress Bar */}
              <div className="w-full h-2 rounded-full bg-surface-container-highest overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-electric-violet to-secondary"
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
                              ? "text-on-primary-container"
                              : "text-on-surface-variant"
                          }`}
                          aria-hidden="true"
                        >
                          {isDone
                            ? "check_circle"
                            : isActive
                            ? "progress_activity"
                            : "schedule"}
                        </span>
                        <span
                          className={`font-mono text-mono-sm ${
                            isDone
                              ? "text-success"
                              : isActive
                              ? "text-on-primary-container"
                              : "text-on-surface-variant"
                          }`}
                        >
                          {isDone ? "Done" : isActive ? "In progress" : "Queued"}
                        </span>
                      </div>

                      <div className="flex flex-col gap-1">
                        <h3 className="font-title text-title-md text-on-surface">
                          {step.label}
                        </h3>
                        {step.detail && (
                          <p className="font-body text-body-sm text-on-surface-variant">
                            {step.detail}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Live Terminal Log */}
              <div className="rounded-md bg-background border border-outline-variant overflow-hidden">
                <div className="px-4 py-2.5 bg-surface-container border-b border-outline-variant flex items-center justify-between">
                  <span className="font-mono text-mono-sm text-on-surface-variant">
                    live-indexer.log
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono text-mono-sm text-secondary">
                    <span className="w-2 h-2 rounded-full bg-secondary" />
                    Local cache
                  </span>
                </div>
                <div className="p-4 font-mono text-mono-sm text-on-surface-variant flex flex-col gap-1.5 max-h-56 overflow-y-auto tabular-nums">
                  {steps.map((step) => (
                    <p key={step.id}>
                      <span
                        className={
                          step.status === "done"
                            ? "text-success"
                            : step.status === "active"
                            ? "text-secondary"
                            : "text-outline"
                        }
                      >
                        [{step.status}]
                      </span>{" "}
                      {step.label}
                      {step.detail ? ` — ${step.detail}` : ""}
                    </p>
                  ))}
                </div>
              </div>
            </GlassPanel>
          ) : (
            <section className="p-6 rounded-lg bg-surface-container-low/80 backdrop-blur-md border border-error/50 flex flex-col gap-4">
              <div className="flex items-start gap-4">
                <div className="w-10 h-10 rounded-md bg-error-container border border-error/50 flex items-center justify-center text-on-error-container shrink-0">
                  <span
                    className="material-symbols-outlined text-title-md"
                    aria-hidden="true"
                  >
                    error
                  </span>
                </div>
                <div className="flex flex-col gap-1 flex-1">
                  <h2 className="font-title text-title-md text-on-surface">
                    Unable to clone repository
                  </h2>
                  <p className="font-body text-body-md text-on-surface-variant">
                    GitHub returned{" "}
                    <span className="font-mono text-mono-sm text-error">
                      403 Rate Limit Exceeded
                    </span>{" "}
                    while fetching packfiles for{" "}
                    <span className="font-mono text-mono-sm text-on-surface">
                      {requestedRepo}
                    </span>
                    .
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-3 pt-2 border-t border-outline-variant">
                <Link
                  href="/"
                  className="px-4 py-2 rounded-md bg-surface-container border border-outline-variant text-on-surface font-label text-label-lg hover:border-electric-violet transition-colors duration-state-change"
                >
                  Change Repository
                </Link>
                <button
                  type="button"
                  onClick={() => setShowError(false)}
                  className="px-4 py-2 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-electric-violet transition-colors duration-state-change"
                >
                  Retry Clone
                </button>
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
