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
  CommitActivityPoint,
  ContributorStat,
  Dependency,
  FileTreeNode,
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
  commitActivity: CommitActivityPoint[];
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
    badgeClass: "bg-red-500/15 border-red-400/50 text-red-300",
  },
  broken_import: {
    label: "Broken Local Import",
    badgeClass: "bg-orange-500/15 border-orange-400/50 text-orange-300",
  },
  missing_standard_file: {
    label: "Missing Standard File",
    badgeClass: "bg-yellow-500/15 border-yellow-400/50 text-yellow-200",
  },
};

function formatShortDate(iso?: string): string {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

const AVATAR_GRADIENTS = [
  "from-violet-600/80 to-indigo-500/80 border-violet-300/40",
  "from-cyan-600/80 to-teal-500/80 border-cyan-300/40",
  "from-emerald-600/80 to-green-500/80 border-emerald-300/40",
  "from-amber-600/80 to-orange-500/80 border-amber-300/40",
  "from-rose-600/80 to-pink-500/80 border-rose-300/40",
  "from-blue-600/80 to-sky-500/80 border-blue-300/40",
];

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function ProfileAvatar({
  src,
  alt,
  sizeClass = "w-7 h-7",
}: {
  src?: string;
  alt: string;
  sizeClass?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    const gradientClass =
      AVATAR_GRADIENTS[hashString(alt) % AVATAR_GRADIENTS.length];
    return (
      <span
        className={`${sizeClass} rounded-full bg-gradient-to-br ${gradientClass} border flex items-center justify-center text-white shrink-0`}
        title={alt}
      >
        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
          person
        </span>
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      title={alt}
      onError={() => setFailed(true)}
      className={`${sizeClass} rounded-full object-cover border border-white/20 bg-surface-container shrink-0`}
    />
  );
}

function TreeBranch({
  nodes,
  depth = 0,
}: {
  nodes: FileTreeNode[];
  depth?: number;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    // Auto-expand the first top-level folder so the preview feels alive immediately.
    const firstDir = nodes.find((n) => n.type === "dir");
    if (firstDir && depth === 0) {
      initial[firstDir.path] = true;
    }
    return initial;
  });

  return (
    <div className="flex flex-col gap-0.5">
      {nodes.slice(0, 24).map((node) => {
        const isDir = node.type === "dir";
        const isOpen = Boolean(expanded[node.path]);
        return (
          <div key={node.path} className="flex flex-col">
            <button
              type="button"
              onClick={() => {
                if (!isDir) return;
                setExpanded((prev) => ({ ...prev, [node.path]: !prev[node.path] }));
              }}
              style={{ paddingLeft: `${depth * 12 + 4}px` }}
              className={`flex items-center gap-1.5 py-0.5 pr-1 rounded text-left font-mono text-mono-sm truncate ${
                isDir
                  ? "text-on-surface hover:bg-white/[0.05] cursor-pointer"
                  : "text-on-surface-variant cursor-default"
              }`}
            >
              <span
                className="material-symbols-outlined text-[15px] text-secondary shrink-0"
                aria-hidden="true"
              >
                {isDir
                  ? isOpen
                    ? "folder_open"
                    : "folder"
                  : "description"}
              </span>
              <span className="truncate">{node.name}</span>
            </button>
            {isDir && isOpen && node.children && node.children.length > 0 && (
              <TreeBranch nodes={node.children} depth={depth + 1} />
            )}
          </div>
        );
      })}
    </div>
  );
}

function CommitSparkline({ points }: { points: CommitActivityPoint[] }) {
  const series = points.length > 0 ? points : [{ label: "Now", commits: 0, merges: 0 }];
  const maxVal = Math.max(1, ...series.map((p) => p.commits));
  const width = 240;
  const height = 44;
  const stepX = series.length > 1 ? width / (series.length - 1) : width;

  const coords = series.map((pt, idx) => {
    const x = series.length > 1 ? idx * stepX : width / 2;
    const y = height - 6 - ((pt.commits / maxVal) * (height - 12));
    return { x, y };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");
  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${height} L ${coords[0].x.toFixed(1)} ${height} Z`
      : "";

  return (
    <div className="rounded-md bg-[#07080F]/65 border border-white/[0.06] p-2">
      <div className="flex items-center justify-between mb-1">
        <span className="font-mono text-[10px] text-on-surface-variant uppercase tracking-wider">
          Commit frequency graph
        </span>
        <span className="font-mono text-[10px] text-secondary">
          {series.length} periods
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-11 overflow-visible"
        role="img"
        aria-label="Commit frequency graph"
      >
        <defs>
          <linearGradient id="spark-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {areaPath && <path d={areaPath} fill="url(#spark-area)" />}
        <path
          d={linePath}
          fill="none"
          stroke="#22D3EE"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

/**
 * Unified Full-Screen Repository Dashboard (/overview) matching the 4-card +
 * Interactive Architecture & Dependency Flow specification.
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
            commitActivity?: CommitActivityPoint[];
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
            commitActivity: insightsRes?.commitActivity ?? [],
            recentCommits: commitsRes?.commits ?? [],
            missingReport: missingRes?.report ?? {
              deletedFiles: [],
              brokenImports: [],
              missingStandardFiles: [],
              items: [],
              totalTrackedFiles: modRes.summary.totalFiles,
              totalFolders: modRes.modules?.length ?? 0,
              samplePaths: [],
              tree: [],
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
      if (!q) return true;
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
  }, [data, missingSearch]);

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
      router.push(`/analyze?repo=${encodeURIComponent(trimmed)}`);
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
    commitActivity,
    recentCommits,
    missingReport,
    brokenEdges,
  } = data;

  const idQuery = `?id=${encodeURIComponent(repoId)}`;
  const totalContribCommits = Math.max(
    1,
    contributors.reduce((sum, c) => sum + c.commits, 0)
  );
  const treeNodes: FileTreeNode[] =
    missingReport.tree && missingReport.tree.length > 0
      ? missingReport.tree
      : missingReport.samplePaths.map((p) => ({
          name: p.replace(/\/$/, ""),
          path: p.replace(/\/$/, ""),
          type: p.endsWith("/") ? "dir" : "file",
        }));

  return (
    <main className="flex-1 p-gutter-lg max-w-[1440px] w-full mx-auto flex flex-col gap-gutter-md">
      {/* 1. Top Navigation Bar */}
      <GlassPanel className="px-4 py-3 flex flex-wrap items-center justify-between gap-4">
        {/* Left: Larger purple/blue gradient logo + bold title */}
        <Link
          href="/"
          className="flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-violet"
        >
          <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-electric-violet via-primary to-secondary/80 shadow-[0_0_24px_rgba(139,92,246,0.4)] flex items-center justify-center text-white">
            <span className="material-symbols-outlined text-2xl" aria-hidden="true">
              account_tree
            </span>
          </span>
          <span className="font-display text-title-lg font-bold tracking-tight text-on-surface">
            Git History Explorer
          </span>
        </Link>

        {/* Center: Real-time repository search input + Grounded pill badge */}
        <div className="flex-1 min-w-[280px] max-w-2xl flex flex-col gap-1.5">
          <form onSubmit={handleAnalyzeUrl} className="flex items-center gap-2">
            <div className="relative flex-1">
              <span
                className="material-symbols-outlined text-title-sm text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="text"
                value={repoUrlInput}
                onChange={(e) => setRepoUrlInput(e.target.value)}
                placeholder="https://github.com/owner/repo"
                aria-label="Repository URL"
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#07080F]/70 border border-outline-variant font-mono text-mono-sm text-on-surface placeholder:text-on-surface-variant focus:border-electric-violet focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={urlSubmitting || !repoUrlInput.trim()}
              className="px-4 py-2 rounded-lg bg-primary text-on-primary font-label text-label-sm hover:bg-electric-violet disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {urlSubmitting ? "Analyzing..." : "Analyze"}
            </button>
          </form>
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-secondary/10 border border-secondary/35 font-mono text-[11px] text-secondary">
              <span className="w-1.5 h-1.5 rounded-full bg-secondary" />
              Real-time Grounded Analysis • 100% Deterministic
            </span>
            {urlError && (
              <span className="font-body text-[11px] text-red-300">{urlError}</span>
            )}
          </div>
        </div>

        {/* Right: Notification bell, user avatar, and clear status */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => triggerAskDrawer()}
            aria-label="Repository notifications and Commit Cat"
            className="relative w-9 h-9 rounded-lg bg-white/[0.05] border border-white/[0.12] hover:border-secondary/60 flex items-center justify-center text-on-surface-variant hover:text-on-surface transition-colors"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              notifications
            </span>
            {missingReport.items.length > 0 && (
              <span className="absolute -top-1 -right-1 px-1.5 min-w-[18px] h-[18px] rounded-full bg-amber-500 text-[#07080F] font-mono text-[10px] font-bold flex items-center justify-center">
                {missingReport.items.length}
              </span>
            )}
          </button>

          <ProfileAvatar
            src={`https://github.com/${encodeURIComponent(summary.owner)}.png?size=64`}
            alt={summary.owner}
            sizeClass="w-9 h-9"
          />

          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/40 font-mono text-[11px] text-emerald-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            Synced
          </span>
        </div>
      </GlassPanel>

      {/* 2. Four Summary & Action Cards (Upper Grid - 4 equal columns) */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-gutter-md animate-view-stagger-1">
        {/* Card 1: File Structure */}
        <GlassPanel className="p-4 flex flex-col justify-between gap-3">
          <div className="flex flex-col gap-2.5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-title-md text-secondary" aria-hidden="true">
                  folder
                </span>
                <h2 className="font-title text-title-md text-on-surface">
                  File Structure
                </h2>
              </div>
            </div>

            <p className="font-mono text-mono-sm text-on-surface-variant">
              {missingReport.totalTrackedFiles.toLocaleString()} files in{" "}
              {missingReport.totalFolders.toLocaleString()} directories
            </p>

            {/* Interactive tree preview with expand/collapse */}
            <div className="rounded-md bg-[#07080F]/65 border border-white/[0.06] p-2 h-52 overflow-y-auto">
              {treeNodes.length > 0 ? (
                <TreeBranch nodes={treeNodes} />
              ) : (
                <span className="font-body text-body-sm text-on-surface-variant">
                  No tracked files found.
                </span>
              )}
            </div>

            {/* Language breakdown indicators */}
            <p className="font-mono text-[11px] text-secondary truncate">
              {languages.length > 0
                ? languages
                    .slice(0, 3)
                    .map((l) => `${l.name} ${l.percentage}%`)
                    .join(" • ")
                : summary.primaryLanguage}
            </p>
          </div>

          <Link
            href={`/modules${idQuery}`}
            className="w-full py-2 px-3 rounded-lg bg-white/[0.06] border border-white/[0.12] hover:border-secondary/60 hover:bg-white/[0.1] font-label text-label-sm text-on-surface inline-flex items-center justify-center gap-2 transition-colors"
          >
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              account_tree
            </span>
            Browse Tree
          </Link>
        </GlassPanel>

        {/* Card 2: Missing Files (Searchable) */}
        <GlassPanel className="p-4 flex flex-col gap-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="material-symbols-outlined text-title-md text-amber-400" aria-hidden="true">
                find_in_page
              </span>
              <h2 className="font-title text-title-md text-on-surface truncate">
                Missing Files (Searchable)
              </h2>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/40 font-mono text-[11px] text-amber-300 tabular-nums">
              {missingReport.items.length}
            </span>
          </div>

          {/* Search Input */}
          <div className="relative">
            <span
              className="material-symbols-outlined text-[16px] text-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="search"
              value={missingSearch}
              onChange={(e) => setMissingSearch(e.target.value)}
              placeholder="Search missing files, deleted artifacts, or commit hashes..."
              aria-label="Search missing files, deleted artifacts, or commit hashes"
              className="w-full pl-8 pr-2.5 py-1.5 rounded-md bg-[#07080F]/70 border border-outline-variant font-mono text-mono-sm text-on-surface placeholder:text-on-surface-variant focus:border-electric-violet focus:outline-none"
            />
          </div>

          {/* Interactive Missing Files List */}
          <div className="rounded-md bg-[#07080F]/65 border border-white/[0.06] p-2 flex-1 min-h-[240px] max-h-64 overflow-y-auto flex flex-col gap-2">
            {filteredMissingItems.length === 0 ? (
              <p className="p-2 font-body text-body-sm text-on-surface-variant">
                {missingReport.items.length === 0
                  ? "No deleted files, broken local imports, or missing standard files detected."
                  : "No matching missing files found."}
              </p>
            ) : (
              filteredMissingItems.slice(0, 30).map((item) => {
                const meta = CATEGORY_META[item.category];
                return (
                  <div
                    key={item.id}
                    className="p-2 rounded bg-white/[0.03] border border-white/[0.07] flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`px-1.5 py-0.5 rounded border font-mono text-[10px] ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                      {item.commitHash && (
                        <Link
                          href={`/explorer${idQuery}&commit=${encodeURIComponent(item.commitHash)}`}
                          className="px-2 py-0.5 rounded bg-white/[0.06] border border-white/[0.12] hover:border-secondary/60 font-label text-[10px] text-secondary whitespace-nowrap transition-colors"
                        >
                          View Last Commit
                        </Link>
                      )}
                    </div>

                    <span
                      className="font-mono text-mono-sm text-on-surface truncate"
                      title={
                        item.category === "broken_import" && item.importedFrom
                          ? `${item.importedFrom} → import from '${item.specifier ?? item.path}'`
                          : item.path
                      }
                    >
                      {item.category === "broken_import" && item.importedFrom
                        ? `${item.importedFrom} → import from '${item.specifier ?? item.path}'`
                        : item.path}
                    </span>

                    <span className="font-body text-[11px] text-on-surface-variant truncate">
                      {item.category === "deleted_from_git" && item.shortHash
                        ? `Last seen commit ${item.shortHash}${item.author ? ` by ${item.author}` : ""}${item.date ? ` on ${formatShortDate(item.date)}` : ""}`
                        : item.category === "broken_import"
                          ? "Unresolved"
                          : "Not found in HEAD tree"}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </GlassPanel>

        {/* Card 3: Contributors */}
        <GlassPanel className="p-4 flex flex-col justify-between gap-3">
          <div className="flex flex-col gap-2.5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-title-md text-electric-violet" aria-hidden="true">
                  group
                </span>
                <h2 className="font-title text-title-md text-on-surface">
                  Contributors
                </h2>
              </div>
              <span className="font-mono text-mono-sm text-secondary">
                {summary.totalContributors}
              </span>
            </div>

            <div className="rounded-md bg-[#07080F]/65 border border-white/[0.06] p-2.5 h-60 overflow-y-auto flex flex-col gap-2.5">
              {contributors.length > 0 ? (
                contributors.slice(0, 8).map((person) => {
                  const pct = Math.round(
                    (person.commits / totalContribCommits) * 100
                  );
                  return (
                    <div
                      key={person.name}
                      className="flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ProfileAvatar
                          src={person.avatarUrl}
                          alt={person.name}
                          sizeClass="w-7 h-7"
                        />
                        <span className="font-body text-body-sm text-on-surface truncate">
                          {person.name}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-secondary whitespace-nowrap tabular-nums">
                        {person.commits} commits ({pct}%)
                      </span>
                    </div>
                  );
                })
              ) : (
                <span className="font-body text-body-sm text-on-surface-variant">
                  No contributor metadata found.
                </span>
              )}
            </div>
          </div>

          <Link
            href={`/insights${idQuery}`}
            className="text-label-sm font-label text-secondary hover:underline inline-flex items-center gap-1"
          >
            View all contributor stats →
          </Link>
        </GlassPanel>

        {/* Card 4: Commits & Activity */}
        <GlassPanel className="p-4 flex flex-col justify-between gap-3">
          <div className="flex flex-col gap-2 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-title-md text-secondary" aria-hidden="true">
                  commit
                </span>
                <h2 className="font-title text-title-md text-on-surface">
                  Commits &amp; Activity
                </h2>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 font-mono text-mono-sm">
              <span className="text-on-surface tabular-nums">
                {summary.totalCommits.toLocaleString()} total commits
              </span>
              <span className="px-2 py-0.5 rounded bg-white/[0.05] border border-white/[0.1] text-secondary text-[11px]">
                Branch: {summary.defaultBranch}
              </span>
            </div>

            <div className="rounded-md bg-[#07080F]/65 border border-white/[0.06] p-2 h-40 overflow-y-auto flex flex-col gap-1.5">
              {recentCommits.length > 0 ? (
                recentCommits.slice(0, 6).map((commit) => (
                  <Link
                    key={commit.hash}
                    href={`/explorer${idQuery}&commit=${encodeURIComponent(commit.hash)}`}
                    className="p-1.5 rounded hover:bg-white/[0.05] flex flex-col gap-0.5 transition-colors"
                  >
                    <span className="font-body text-body-sm text-on-surface truncate">
                      {commit.message}
                    </span>
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-on-surface-variant">
                      <span className="truncate">{commit.author}</span>
                      <span>{formatShortDate(commit.date)}</span>
                    </div>
                  </Link>
                ))
              ) : (
                <span className="font-body text-body-sm text-on-surface-variant">
                  No commits found.
                </span>
              )}
            </div>
          </div>

          <CommitSparkline points={commitActivity} />
        </GlassPanel>
      </section>

      {/* 3. Full-Width Lower Section: Architecture & Dependency Flow (Interactive) */}
      <ArchitectureDiagram
        repoId={repoId}
        modules={modules}
        dependencies={dependencies}
        brokenEdges={brokenEdges}
      />
    </main>
  );
}
