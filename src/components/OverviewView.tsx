"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { GlassPanel } from "@/components/GlassPanel";
import { triggerAskDrawer } from "@/lib/askDrawerBus";
import { useActiveRepoId } from "@/lib/useActiveRepoId";
import type { LanguageBreakdown, Module, RepoSummary } from "@/lib/types";

interface OverviewData {
  summary: RepoSummary;
  modules: Module[];
  languages: LanguageBreakdown[];
  latestCommitMessage?: string;
}

/**
 * Beginner-friendly "Start here" Overview screen (/overview) shown after repository analysis.
 */
export function OverviewView() {
  const { repoId, resolving } = useActiveRepoId();
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!repoId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    Promise.all([
      fetch(`/api/repo/${encodeURIComponent(repoId)}/modules`).then((r) =>
        r.ok ? r.json() : Promise.reject(new Error("Could not load module structure."))
      ),
      fetch(`/api/repo/${encodeURIComponent(repoId)}/insights`).then((r) =>
        r.ok ? r.json() : null
      ),
      fetch(`/api/repo/${encodeURIComponent(repoId)}/commits?limit=1`).then((r) =>
        r.ok ? r.json() : null
      ),
    ])
      .then(
        ([modRes, insightsRes, commitsRes]: [
          { summary: RepoSummary; modules: Module[] },
          { languages?: LanguageBreakdown[] } | null,
          { commits?: Array<{ message: string }> } | null,
        ]) => {
          if (cancelled) return;
          setData({
            summary: modRes.summary,
            modules: modRes.modules ?? [],
            languages: insightsRes?.languages ?? [],
            latestCommitMessage: commitsRes?.commits?.[0]?.message,
          });
        }
      )
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load repository overview."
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

  const starterQuestions = useMemo(() => {
    if (!data) return [];
    const topModule = [...data.modules].sort(
      (a, b) => b.fileCount - a.fileCount
    )[0];
    const primaryLang = data.languages[0]?.name ?? data.summary.primaryLanguage;

    const q1 = topModule
      ? `What does the "${topModule.name}" module do and what does it need?`
      : `How are the main modules organized on ${data.summary.defaultBranch}?`;
    const q2 = data.latestCommitMessage
      ? `What changed in the latest commit ("${data.latestCommitMessage.slice(0, 50)}")?`
      : `Summarize the most recent commits on ${data.summary.defaultBranch}.`;
    const q3 =
      primaryLang && primaryLang !== "Unknown"
        ? `Which ${primaryLang} files change most often and why?`
        : "Which commits include explicit reasons in their commit messages?";

    return [q1, q2, q3];
  }, [data]);

  if (resolving || loading) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 font-mono text-mono-sm text-on-surface-variant">
        Preparing your repository overview...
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
          explore
        </span>
        <h1 className="font-title text-title-lg text-on-surface">
          Start here by choosing a repository
        </h1>
        <p className="font-body text-body-md text-on-surface-variant max-w-md">
          Paste any public GitHub link on the home page to see its history,
          structure, and insights.
        </p>
        <Link
          href="/"
          className="px-4 py-2 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-electric-violet transition-colors duration-state-change"
        >
          Choose a Repository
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
          Could not load overview
        </h1>
        <p className="font-body text-body-md text-on-surface-variant max-w-md">
          {error ?? "Repository data could not be found in local cache."}
        </p>
        <Link
          href="/"
          className="px-4 py-2 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-electric-violet transition-colors duration-state-change"
        >
          Analyze Again
        </Link>
      </div>
    );
  }

  const { summary, modules, languages } = data;
  const totalLoc = modules.reduce((acc, m) => acc + m.linesOfCode, 0);
  const idQuery = `?id=${encodeURIComponent(repoId)}`;

  return (
    <main className="flex-1 p-gutter-lg max-w-5xl w-full mx-auto flex flex-col gap-gutter-lg">
      {/* Header */}
      <header className="flex flex-col gap-1.5">
        <span className="font-mono text-mono-sm text-secondary uppercase tracking-wider">
          Start here
        </span>
        <h1 className="font-headline text-headline-lg text-on-surface">
          {summary.fullName}
        </h1>
        <p className="font-body text-body-md text-on-surface-variant">
          A plain-English summary of this repository on branch{" "}
          <span className="font-mono text-secondary">{summary.defaultBranch}</span>.
          Pick one of the three steps below to explore.
        </p>
      </header>

      {/* At-a-glance numbers */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-md animate-view-stagger-1">
        <GlassPanel interactive className="p-4 flex flex-col gap-1">
          <span className="font-label text-label-sm text-on-surface-variant">
            Commits
          </span>
          <span className="font-mono text-headline-md text-on-surface tabular-nums">
            {summary.totalCommits.toLocaleString()}
          </span>
        </GlassPanel>
        <GlassPanel interactive className="p-4 flex flex-col gap-1">
          <span className="font-label text-label-sm text-on-surface-variant">
            Branches
          </span>
          <span className="font-mono text-headline-md text-secondary tabular-nums">
            {summary.totalBranches.toLocaleString()}
          </span>
        </GlassPanel>
        <GlassPanel interactive className="p-4 flex flex-col gap-1">
          <span className="font-label text-label-sm text-on-surface-variant">
            Contributors
          </span>
          <span className="font-mono text-headline-md text-on-surface tabular-nums">
            {summary.totalContributors.toLocaleString()}
          </span>
        </GlassPanel>
        <GlassPanel interactive className="p-4 flex flex-col gap-1">
          <span className="font-label text-label-sm text-on-surface-variant">
            Size
          </span>
          <span className="font-mono text-title-md text-on-surface tabular-nums">
            {summary.totalFiles} files • {totalLoc.toLocaleString()} lines
          </span>
        </GlassPanel>
      </div>

      {/* Languages */}
      {languages.length > 0 && (
        <GlassPanel className="p-5 flex flex-wrap items-center gap-3">
          <span className="font-label text-label-sm text-on-surface-variant mr-2">
            Languages:
          </span>
          {languages.map((lang) => (
            <span
              key={lang.name}
              className="px-3 py-1 rounded-full bg-surface-container border border-outline-variant font-mono text-mono-sm text-on-surface"
            >
              {lang.name} ({lang.percentage}%)
            </span>
          ))}
        </GlassPanel>
      )}

      {/* Three first-step buttons */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md animate-view-stagger-2">
        <Link
          href={`/explorer${idQuery}`}
          className="p-5 rounded-xl bg-primary-container/35 border border-electric-violet/35 hover:border-electric-violet tile-interactive flex flex-col justify-between gap-3"
        >
          <span
            className="material-symbols-outlined text-headline-md text-on-primary-container"
            aria-hidden="true"
          >
            commit
          </span>
          <div>
            <h2 className="font-title text-title-md text-on-surface">
              See how it evolved
            </h2>
            <p className="font-body text-body-sm text-on-surface-variant mt-1">
              Browse the History timeline, branches, and individual changes.
            </p>
          </div>
        </Link>

        <Link
          href={`/modules${idQuery}`}
          className="p-5 rounded-xl bg-white/[0.035] border border-white/[0.06] hover:bg-white/[0.06] hover:border-secondary/50 tile-interactive flex flex-col justify-between gap-3"
        >
          <span
            className="material-symbols-outlined text-headline-md text-secondary"
            aria-hidden="true"
          >
            hub
          </span>
          <div>
            <h2 className="font-title text-title-md text-on-surface">
              Explore the structure
            </h2>
            <p className="font-body text-body-sm text-on-surface-variant mt-1">
              See all {modules.length} folders and how they rely on each other.
            </p>
          </div>
        </Link>

        <button
          type="button"
          onClick={() => triggerAskDrawer()}
          className="p-5 rounded-xl bg-white/[0.035] border border-white/[0.06] hover:bg-white/[0.06] hover:border-electric-violet/50 tile-interactive text-left flex flex-col justify-between gap-3"
        >
          <span
            className="material-symbols-outlined text-headline-md text-electric-violet"
            aria-hidden="true"
          >
            auto_awesome
          </span>
          <div>
            <h2 className="font-title text-title-md text-on-surface">
              Ask a question
            </h2>
            <p className="font-body text-body-sm text-on-surface-variant mt-1">
              Open Commit Cat to ask questions backed by real files and commits.
            </p>
          </div>
        </button>
      </section>

      {/* Three real-data starter questions */}
      <GlassPanel className="p-6 flex flex-col gap-3">
        <h2 className="font-title text-title-md text-on-surface">
          Suggested questions for this repository
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {starterQuestions.map((question) => (
            <button
              key={question}
              type="button"
              onClick={() => triggerAskDrawer(question)}
              className="p-3.5 rounded-md bg-surface-container border border-outline-variant hover:border-electric-violet text-left font-body text-body-sm text-on-surface-variant hover:text-on-surface transition-colors duration-state-change"
            >
              “{question}”
            </button>
          ))}
        </div>
      </GlassPanel>
    </main>
  );
}
