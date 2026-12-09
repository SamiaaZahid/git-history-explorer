"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArchitectureDiagram } from "@/components/ArchitectureDiagram";
import { GlassPanel } from "@/components/GlassPanel";
import { triggerAskDrawer } from "@/lib/askDrawerBus";
import { useActiveRepoId } from "@/lib/useActiveRepoId";
import type {
  BrokenModuleEdge,
  Commit,
  ContributorStat,
  Dependency,
  LanguageBreakdown,
  MissingFileCategory,
  MissingFileItem,
  MissingFilesReport,
  Module,
  RepoSummary,
} from "@/lib/types";

interface OverviewData {
  summary: RepoSummary;
  modules: Module[];
  dependencies: Dependency[];
  languages: LanguageBreakdown[];
  contributors: ContributorStat[];
  recentCommits: Commit[];
  missingReport: MissingFilesReport;
  brokenEdges: BrokenModuleEdge[];
}

const CATEGORY_META: Record<
  MissingFileCategory,
  { label: string; badgeClass: string }
> = {
  deleted_from_git: {
    label: "Deleted from Git",
    badgeClass:
      "bg-red-500/15 border-red-400/40 text-red-300",
  },
  broken_import: {
    label: "Broken Import",
    badgeClass:
      "bg-amber-500/15 border-amber-400/40 text-amber-300",
  },
  missing_standard_file: {
    label: "Missing Standard File",
    badgeClass:
      "bg-violet-500/15 border-electric-violet/40 text-on-primary-container",
  },
};

