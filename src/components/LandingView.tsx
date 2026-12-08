"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CommandPalette } from "@/components/CommandPalette";
import { CommitCatWidget } from "@/components/CommitCatWidget";
import { GlassPanel } from "@/components/GlassPanel";
import { IntroSplash } from "@/components/IntroSplash";
import type { SampleRepo } from "@/lib/types";

interface LandingViewProps {
  /** Sample repositories rendered as quick-start cards in deterministic order. */
  sampleRepos: SampleRepo[];
}

const GITHUB_URL_OR_SHORTHAND =
  /^(?:https?:\/\/github\.com\/)?[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?\/?$/;

const CAPABILITY_TILES = [
  {
    id: "commit-graph",
    icon: "account_tree",
    title: "Commit & Branch Graph",
    description:
      "Trace every commit, branch lane, and merge parent directly from real Git history.",
    accent: "text-electric-violet",
  },
  {
    id: "dependency-map",
    icon: "hub",
    title: "Module Dependency Map",
    description:
      "Inspect real source-code imports across entry, core, and infrastructure layers.",
    accent: "text-secondary",
  },
  {
    id: "grounded-qa",
    icon: "chat_spark",
    title: "Grounded Repo Q&A",
    description:
      "Ask questions backed by clickable commit-hash and source-file citations.",
    accent: "text-electric-violet",
  },
] as const;

/**
 * Portfolio-inspired landing screen allowing users to enter any public GitHub repository URL or shorthand.
 */
export function LandingView({ sampleRepos }: LandingViewProps) {
  const router = useRouter();
  const [repoInput, setRepoInput] = useState(sampleRepos[0]?.url ?? "");
  const [hasError, setHasError] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = repoInput.trim();
    if (!GITHUB_URL_OR_SHORTHAND.test(trimmed)) {
      setHasError(true);
      return;
    }
    setHasError(false);
    router.push(`/analyze?repo=${encodeURIComponent(trimmed)}`);
  };

  return (
    <div className="relative min-h-screen flex flex-col overflow-hidden bg-transparent">
      <IntroSplash />
      {/* Top Navigation */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-gutter-lg lg:px-page-margin py-gutter-lg flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-violet rounded-md"
        >
          <span className="w-9 h-9 rounded-lg bg-white/[0.06] backdrop-blur-md border border-white/[0.1] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)] flex items-center justify-center text-electric-violet">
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
            onClick={() => setPaletteOpen(true)}
            className="tile-interactive inline-flex items-center gap-3 px-3.5 py-2 rounded-lg bg-white/[0.04] backdrop-blur-md border border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] text-on-surface-variant hover:text-on-surface hover:bg-white/[0.07] hover:border-white/[0.16]"
          >
            <span
              className="material-symbols-outlined text-body-md"
              aria-hidden="true"
            >
              search
            </span>
            <span className="font-body text-body-sm">
              Jump to repo or command
            </span>
            <kbd className="px-1.5 py-0.5 rounded-sm bg-white/[0.06] border border-white/[0.08] font-mono text-mono-sm text-on-surface-variant">
              ⌘K
            </kbd>
          </button>
          <Link
            href="/explorer"
            className="tile-interactive hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/[0.04] backdrop-blur-md border border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] text-on-surface font-label text-label-lg hover:bg-white/[0.07] hover:border-white/[0.16]"
          >
            <span>Open Explorer</span>
          </Link>
        </div>
      </header>

      {/* Hero Content */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-gutter-lg py-section max-w-5xl mx-auto w-full text-center gap-gutter-xl">
        <div className="flex flex-col items-center gap-gutter-md animate-view-enter">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.045] backdrop-blur-md border border-white/[0.09] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)]">
            <span className="w-2 h-2 rounded-full bg-secondary" />
            <span className="font-mono text-mono-sm text-secondary">
              Interactive Commit &amp; Module Intelligence
            </span>
          </div>

          <h1 className="font-display text-display-lg-mobile md:text-display-lg text-on-surface text-balance max-w-3xl">
            Decode any GitHub repository in minutes, not weeks.
          </h1>

          <p className="font-body text-body-md text-on-surface-variant text-pretty max-w-xl">
            Paste a public GitHub URL to map real commit lineages, inspect
            module dependencies, and ask questions backed by clickable commit
            and file citations.
          </p>
        </div>

        {/* Glowing Border URL Input */}
        <form
          onSubmit={handleSubmit}
          className="w-full max-w-2xl flex flex-col gap-3 animate-view-stagger-1"
          noValidate
        >
          <div className="relative p-px rounded-xl">
            <div
              className="pointer-events-none absolute inset-0 rounded-xl bg-gradient-to-r from-electric-violet/70 via-secondary/70 to-electric-violet/70 opacity-75"
              aria-hidden="true"
            />
            <div className="relative flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-2 rounded-xl bg-[#0D0E16]/85 backdrop-blur-xl shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]">
              <div className="relative flex-1 flex items-center">
                <span
                  className="material-symbols-outlined absolute left-3.5 text-on-surface-variant text-title-md pointer-events-none"
                  aria-hidden="true"
                >
                  link
                </span>
                <input
                  type="url"
                  value={repoInput}
                  onChange={(e) => {
                    setRepoInput(e.target.value);
                    if (hasError) setHasError(false);
                  }}
                  placeholder="https://github.com/owner/repository"
                  aria-label="GitHub repository URL"
                  className="w-full pl-11 pr-3 py-3 rounded-lg bg-transparent border-0 text-on-surface font-mono text-mono-md placeholder:text-on-surface-variant focus:ring-0 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-gradient-to-r from-electric-violet to-secondary text-on-primary font-label text-label-lg hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-violet transition-opacity duration-state-change ease-state-change shrink-0"
              >
                <span
                  className="material-symbols-outlined text-title-md"
                  aria-hidden="true"
                >
                  bolt
                </span>
                <span>Explore Repository</span>
              </button>
            </div>
          </div>

          {/* Inline Error & Helper Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            {hasError ? (
              <p
                className="inline-flex items-center gap-1.5 font-body text-body-sm text-error"
                role="alert"
              >
                <span
                  className="material-symbols-outlined text-body-md"
                  aria-hidden="true"
                >
                  error
                </span>
                <span>
                  Enter a valid GitHub URL like https://github.com/owner/repo
                </span>
              </p>
            ) : (
              <p className="font-body text-body-sm text-on-surface-variant">
                Supports public GitHub repositories and{" "}
                <span className="font-mono text-mono-sm text-on-surface">
                  owner/repo
                </span>{" "}
                shorthand.
              </p>
            )}
            <button
              type="button"
              onClick={() => setHasError((prev) => !prev)}
              className="font-mono text-mono-sm text-on-surface-variant hover:text-secondary transition-colors duration-state-change"
            >
              {hasError ? "Clear error" : "Preview error state"}
            </button>
          </div>
        </form>

        {/* Deterministic Portfolio-Inspired Capability Tiles */}
        <section
          aria-label="Core capabilities"
          className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-3 gap-gutter-md text-left animate-view-stagger-2"
        >
          {CAPABILITY_TILES.map((tile) => (
            <GlassPanel
              key={tile.id}
              interactive
              className="p-5 flex flex-col gap-2.5"
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`material-symbols-outlined text-title-md ${tile.accent}`}
                  aria-hidden="true"
                >
                  {tile.icon}
                </span>
                <h2 className="font-title text-title-sm text-on-surface">
                  {tile.title}
                </h2>
              </div>
              <p className="font-body text-body-sm text-on-surface-variant leading-relaxed">
                {tile.description}
              </p>
            </GlassPanel>
          ))}
        </section>

        {/* Sample Repositories (Strict Deterministic Order) */}
        <section className="w-full max-w-4xl flex flex-col gap-3 text-left animate-view-stagger-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-label text-label-sm text-on-surface-variant">
              Popular repositories to inspect
            </h2>
            <span className="font-mono text-mono-sm text-on-surface-variant">
              Instant local cache
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-stretch">
            {sampleRepos.map((sample) => (
              <Link
                key={sample.fullName}
                href={`/analyze?repo=${encodeURIComponent(sample.url)}`}
                className="block h-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-violet"
              >
                <GlassPanel
                  interactive
                  className="h-full p-5 flex flex-col justify-between gap-3"
                >
                  <header className="flex items-center justify-between gap-2">
                    <h3 className="font-mono text-mono-md text-on-surface truncate">
                      {sample.fullName}
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.08] font-mono text-mono-sm text-secondary shrink-0">
                      {sample.language}
                    </span>
                  </header>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    {sample.description}
                  </p>
                </GlassPanel>
              </Link>
            ))}
          </div>
        </section>
      </main>

      <CommandPalette
        isOpen={paletteOpen}
        onClose={() => setPaletteOpen(false)}
      />

      <CommitCatWidget />
    </div>
  );
}
