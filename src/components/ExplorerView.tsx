"use client";

import { useMemo, useState } from "react";
import type { Branch, Commit } from "@/lib/types";

interface ExplorerViewProps {
  /** Commits to render in the interactive commit graph. */
  commits: Commit[];
  /** Branches used for lane colors and filter pills. */
  branches: Branch[];
}

const BRANCH_HEX: Record<Branch["color"], string> = {
  violet: "#8B5CF6",
  cyan: "#22D3EE",
  amber: "#FBBF24",
  emerald: "#34D399",
};

/**
 * Interactive Commit Graph & Commit Detail Inspector (/explorer).
 */
export function ExplorerView({ commits, branches }: ExplorerViewProps) {
  const [selectedBranch, setSelectedBranch] = useState<string>("all");
  const [selectedAuthor, setSelectedAuthor] = useState<string>("all");
  const [previewEmpty, setPreviewEmpty] = useState(false);
  const [selectedHash, setSelectedHash] = useState<string>(
    commits[0]?.shortHash ?? ""
  );
  const [copied, setCopied] = useState(false);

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
    if (previewEmpty) return [];
    return commits.filter((c) => {
      const branchOk = selectedBranch === "all" || c.branch === selectedBranch;
      const authorOk = selectedAuthor === "all" || c.author === selectedAuthor;
      return branchOk && authorOk;
    });
  }, [commits, previewEmpty, selectedBranch, selectedAuthor]);

  const activeCommit = useMemo(
    () =>
      filteredCommits.find((c) => c.shortHash === selectedHash) ??
      filteredCommits[0] ??
      null,
    [filteredCommits, selectedHash]
  );

  const handleCopyHash = async (hash: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
  };

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-w-0 min-h-screen">
      {/* Centre: Interactive Commit Graph */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Top Filter Bar */}
        <header className="px-gutter-lg py-gutter-md border-b border-outline-variant bg-surface/80 backdrop-blur-md flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-headline text-headline-md text-on-surface mr-2">
              Commit Graph
            </h1>
            <button
              type="button"
              onClick={() => setSelectedBranch("all")}
              className={`px-3 py-1 rounded-full border font-mono text-mono-sm transition-colors duration-state-change ${
                selectedBranch === "all"
                  ? "bg-primary-container border-electric-violet/60 text-on-primary-container"
                  : "bg-surface-container border-outline-variant text-on-surface-variant hover:text-on-surface"
              }`}
            >
              All branches
            </button>
            {branches.map((branch) => {
              const isSelected = selectedBranch === branch.name;
              return (
                <button
                  key={branch.name}
                  type="button"
                  onClick={() => setSelectedBranch(branch.name)}
                  className={`px-3 py-1 rounded-full border font-mono text-mono-sm transition-colors duration-state-change ${
                    isSelected
                      ? "bg-primary-container border-electric-violet/60 text-on-primary-container"
                      : "bg-surface-container border-outline-variant text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {branch.name}
                </button>
              );
            })}
            <select
              aria-label="Filter by author"
              value={selectedAuthor}
              onChange={(e) => setSelectedAuthor(e.target.value)}
              className="px-3 py-1 rounded-full bg-surface-container border border-outline-variant text-on-surface-variant font-mono text-mono-sm focus:border-electric-violet focus:ring-0"
            >
              <option value="all">Author: All</option>
              {authors.map((author) => (
                <option key={author} value={author}>
                  {author}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setPreviewEmpty((prev) => !prev)}
            className="px-3 py-1.5 rounded-md bg-surface-container border border-outline-variant font-mono text-mono-sm text-on-surface-variant hover:text-on-surface hover:border-electric-violet transition-colors duration-state-change"
          >
            {previewEmpty ? "Show commits" : "Preview empty state"}
          </button>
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
                Reset the branch or author filter to view the repository commit
                lineage.
              </p>
              <button
                type="button"
                onClick={() => {
                  setPreviewEmpty(false);
                  setSelectedBranch("all");
                  setSelectedAuthor("all");
                }}
                className="mt-2 px-4 py-2 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-electric-violet transition-colors duration-state-change"
              >
                Reset filters
              </button>
            </div>
          ) : (
            filteredCommits.map((commit) => {
              const isSelected = activeCommit?.shortHash === commit.shortHash;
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
                  onClick={() => setSelectedHash(commit.shortHash)}
                  className={`relative w-full text-left p-3.5 rounded-lg border flex items-center gap-4 transition-colors duration-state-change ${
                    isSelected
                      ? "bg-surface-container-high border-electric-violet"
                      : "bg-surface-container-low/75 border-outline-variant hover:border-electric-violet/60 hover:bg-surface-container"
                  }`}
                >
                  {/* Branch Lane SVG */}
                  <div className="relative w-20 h-12 shrink-0 flex items-center">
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
                      {isMerge && (
                        <path
                          d={`M48 40 C 48 22, ${laneX} 28, ${laneX} 20`}
                          stroke="#22D3EE"
                          strokeWidth="2"
                        />
                      )}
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
      <aside className="w-full lg:w-96 shrink-0 border-t lg:border-t-0 lg:border-l border-outline-variant bg-surface-container-low/90 backdrop-blur-md p-6 flex flex-col gap-5">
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
              <div className="flex items-center gap-3 font-body text-body-sm text-on-surface-variant">
                <span className="text-on-surface">{activeCommit.author}</span>
                <span>•</span>
                <span className="font-mono text-mono-sm tabular-nums">
                  {activeCommit.date}
                </span>
              </div>
            </div>

            {/* Commit Message Body (only shown when commit message provides one) */}
            <section className="p-4 rounded-lg bg-surface-container border border-electric-violet/40 flex flex-col gap-2">
              <header className="flex items-center gap-2">
                <span
                  className="material-symbols-outlined text-secondary text-title-md"
                  aria-hidden="true"
                >
                  description
                </span>
                <h3 className="font-label text-label-lg text-on-surface">
                  Commit Notes
                </h3>
              </header>
              <p className="font-body text-body-sm text-on-surface-variant text-pretty">
                {activeCommit.body ??
                  "No extended commit message body was provided for this commit."}
              </p>
            </section>

            {/* Changed Files */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="font-label text-label-sm text-on-surface-variant">
                  Changed files ({activeCommit.filesChanged})
                </h3>
                <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                  +{activeCommit.insertions} / -{activeCommit.deletions}
                </span>
              </div>
              <div className="flex flex-col gap-2">
                {(activeCommit.files ?? []).map((filePath) => (
                  <div
                    key={filePath}
                    className="px-3 py-2 rounded-md bg-surface-container border border-outline-variant flex items-center justify-between gap-2"
                  >
                    <span className="font-mono text-mono-sm text-on-surface truncate">
                      {filePath}
                    </span>
                    <span className="font-mono text-mono-sm text-on-surface-variant shrink-0">
                      modified
                    </span>
                  </div>
                ))}
              </div>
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
