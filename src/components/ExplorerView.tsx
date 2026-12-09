"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CommitGraph3D } from "@/components/CommitGraph3D";
import { HelpTooltip } from "@/components/HelpTooltip";
import { useActiveRepoId } from "@/lib/useActiveRepoId";
import { useAnimationsEnabled } from "@/lib/useAnimationsEnabled";
import type { Branch, Commit, CommitDetail } from "@/lib/types";

const BRANCH_HEX: Record<Branch["color"], string> = {
  violet: "#8B5CF6",
  cyan: "#22D3EE",
  amber: "#FBBF24",
  emerald: "#34D399",
};

interface ExplainResponse {
  summary: string;
  source: "ai" | "fallback";
  model: string;
  cached: boolean;
}

/**
 * Interactive Commit Graph & Commit Detail Inspector (/explorer).
 * Backed by GET /api/repo/[id]/commits, GET /api/repo/[id]/commit/[hash], and POST /api/explain/commit.
 */
export function ExplorerView() {
  const { repoId, resolving } = useActiveRepoId();
  const searchParams = useSearchParams();
  const requestedCommit = searchParams.get("commit")?.trim() ?? "";
  const { animationsEnabled } = useAnimationsEnabled();
  const [viewMode, setViewMode] = useState<"2d" | "3d">("2d");
  const [commits, setCommits] = useState<Commit[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedBranch, setSelectedBranch] = useState<string>("all");
  const [selectedAuthor, setSelectedAuthor] = useState<string>("all");
  const [searchText, setSearchText] = useState<string>("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [selectedHash, setSelectedHash] = useState<string>("");
  const [copied, setCopied] = useState(false);

  const [detail, setDetail] = useState<CommitDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [explanation, setExplanation] = useState<ExplainResponse | null>(null);
  const [explainLoading, setExplainLoading] = useState(false);
  const [explainError, setExplainError] = useState<string | null>(null);

  useEffect(() => {
    if (!repoId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(`/api/repo/${encodeURIComponent(repoId)}/commits?limit=200`)
      .then(async (res) => {
        const data = (await res.json()) as {
          commits?: Commit[];
          branches?: Branch[];
          message?: string;
        };
        if (!res.ok) {
          throw new Error(data.message ?? "Failed to load commits.");
        }
        return data;
      })
      .then((data) => {
        if (cancelled) return;
        const loadedCommits = data.commits ?? [];
        setCommits(loadedCommits);
        setBranches(data.branches ?? []);
        const matched = requestedCommit
          ? loadedCommits.find(
              (c) =>
                c.hash === requestedCommit ||
                c.shortHash === requestedCommit ||
                c.hash.startsWith(requestedCommit)
            )
          : undefined;
        setSelectedHash(matched?.hash ?? loadedCommits[0]?.hash ?? "");
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load commit history."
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

  const branchColorMap = useMemo(() => {
    const map = new Map<string, { color: string; laneIndex: number }>();
    branches.forEach((b) => {
      map.set(b.name, { color: BRANCH_HEX[b.color], laneIndex: b.laneIndex });
    });
    return map;
  }, [branches]);

  const authors = useMemo(() => {
    const unique = new Set<string>();
    commits.forEach((c) => unique.add(c.author));
    return Array.from(unique);
  }, [commits]);

  const filteredCommits = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return commits.filter((c) => {
      const branchOk =
        selectedBranch === "all" ||
        c.branch === selectedBranch ||
        (c.branches ?? []).includes(selectedBranch);
      const authorOk = selectedAuthor === "all" || c.author === selectedAuthor;
      const textOk =
        !q ||
        c.message.toLowerCase().includes(q) ||
        c.shortHash.toLowerCase().includes(q) ||
        (c.files ?? []).some((f) => f.toLowerCase().includes(q));
      return branchOk && authorOk && textOk;
    });
  }, [commits, selectedBranch, selectedAuthor, searchText]);

  const activeCommit = useMemo(
    () =>
      filteredCommits.find((c) => c.hash === selectedHash) ??
      filteredCommits[0] ??
      null,
    [filteredCommits, selectedHash]
  );

  // Load full commit detail (diff stats, branches, touchedModules) when selection changes
  useEffect(() => {
    if (!repoId || !activeCommit) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setExplanation(null);
    setExplainError(null);

    fetch(
      `/api/repo/${encodeURIComponent(repoId)}/commit/${encodeURIComponent(activeCommit.hash)}`
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data: CommitDetail | null) => {
        if (!cancelled) setDetail(data);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [repoId, activeCommit]);

  const handleCopyHash = async (hash: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
  };

  const handleExplainCommit = async () => {
    if (!repoId || !activeCommit) return;
    setExplainLoading(true);
    setExplainError(null);
    try {
      const res = await fetch("/api/explain/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repoId,
          hash: activeCommit.hash,
          stream: false,
        }),
      });
      const data = (await res.json()) as ExplainResponse & { message?: string };
      if (!res.ok) {
        throw new Error(data.message ?? "Failed to explain commit.");
      }
      setExplanation(data);
    } catch (err) {
      setExplainError(
        err instanceof Error ? err.message : "Failed to explain commit."
      );
    } finally {
      setExplainLoading(false);
    }
  };

  if (resolving || loading) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 font-mono text-mono-sm text-on-surface-variant">
        Loading commit graph...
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
          account_tree
        </span>
        <h1 className="font-title text-title-lg text-on-surface">
          No repository analyzed yet
        </h1>
        <p className="font-body text-body-md text-on-surface-variant max-w-md">
          Analyze a public GitHub repository first to explore its real commit
          and branch lineage.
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

  if (error) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center p-8 gap-4">
        <span
          className="material-symbols-outlined text-headline-lg text-error"
          aria-hidden="true"
        >
          error
        </span>
        <h1 className="font-title text-title-lg text-on-surface">
          Unable to load commit history
        </h1>
        <p className="font-body text-body-md text-on-surface-variant max-w-md">
          {error}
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

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-w-0 min-h-screen">
      {/* Centre: Interactive Commit Graph */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Top Bar with Caption, Legend Toggle & Filters Popover */}
        <header className="relative z-30 px-gutter-lg py-gutter-md border-b border-outline-variant bg-surface/80 backdrop-blur-md flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-2">
                <h1 className="font-headline text-headline-md text-on-surface">
                  History
                </h1>
                <HelpTooltip
                  term="branch"
                  explanation="A parallel line of development. Each color represents a separate branch."
                />
                <HelpTooltip
                  term="merge"
                  explanation="A commit that combines work from two or more branches back together."
                />
              </div>
              <p className="font-body text-body-sm text-on-surface-variant">
                Each dot is a commit. Lines connect a commit to the one before it.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div
                role="group"
                aria-label="Graph view mode"
                className="inline-flex rounded-md border border-outline-variant bg-surface-container p-0.5 font-mono text-mono-sm"
              >
                <button
                  type="button"
                  onClick={() => setViewMode("2d")}
                  className={`px-2.5 py-1 rounded-sm transition-colors ${
                    viewMode === "2d"
                      ? "bg-primary text-on-primary"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  2D
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("3d")}
                  className={`px-2.5 py-1 rounded-sm transition-colors ${
                    viewMode === "3d"
                      ? "bg-primary text-on-primary"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  3D
                </button>
              </div>
              <button
                type="button"
                onClick={() => setLegendOpen((prev) => !prev)}
                className="px-3 py-1.5 rounded-md bg-surface-container border border-outline-variant font-mono text-mono-sm text-on-surface-variant hover:text-on-surface hover:border-secondary transition-colors duration-state-change"
              >
                {legendOpen ? "Hide legend" : "Legend"}
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setFiltersOpen((prev) => !prev)}
                  aria-expanded={filtersOpen}
                  className="px-3.5 py-1.5 rounded-md bg-surface-container border border-outline-variant font-label text-label-sm text-on-surface hover:border-electric-violet inline-flex items-center gap-1.5 transition-colors duration-state-change"
                >
                  <span
                    className="material-symbols-outlined text-body-md"
                    aria-hidden="true"
                  >
                    tune
                  </span>
                  <span>Filters</span>
                  {(selectedBranch !== "all" ||
                    selectedAuthor !== "all" ||
                    searchText.trim() !== "") && (
                    <span className="px-1.5 py-0.2 rounded-full bg-electric-violet text-white font-mono text-[10px]">
                      Active
                    </span>
                  )}
                </button>

                {filtersOpen && (
                  <div className="absolute right-0 mt-2 w-80 p-4 rounded-xl bg-[#101220]/95 backdrop-blur-xl border border-electric-violet/60 shadow-[0_20px_50px_rgba(0,0,0,0.75)] z-50 flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <span className="font-label text-label-sm text-on-surface">
                        Filter History
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedBranch("all");
                          setSelectedAuthor("all");
                          setSearchText("");
                        }}
                        className="font-mono text-mono-sm text-secondary hover:underline"
                      >
                        Reset
                      </button>
                    </div>

                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-mono-sm text-on-surface-variant">
                        Search message, hash, or file
                      </span>
                      <input
                        type="search"
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                        placeholder="e.g. auth, fix, README..."
                        className="px-3 py-1.5 rounded-md bg-surface-container border border-outline-variant font-mono text-mono-sm text-on-surface focus:border-electric-violet focus:outline-none"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-mono-sm text-on-surface-variant">
                        Branch
                      </span>
                      <select
                        value={selectedBranch}
                        onChange={(e) => setSelectedBranch(e.target.value)}
                        className="px-3 py-1.5 rounded-md bg-surface-container border border-outline-variant text-on-surface font-mono text-mono-sm focus:border-electric-violet focus:outline-none"
                      >
                        <option value="all">All branches ({branches.length})</option>
                        {branches.map((b) => (
                          <option key={b.name} value={b.name}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-mono-sm text-on-surface-variant">
                        Author
                      </span>
                      <select
                        aria-label="Filter by author"
                        value={selectedAuthor}
                        onChange={(e) => setSelectedAuthor(e.target.value)}
                        className="px-3 py-1.5 rounded-md bg-surface-container border border-outline-variant text-on-surface font-mono text-mono-sm focus:border-electric-violet focus:outline-none"
                      >
                        <option value="all">All authors ({authors.length})</option>
                        {authors.map((author) => (
                          <option key={author} value={author}>
                            {author}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}
              </div>
            </div>
          </div>

          {legendOpen && (
            <div className="pt-2 border-t border-outline-variant/60 flex flex-wrap items-center gap-4 font-mono text-mono-sm text-on-surface-variant">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-electric-violet" />
                Default branch lane
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-secondary" />
                Feature branch / selected commit
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="px-1.5 py-0.5 rounded-full bg-surface-container-highest text-on-surface-variant text-[10px]">
                  Merge
                </span>
                Combines 2+ parent commits
              </span>
            </div>
          )}
        </header>

        {/* Graph Canvas */}
        <div className="flex-1 p-gutter-lg flex flex-col gap-2 overflow-y-auto">
          {filteredCommits.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-16 gap-3 rounded-lg border border-dashed border-outline-variant bg-surface-container-low/50">
              <span
                className="material-symbols-outlined text-headline-lg text-on-surface-variant"
                aria-hidden="true"
              >
                commit
              </span>
              <h2 className="font-title text-title-md text-on-surface">
                No commits match the active filters
              </h2>
              <p className="font-body text-body-sm text-on-surface-variant max-w-sm">
                Reset the branch, author, or search filter to view the
                repository commit lineage.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchText("");
                  setSelectedBranch("all");
                  setSelectedAuthor("all");
                }}
                className="mt-2 px-4 py-2 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-electric-violet transition-colors duration-state-change"
              >
                Reset filters
              </button>
            </div>
          ) : viewMode === "3d" ? (
            <div className="h-[560px] lg:h-[calc(100vh-140px)] min-h-[540px] rounded-xl border border-white/[0.1] bg-[#0B0C16]/75 backdrop-blur-md overflow-hidden">
              <CommitGraph3D
                commits={filteredCommits}
                branches={branches}
                selectedHash={activeCommit?.hash ?? ""}
                onSelectCommit={setSelectedHash}
                animationsEnabled={animationsEnabled}
              />
            </div>
          ) : (
            filteredCommits.map((commit) => {
              const isSelected = activeCommit?.hash === commit.hash;
              const laneInfo = branchColorMap.get(commit.branch) ?? {
                color: "#8B5CF6",
                laneIndex: 0,
              };
              const laneX = 16 + Math.min(laneInfo.laneIndex, 3) * 16;
              const isMerge = commit.parents.length > 1;

              return (
                <button
                  key={commit.hash}
                  type="button"
                  onClick={() => setSelectedHash(commit.hash)}
                  title={
                    isMerge
                      ? `Merge commit (${commit.parents.length} parents) on ${commit.branch} — ${commit.shortHash}`
                      : `Commit on ${commit.branch} — ${commit.shortHash}`
                  }
                  className={`tile-interactive group relative w-full text-left p-3.5 rounded-xl border backdrop-blur-md flex items-center gap-4 ${
                    isSelected
                      ? "bg-[#191736]/85 border-electric-violet shadow-[0_8px_24px_rgba(139,92,246,0.2)]"
                      : "bg-[#111320]/75 border-white/[0.1] hover:border-white/[0.2] hover:bg-[#16192B]/85"
                  }`}
                >
                  {/* Branch Lane SVG + Circle Meaning Tooltip */}
                  <div className="relative w-20 h-12 shrink-0 flex items-center">
                    <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute -top-7 left-0 z-20 whitespace-nowrap px-2 py-0.5 rounded-md bg-[#0E101C]/95 border border-secondary/45 font-mono text-[10px] text-secondary shadow-lg">
                      {isMerge
                        ? `Merge circle (${commit.parents.length} parents)`
                        : `Commit circle • ${commit.branch}`}
                    </span>
                    <svg
                      className="w-20 h-10"
                      viewBox="0 0 80 40"
                      fill="none"
                      aria-hidden="true"
                    >
                      <line
                        x1="16"
                        y1="0"
                        x2="16"
                        y2="40"
                        stroke="#8B5CF6"
                        strokeWidth="2"
                        opacity={laneInfo.laneIndex === 0 ? 1 : 0.35}
                      />
                      {laneInfo.laneIndex > 0 && (
                        <line
                          x1={laneX}
                          y1="0"
                          x2={laneX}
                          y2="40"
                          stroke={laneInfo.color}
                          strokeWidth="2"
                        />
                      )}
                      {isMerge &&
                        commit.parents.slice(1).map((parentHash, pIdx) => {
                          const parentX = Math.min(72, 42 + pIdx * 14);
                          return (
                            <path
                              key={parentHash}
                              d={`M${parentX} 40 C ${parentX} 22, ${laneX} 28, ${laneX} 20`}
                              stroke="#22D3EE"
                              strokeWidth="2"
                              opacity="0.9"
                            />
                          );
                        })}
                      <circle
                        cx={laneX}
                        cy="20"
                        r={isSelected ? 7 : 5.5}
                        fill="#0A0A0F"
                        stroke={laneInfo.color}
                        strokeWidth="2.5"
                      />
                      {isSelected && (
                        <circle cx={laneX} cy="20" r="2.5" fill="#22D3EE" />
                      )}
                    </svg>
                  </div>

                  {/* Commit Info */}
                  <div className="flex-1 min-w-0 flex flex-col gap-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded-sm bg-primary-container border border-electric-violet/40 font-mono text-mono-sm text-on-primary-container">
                        {commit.shortHash}
                      </span>
                      {commit.tag && (
                        <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-mono text-mono-sm">
                          {commit.tag}
                        </span>
                      )}
                      {isMerge && (
                        <span className="px-2 py-0.5 rounded-full bg-surface-container-highest text-on-surface-variant font-mono text-mono-sm">
                          Merge
                        </span>
                      )}
                      <span className="font-title text-title-md text-on-surface truncate">
                        {commit.message}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 font-body text-body-sm text-on-surface-variant flex-wrap">
                      <span className="text-on-surface">{commit.author}</span>
                      <span>•</span>
                      <span className="font-mono text-mono-sm text-secondary">
                        {commit.branch}
                      </span>
                      <span>•</span>
                      <span className="font-mono text-mono-sm tabular-nums">
                        {commit.date}
                      </span>
                    </div>
                  </div>

                  {/* Diff Summary */}
                  <div className="hidden sm:flex items-center gap-2 font-mono text-mono-sm tabular-nums shrink-0">
                    <span className="text-success">+{commit.insertions}</span>
                    <span className="text-error">-{commit.deletions}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </main>

      {/* Right: Commit Detail Panel */}
      <aside className="w-full lg:w-96 shrink-0 border-t lg:border-t-0 lg:border-l border-outline-variant bg-surface-container-low/90 backdrop-blur-md p-6 flex flex-col gap-5 overflow-y-auto">
        {activeCommit ? (
          <>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-sm bg-primary-container border border-electric-violet/50 font-mono text-mono-md text-on-primary-container">
                  {activeCommit.shortHash}
                </span>
                <span className="font-mono text-mono-sm text-secondary">
                  {activeCommit.branch}
                </span>
              </div>
              <button
                type="button"
                aria-label="Copy commit hash"
                onClick={() => handleCopyHash(activeCommit.hash)}
                className="px-2.5 h-8 rounded-md bg-surface-container border border-outline-variant flex items-center justify-center gap-1.5 text-on-surface-variant hover:text-on-surface transition-colors duration-state-change"
              >
                <span
                  className="material-symbols-outlined text-body-md"
                  aria-hidden="true"
                >
                  {copied ? "check" : "content_copy"}
                </span>
                {copied && (
                  <span className="font-mono text-mono-sm text-success">
                    Copied
                  </span>
                )}
              </button>
            </div>

            <div className="flex flex-col gap-2">
              <h2 className="font-headline text-headline-md text-on-surface">
                {activeCommit.message}
              </h2>
              <div className="flex items-center gap-3 font-body text-body-sm text-on-surface-variant flex-wrap">
                <span className="text-on-surface">{activeCommit.author}</span>
                <span>•</span>
                <span className="font-mono text-mono-sm tabular-nums">
                  {activeCommit.date}
                </span>
              </div>
              {activeCommit.parents.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap pt-1">
                  <span className="font-mono text-mono-sm text-on-surface-variant">
                    {activeCommit.parents.length > 1 ? "Parents:" : "Parent:"}
                  </span>
                  {activeCommit.parents.map((pHash) => {
                    const hasParentInList = commits.some((c) => c.hash === pHash);
                    return hasParentInList ? (
                      <button
                        key={pHash}
                        type="button"
                        onClick={() => setSelectedHash(pHash)}
                        className="px-1.5 py-0.5 rounded-sm bg-surface-container border border-outline-variant hover:border-secondary font-mono text-mono-sm text-secondary transition-colors"
                      >
                        {pHash.slice(0, 7)}
                      </button>
                    ) : (
                      <span
                        key={pHash}
                        className="px-1.5 py-0.5 rounded-sm bg-surface-container border border-outline-variant font-mono text-mono-sm text-on-surface-variant"
                      >
                        {pHash.slice(0, 7)}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Commit Message Body */}
            <section className="p-4 rounded-lg bg-surface-container border border-electric-violet/40 flex flex-col gap-2">
              <header className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="material-symbols-outlined text-secondary text-title-md"
                    aria-hidden="true"
                  >
                    description
                  </span>
                  <h3 className="font-label text-label-lg text-on-surface">
                    Commit Notes
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={handleExplainCommit}
                  disabled={explainLoading}
                  className="px-2.5 py-1 rounded-md bg-primary text-on-primary font-label text-label-sm hover:bg-electric-violet disabled:opacity-50 transition-colors duration-state-change"
                >
                  {explainLoading ? "Explaining..." : "Explain"}
                </button>
              </header>
              <p className="font-body text-body-sm text-on-surface-variant text-pretty">
                {activeCommit.body ??
                  "No extended commit message body was provided for this commit."}
              </p>
              {explainError && (
                <p className="font-mono text-mono-sm text-error">
                  {explainError}
                </p>
              )}
              {explanation && (
                <div className="mt-2 pt-2 border-t border-outline-variant flex flex-col gap-1.5">
                  <div className="flex items-center justify-between font-mono text-mono-sm text-secondary">
                    <span>
                      {explanation.source === "ai" ? "AI Explanation" : "Rule-based Summary"}
                    </span>
                    <span>{explanation.model}</span>
                  </div>
                  <p className="font-body text-body-sm text-on-surface whitespace-pre-wrap">
                    {explanation.summary}
                  </p>
                </div>
              )}
            </section>

            {/* Changed Files */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="font-label text-label-sm text-on-surface-variant">
                  Changed files ({detail?.files.length ?? activeCommit.filesChanged})
                </h3>
                <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                  +{detail?.commit.insertions ?? activeCommit.insertions} / -
                  {detail?.commit.deletions ?? activeCommit.deletions}
                </span>
              </div>
              {detailLoading ? (
                <p className="font-mono text-mono-sm text-on-surface-variant">
                  Loading file diff stats...
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {(detail?.files ??
                    (activeCommit.files ?? []).map((p) => ({
                      path: p,
                      status: "modified" as const,
                      additions: 0,
                      deletions: 0,
                    }))).map((file) => (
                    <div
                      key={file.path}
                      className="px-3 py-2 rounded-md bg-surface-container border border-outline-variant flex items-center justify-between gap-2"
                    >
                      <span className="font-mono text-mono-sm text-on-surface truncate">
                        {file.path}
                      </span>
                      <span className="font-mono text-mono-sm text-on-surface-variant shrink-0">
                        {file.status}
                        {file.additions > 0 || file.deletions > 0
                          ? ` (+${file.additions}/-${file.deletions})`
                          : ""}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-center font-body text-body-sm text-on-surface-variant">
            Select a commit to inspect its details.
          </div>
        )}
      </aside>
    </div>
  );
}