function formatShortDate(iso?: string): string {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Unified Repository Overview Dashboard (/overview) featuring the 4 summary cards
 * (File Structure, Missing Files with search, Contributors, Commits & Activity)
 * and the interactive Architecture & Dependency Diagram below.
 */
export function OverviewView() {
  const router = useRouter();
  const { repoId, resolving } = useActiveRepoId();
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [repoUrlInput, setRepoUrlInput] = useState("");
  const [urlSubmitting, setUrlSubmitting] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  const [missingSearch, setMissingSearch] = useState("");
  const [missingFilter, setMissingFilter] = useState<
    "all" | MissingFileCategory
  >("all");

  useEffect(() => {
    if (!repoId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    Promise.all([
      fetch(`/api/repo/${encodeURIComponent(repoId)}/modules`).then((r) =>
        r.ok
          ? r.json()
          : Promise.reject(new Error("Could not load module structure."))
      ),
      fetch(`/api/repo/${encodeURIComponent(repoId)}/insights`).then((r) =>
        r.ok ? r.json() : null
      ),
      fetch(`/api/repo/${encodeURIComponent(repoId)}/commits?limit=6`).then(
        (r) => (r.ok ? r.json() : null)
      ),
      fetch(`/api/repo/${encodeURIComponent(repoId)}/missing`).then((r) =>
        r.ok ? r.json() : null
      ),
    ])
      .then(
        ([modRes, insightsRes, commitsRes, missingRes]: [
          {
            summary: RepoSummary;
            modules: Module[];
            dependencies?: Dependency[];
          },
          {
            languages?: LanguageBreakdown[];
            contributors?: ContributorStat[];
          } | null,
          { commits?: Commit[] } | null,
          {
            report?: MissingFilesReport;
            brokenEdges?: BrokenModuleEdge[];
          } | null,
        ]) => {
          if (cancelled) return;
          setRepoUrlInput(modRes.summary.url);
          setData({
            summary: modRes.summary,
            modules: modRes.modules ?? [],
            dependencies: modRes.dependencies ?? [],
            languages: insightsRes?.languages ?? [],
            contributors: insightsRes?.contributors ?? [],
            recentCommits: commitsRes?.commits ?? [],
            missingReport: missingRes?.report ?? {
              deletedFiles: [],
              brokenImports: [],
              missingStandardFiles: [],
              items: [],
              totalTrackedFiles: modRes.summary.totalFiles,
              totalFolders: modRes.modules?.length ?? 0,
              samplePaths: [],
            },
            brokenEdges: missingRes?.brokenEdges ?? [],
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

  const filteredMissingItems = useMemo<MissingFileItem[]>(() => {
    if (!data) return [];
    const q = missingSearch.trim().toLowerCase();
    return data.missingReport.items.filter((item) => {
      if (missingFilter !== "all" && item.category !== missingFilter) {
        return false;
      }
      if (!q) return true;
      // Allow natural phrases like "missing file" as well as file names, extensions, and hashes.
      if (q === "missing" || q === "missing file" || q === "missing files") {
        return true;
      }
      const haystack = [
        item.path,
        item.commitHash ?? "",
        item.shortHash ?? "",
        item.author ?? "",
        item.importedFrom ?? "",
        item.specifier ?? "",
        item.reason,
        CATEGORY_META[item.category].label,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [data, missingSearch, missingFilter]);

  const starterQuestions = useMemo(() => {
    if (!data) return [];
    const topModule = [...data.modules].sort(
      (a, b) => b.fileCount - a.fileCount
    )[0];
    const primaryLang = data.languages[0]?.name ?? data.summary.primaryLanguage;

    const q1 = topModule
      ? `What does the "${topModule.name}" module do and what does it need?`
      : `How are the main modules organized on ${data.summary.defaultBranch}?`;
    const latestCommit = data.recentCommits[0];
    const q2 = latestCommit
      ? `What changed in the latest commit ("${latestCommit.message.slice(0, 50)}")?`
      : `Summarize the most recent commits on ${data.summary.defaultBranch}.`;
    const q3 =
      primaryLang && primaryLang !== "Unknown"
        ? `Which ${primaryLang} files change most often and why?`
        : "Which commits include explicit reasons in their commit messages?";

    return [q1, q2, q3];
  }, [data]);

  const handleAnalyzeUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = repoUrlInput.trim();
    if (!trimmed) return;
    setUrlSubmitting(true);
    setUrlError(null);
    try {
      const res = await fetch("/api/repo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: trimmed }),
      });
      const json = (await res.json()) as { id?: string; message?: string };
      if (!res.ok || !json.id) {
        throw new Error(json.message ?? "Could not start repository analysis.");
      }
      router.push(`/analyze?job=${encodeURIComponent(json.id)}`);
    } catch (err) {
      setUrlError(
        err instanceof Error ? err.message : "Failed to analyze repository."
      );
    } finally {
      setUrlSubmitting(false);
    }
  };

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

  const {
    summary,
    modules,
    dependencies,
    languages,
    contributors,
    recentCommits,
    missingReport,
    brokenEdges,
  } = data;
  const totalLoc = modules.reduce((acc, m) => acc + m.linesOfCode, 0);
  const idQuery = `?id=${encodeURIComponent(repoId)}`;

  return (
    <main className="flex-1 p-gutter-lg max-w-7xl w-full mx-auto flex flex-col gap-gutter-lg">
      {/* Top Repository URL Bar & Header */}
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="font-mono text-mono-sm text-secondary uppercase tracking-wider">
              Repository Dashboard
            </span>
            <div className="flex flex-wrap items-center gap-2.5 mt-0.5">
              <h1 className="font-headline text-headline-lg text-on-surface">
                {summary.fullName}
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-surface-container border border-secondary/40 font-mono text-mono-sm text-secondary">
                {summary.defaultBranch}
              </span>
            </div>
          </div>

          <form
            onSubmit={handleAnalyzeUrl}
            className="flex items-center gap-2 w-full sm:w-auto sm:min-w-[360px]"
          >
            <input
              type="text"
              value={repoUrlInput}
              onChange={(e) => setRepoUrlInput(e.target.value)}
              placeholder="https://github.com/owner/repo"
              aria-label="Repository URL"
              className="flex-1 px-3 py-1.5 rounded-md bg-surface-container border border-outline-variant font-mono text-mono-sm text-on-surface placeholder:text-on-surface-variant focus:border-electric-violet focus:outline-none"
            />
            <button
              type="submit"
              disabled={urlSubmitting || !repoUrlInput.trim()}
              className="px-3.5 py-1.5 rounded-md bg-primary text-on-primary font-label text-label-sm hover:bg-electric-violet disabled:opacity-50 transition-colors duration-state-change whitespace-nowrap"
            >
              {urlSubmitting ? "Loading..." : "Analyze Repo"}
            </button>
          </form>
        </div>

        {urlError && (
          <p className="font-body text-body-sm text-red-300">{urlError}</p>
        )}

        {languages.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {languages.slice(0, 6).map((lang) => (
              <span
                key={lang.name}
                className="px-2.5 py-0.5 rounded-full bg-surface-container border border-outline-variant font-mono text-mono-sm text-on-surface-variant"
              >
                {lang.name} ({lang.percentage}%)
              </span>
            ))}
          </div>
        )}
      </header>

      {/* 4 High-Level Summary Cards Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-gutter-md animate-view-stagger-1">
        {/* Card 1: File Structure */}
        <GlassPanel className="p-4 flex flex-col justify-between gap-3">
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-md text-on-surface-variant uppercase tracking-wider">
                File Structure
              </span>
              <span
                className="material-symbols-outlined text-title-md text-secondary"
                aria-hidden="true"
              >
                folder_open
              </span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono text-headline-md text-on-surface tabular-nums">
                {missingReport.totalTrackedFiles.toLocaleString()}
              </span>
              <span className="font-body text-body-sm text-on-surface-variant">
                files • {missingReport.totalFolders.toLocaleString()} folders
              </span>
            </div>

            <p className="font-mono text-mono-sm text-on-surface-variant">
              {totalLoc.toLocaleString()} lines across {modules.length} modules
            </p>

            {/* Tree Preview */}
            <div className="mt-1 rounded-md bg-[#07080F]/60 border border-white/[0.06] p-2.5 max-h-48 overflow-y-auto flex flex-col gap-1 font-mono text-mono-sm">
              {missingReport.samplePaths.length > 0 ? (
                missingReport.samplePaths.map((entry) => (
                  <div
                    key={entry}
                    className="flex items-center gap-1.5 text-on-surface-variant truncate"
                  >
                    <span className="text-secondary">
                      {entry.endsWith("/") ? "▸" : "•"}
                    </span>
                    <span className="truncate">{entry}</span>
                  </div>
                ))
              ) : (
                <span className="text-on-surface-variant">
                  No tracked tree entries found.
                </span>
              )}
            </div>
          </div>

          <Link
            href={`/modules${idQuery}`}
            className="text-label-sm font-label text-secondary hover:underline inline-flex items-center gap-1"
          >
            Explore modules &amp; tree →
          </Link>
        </GlassPanel>

        {/* Card 2: Missing Files (Dedicated Search + Real List) */}
        <GlassPanel className="p-4 flex flex-col justify-between gap-3">
          <div className="flex flex-col gap-2.5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-md text-on-surface-variant uppercase tracking-wider">
                Missing Files
              </span>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/40 font-mono text-mono-sm text-amber-300 tabular-nums">
                {missingReport.items.length}
              </span>
            </div>

            <input
              type="search"
              value={missingSearch}
              onChange={(e) => setMissingSearch(e.target.value)}
              placeholder='Search "missing file", .ts, hash...'
              aria-label="Search missing files"
              className="w-full px-2.5 py-1.5 rounded-md bg-surface-container border border-outline-variant font-mono text-mono-sm text-on-surface placeholder:text-on-surface-variant focus:border-electric-violet focus:outline-none"
            />

            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "deleted_from_git", label: "Deleted" },
                  { id: "broken_import", label: "Broken" },
                  { id: "missing_standard_file", label: "Standard" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMissingFilter(tab.id)}
                  className={`px-2 py-0.5 rounded text-label-sm font-label border transition-colors ${
                    missingFilter === tab.id
                      ? "bg-primary/25 border-electric-violet text-on-surface"
                      : "bg-white/[0.03] border-white/[0.08] text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="rounded-md bg-[#07080F]/60 border border-white/[0.06] p-2 max-h-48 overflow-y-auto flex flex-col gap-2">
              {filteredMissingItems.length === 0 ? (
                <p className="p-2 font-body text-body-sm text-on-surface-variant">
                  {missingReport.items.length === 0
                    ? "No deleted files, broken imports, or missing standard files detected."
                    : "No missing files match your search."}
                </p>
              ) : (
                filteredMissingItems.slice(0, 25).map((item) => {
                  const meta = CATEGORY_META[item.category];
                  return (
                    <div
                      key={item.id}
                      className="p-2 rounded bg-white/[0.03] border border-white/[0.06] flex flex-col gap-1"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={`px-1.5 py-0.5 rounded border font-mono text-[10px] ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                        {item.commitHash && item.shortHash && (
                          <Link
                            href={`/explorer${idQuery}&commit=${encodeURIComponent(item.commitHash)}`}
                            className="font-mono text-[11px] text-secondary hover:underline"
                            title={`Open commit ${item.commitHash}`}
                          >
                            {item.shortHash}
                          </Link>
                        )}
                      </div>
                      <span
                        className="font-mono text-mono-sm text-on-surface truncate"
                        title={item.path}
                      >
                        {item.path}
                      </span>
                      {(item.author || item.importedFrom) && (
                        <span className="font-body text-[11px] text-on-surface-variant truncate">
                          {item.author
                            ? `${item.author}${item.date ? ` • ${formatShortDate(item.date)}` : ""}`
                            : `in ${item.importedFrom}`}
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </GlassPanel>

        {/* Card 3: Contributors */}
        <GlassPanel className="p-4 flex flex-col justify-between gap-3">
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-md text-on-surface-variant uppercase tracking-wider">
                Contributors
              </span>
              <span
                className="material-symbols-outlined text-title-md text-electric-violet"
                aria-hidden="true"
              >
                group
              </span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono text-headline-md text-on-surface tabular-nums">
                {summary.totalContributors.toLocaleString()}
              </span>
              <span className="font-body text-body-sm text-on-surface-variant">
                active committers
              </span>
            </div>

            <div className="mt-1 rounded-md bg-[#07080F]/60 border border-white/[0.06] p-2.5 max-h-48 overflow-y-auto flex flex-col gap-2">
              {contributors.length > 0 ? (
                contributors.slice(0, 6).map((person) => (
                  <div
                    key={person.name}
                    className="flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-primary-container border border-electric-violet/40 flex items-center justify-center font-mono text-[10px] text-on-primary-container shrink-0">
                        {person.initials}
                      </span>
                      <span className="font-body text-body-sm text-on-surface truncate">
                        {person.name}
                      </span>
                    </div>
                    <span className="font-mono text-mono-sm text-secondary tabular-nums shrink-0">
                      {person.commits}
                    </span>
                  </div>
                ))
              ) : (
                <span className="font-body text-body-sm text-on-surface-variant">
                  No contributor stats available.
                </span>
              )}
            </div>
          </div>

          <Link
            href={`/insights${idQuery}`}
            className="text-label-sm font-label text-secondary hover:underline inline-flex items-center gap-1"
          >
            View contributor insights →
          </Link>
        </GlassPanel>

        {/* Card 4: Commits & Activity */}
        <GlassPanel className="p-4 flex flex-col justify-between gap-3">
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-md text-on-surface-variant uppercase tracking-wider">
                Commits &amp; Activity
              </span>
              <span className="px-2 py-0.5 rounded bg-white/[0.05] border border-white/[0.1] font-mono text-[11px] text-secondary">
                {summary.totalBranches} branches
              </span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono text-headline-md text-on-surface tabular-nums">
                {summary.totalCommits.toLocaleString()}
              </span>
              <span className="font-body text-body-sm text-on-surface-variant">
                commits on {summary.defaultBranch}
              </span>
            </div>

            <div className="mt-1 rounded-md bg-[#07080F]/60 border border-white/[0.06] p-2.5 max-h-48 overflow-y-auto flex flex-col gap-2">
              {recentCommits.length > 0 ? (
                recentCommits.slice(0, 5).map((commit) => (
                  <Link
                    key={commit.hash}
                    href={`/explorer${idQuery}&commit=${encodeURIComponent(commit.hash)}`}
                    className="flex flex-col gap-0.5 p-1.5 rounded hover:bg-white/[0.05] transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-secondary">
                        {commit.shortHash}
                      </span>
                      <span className="font-mono text-[10px] text-on-surface-variant">
                        {formatShortDate(commit.date)}
                      </span>
                    </div>
                    <span className="font-body text-body-sm text-on-surface truncate">
                      {commit.message}
                    </span>
                  </Link>
                ))
              ) : (
                <span className="font-body text-body-sm text-on-surface-variant">
                  No recent commits found.
                </span>
              )}
            </div>
          </div>

          <Link
            href={`/explorer${idQuery}`}
            className="text-label-sm font-label text-secondary hover:underline inline-flex items-center gap-1"
          >
            Open Commit Graph →
          </Link>
        </GlassPanel>
      </section>

      {/* Architecture / Dependency Diagram directly below the 4 cards */}
      <ArchitectureDiagram
        repoId={repoId}
        modules={modules}
        dependencies={dependencies}
        brokenEdges={brokenEdges}
      />

      {/* Starter questions for Commit Cat */}
      <GlassPanel className="p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-title text-title-md text-on-surface">
            Ask Commit Cat about this repository
          </h2>
          <button
            type="button"
            onClick={() => triggerAskDrawer()}
            className="text-label-sm font-label text-secondary hover:underline"
          >
            Open Chat Drawer →
          </button>
        </div>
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
