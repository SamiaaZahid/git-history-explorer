"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { GlassPanel } from "@/components/GlassPanel";
import { useActiveRepoId } from "@/lib/useActiveRepoId";
import type {
  CommitActivityPoint,
  ContributorStat,
  HotspotFile,
  LanguageBreakdown,
  RepoSummary,
} from "@/lib/types";

interface CoChangePair {
  fileA: string;
  fileB: string;
  count: number;
}

interface InsightsPayload {
  repo: RepoSummary;
  hotspots: HotspotFile[];
  contributors: ContributorStat[];
  commitActivity: CommitActivityPoint[];
  languages: LanguageBreakdown[];
  coChanges?: CoChangePair[];
}

const LANG_BAR_CLASS: Record<LanguageBreakdown["color"], string> = {
  violet: "bg-electric-violet",
  cyan: "bg-secondary",
  amber: "bg-warning",
  emerald: "bg-success",
};

/**
 * Bento analytics dashboard displaying real file churn, commit activity,
 * contributors, and language distribution (/insights).
 */
export function InsightsView() {
  const { repoId, resolving } = useActiveRepoId();
  const [data, setData] = useState<InsightsPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [legendOpen, setLegendOpen] = useState(false);

  useEffect(() => {
    if (!repoId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(`/api/repo/${encodeURIComponent(repoId)}/insights`)
      .then(async (res) => {
        const json = (await res.json()) as InsightsPayload & { message?: string };
        if (!res.ok) {
          throw new Error(json.message ?? "Failed to compute insights.");
        }
        return json;
      })
      .then((json) => {
        if (!cancelled) setData(json);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load insights."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [repoId]);

  if (resolving || loading) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 font-mono text-mono-sm text-on-surface-variant">
        Computing repository insights...
      </div>
    );
  }

  if (!repoId) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center p-8 gap-4">
        <span
          className="material-symbols-outlined text-headline-lg text-on-surface-variant"
          aria-hidden="true"
        >
          insights
        </span>
        <h1 className="font-title text-title-lg text-on-surface">
          No repository analyzed yet
        </h1>
        <p className="font-body text-body-md text-on-surface-variant max-w-md">
          Analyze a public GitHub repository first to view contributor stats,
          file churn hotspots, and language breakdowns.
        </p>
        <Link
          href="/"
          className="px-4 py-2 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-electric-violet transition-colors duration-state-change"
        >
          Analyze a Repository
        </Link>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center p-8 gap-4">
        <span
          className="material-symbols-outlined text-headline-lg text-error"
          aria-hidden="true"
        >
          error
        </span>
        <h1 className="font-title text-title-lg text-on-surface">
          Unable to load insights
        </h1>
        <p className="font-body text-body-md text-on-surface-variant max-w-md">
          {error ?? "Repository insights could not be computed."}
        </p>
        <Link
          href="/"
          className="px-4 py-2 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-electric-violet transition-colors duration-state-change"
        >
          Return to Landing
        </Link>
      </div>
    );
  }

  const { repo, hotspots, contributors, commitActivity, languages, coChanges = [] } = data;
  const maxChurn = Math.max(...hotspots.map((h) => h.churnCommits), 1);
  const maxActivity = Math.max(...commitActivity.map((a) => a.commits), 1);

  return (
    <main className="flex-1 flex flex-col min-w-0 min-h-screen">
      <header className="px-gutter-lg py-gutter-md border-b border-outline-variant bg-surface/80 backdrop-blur-md flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-3">
              <h1 className="font-headline text-headline-md text-on-surface">
                Insights
              </h1>
              <span className="font-mono text-mono-sm text-secondary tabular-nums">
                {repo.totalCommits.toLocaleString()} commits • {repo.totalFiles} files
              </span>
            </div>
            <p className="font-body text-body-sm text-on-surface-variant">
              See which files change most often, which files change together, and who contributes.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setLegendOpen((prev) => !prev)}
              className="px-3 py-1.5 rounded-md bg-surface-container border border-outline-variant font-mono text-mono-sm text-on-surface-variant hover:text-on-surface hover:border-secondary transition-colors duration-state-change"
            >
              {legendOpen ? "Hide legend" : "Legend"}
            </button>
            <Link
              href={`/modules?id=${encodeURIComponent(repoId)}`}
              className="px-3.5 py-1.5 rounded-md bg-primary text-on-primary font-label text-label-sm hover:bg-electric-violet transition-colors duration-state-change"
            >
              Explore Structure
            </Link>
          </div>
        </div>
        {legendOpen && (
          <div className="pt-2 border-t border-outline-variant/60 flex flex-wrap gap-4 font-mono text-mono-sm text-on-surface-variant">
            <span>Hot files: files edited in the most commits</span>
            <span>•</span>
            <span>Change together: files frequently edited in the same commit</span>
          </div>
        )}
      </header>

      <div className="flex-1 p-gutter-lg max-w-6xl w-full mx-auto animate-view-enter">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-lg items-stretch">
          {/* Bento 1: Hot Files (6 cols) */}
          <GlassPanel interactive className="md:col-span-6 h-full p-6 flex flex-col gap-5">
            <header className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-title text-title-md text-on-surface">
                  Hot files
                </h2>
                <p className="font-body text-body-sm text-on-surface-variant">
                  Highest commit churn &amp; multi-author overlap
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-sm bg-surface-container border border-outline-variant font-mono text-mono-sm text-warning">
                High churn
              </span>
            </header>

            <div className="flex flex-col gap-3">
              {hotspots.length === 0 ? (
                <p className="font-body text-body-sm text-on-surface-variant">
                  No file churn data available.
                </p>
              ) : (
                hotspots.map((file, idx) => {
                  const widthPct = Math.round((file.churnCommits / maxChurn) * 100);
                  return (
                    <div
                      key={file.path}
                      className="p-3.5 rounded-md bg-surface-container border border-outline-variant flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-mono-sm text-on-surface truncate">
                          {file.path}
                        </span>
                        <span className="font-mono text-mono-sm text-secondary tabular-nums shrink-0">
                          {file.churnCommits} commits
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            idx < 2 ? "bg-electric-violet" : "bg-secondary"
                          }`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </GlassPanel>

          {/* Bento 2: Commit Cadence (6 cols) */}
          <GlassPanel interactive className="md:col-span-6 h-full p-6 flex flex-col justify-between gap-5">
            <header className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-title text-title-md text-on-surface">
                  Commit cadence
                </h2>
                <p className="font-body text-body-sm text-on-surface-variant">
                  Commits and merges across recent intervals
                </p>
              </div>
              <span className="font-mono text-mono-sm text-secondary">
                {commitActivity.length} periods
              </span>
            </header>

            <div className="grid grid-cols-8 gap-2 items-end h-44 pt-4">
              {commitActivity.map((point, idx) => {
                const heightPct = Math.max(
                  Math.round((point.commits / maxActivity) * 100),
                  8
                );
                return (
                  <div
                    key={`${point.label}-${idx}`}
                    className="h-full flex flex-col items-center justify-end gap-2"
                  >
                    <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                      {point.commits}
                    </span>
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className="w-full rounded-t-sm bg-gradient-to-t from-primary to-secondary"
                        style={{ height: `${heightPct}%` }}
                        title={`${point.label}: ${point.commits} commits, ${point.merges} merges`}
                      />
                    </div>
                    <span className="font-mono text-mono-sm text-outline">
                      {point.label}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-outline-variant flex flex-wrap gap-3">
              {languages.map((lang) => (
                <div
                  key={lang.name}
                  className="flex items-center gap-2 font-mono text-mono-sm text-on-surface-variant"
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      LANG_BAR_CLASS[lang.color]
                    }`}
                  />
                  <span>
                    {lang.name} ({lang.percentage}%)
                  </span>
                </div>
              ))}
            </div>
          </GlassPanel>

          {/* Bento 3: Files That Change Together (12 cols) */}
          <GlassPanel className="md:col-span-12 p-6 flex flex-col gap-4">
            <header className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-title text-title-md text-on-surface">
                  Files that change together
                </h2>
                <p className="font-body text-body-sm text-on-surface-variant">
                  Pairs of files modified together in multiple commits
                </p>
              </div>
              <Link
                href={`/explorer?id=${encodeURIComponent(repoId)}`}
                className="font-mono text-mono-sm text-secondary hover:underline"
              >
                Inspect History →
              </Link>
            </header>

            {coChanges.length === 0 ? (
              <p className="font-body text-body-sm text-on-surface-variant">
                Not enough multi-file commits yet to detect recurring file pairs.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {coChanges.map((pair) => (
                  <div
                    key={`${pair.fileA}-${pair.fileB}`}
                    className="p-3 rounded-md bg-surface-container border border-outline-variant flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex flex-col gap-0.5 font-mono text-mono-sm">
                      <span className="text-on-surface truncate">{pair.fileA}</span>
                      <span className="text-on-surface-variant truncate">+ {pair.fileB}</span>
                    </div>
                    <span className="px-2.5 py-1 rounded-sm bg-primary-container border border-electric-violet/40 font-mono text-mono-sm text-on-primary-container shrink-0 tabular-nums">
                      {pair.count}× together
                    </span>
                  </div>
                ))}
              </div>
            )}
          </GlassPanel>

          {/* Bento 4: Contributors per Module (12 cols) */}
          <GlassPanel className="md:col-span-12 p-6 flex flex-col gap-5">
            <header className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-title text-title-md text-on-surface">
                  Top contributors
                </h2>
                <p className="font-body text-body-sm text-on-surface-variant">
                  Commit ownership and primary modules touched
                </p>
              </div>
              <Link
                href={`/modules?id=${encodeURIComponent(repoId)}`}
                className="font-mono text-mono-sm text-secondary hover:underline"
              >
                Inspect module graph →
              </Link>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch">
              {contributors.map((person) => (
                <div
                  key={person.name}
                  className="h-full p-4 rounded-md bg-surface-container border border-outline-variant flex flex-col justify-between gap-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-primary-container border border-electric-violet/40 flex items-center justify-center font-mono text-mono-sm text-on-primary-container shrink-0">
                        {person.initials}
                      </span>
                      <span className="font-title text-title-md text-on-surface truncate">
                        {person.name}
                      </span>
                    </div>
                    <span className="font-mono text-mono-sm text-secondary tabular-nums shrink-0">
                      {person.commits}
                    </span>
                  </div>

                  <div className="flex flex-col gap-1.5 font-mono text-mono-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-on-surface-variant">Top module</span>
                      <span className="text-on-surface truncate max-w-[130px]">
                        {person.topModule}
                      </span>
                    </div>
                    <div className="flex items-center justify-between tabular-nums">
                      <span className="text-success">
                        +{person.additions.toLocaleString()}
                      </span>
                      <span className="text-error">
                        -{person.deletions.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </GlassPanel>
        </div>
      </div>
    </main>
  );
}
