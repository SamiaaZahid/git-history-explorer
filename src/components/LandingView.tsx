"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CommandPalette } from "@/components/CommandPalette";
import { CommitCatWidget } from "@/components/CommitCatWidget";
import type { SampleRepo } from "@/lib/types";

interface LandingViewProps {
  /** Sample repositories rendered as quick-start cards. */
  sampleRepos: SampleRepo[];
}

const GITHUB_URL_OR_SHORTHAND =
  /^(?:https?:\/\/github\.com\/)?[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?\/?$/;

/**
 * Landing screen allowing users to enter any public GitHub repository URL or shorthand.
 */
export function LandingView({ sampleRepos }: LandingViewProps) {
  const router = useRouter();
  const [repoInput, setRepoInput] = useState(
    sampleRepos[0]?.url ?? ""
  );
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
    <div className="relative min-h-screen flex flex-col overflow-hidden bg-background">
      {/* Faint Static Commit Graph + Subtle 3D Ambient Accent */}
      <div
        className="pointer-events-none absolute top-20 right-16 w-80 h-80 rounded-full border border-secondary/20 animate-ambient-3d"
        aria-hidden="true"
        style={{
          background:
            "radial-gradient(circle at 35% 35%, rgba(139,92,246,0.18), transparent 70%)",
        }}
      />
      <svg
        className="pointer-events-none absolute inset-0 w-full h-full opacity-30"
        viewBox="0 0 1440 900"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient
            id="lane-violet"
            x1="0"
            y1="0"
            x2="1440"
            y2="900"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.1" />
            <stop offset="50%" stopColor="#8B5CF6" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.08" />
          </linearGradient>
          <linearGradient
            id="lane-cyan"
            x1="0"
            y1="900"
            x2="1440"
            y2="0"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.08" />
            <stop offset="50%" stopColor="#22D3EE" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.1" />
          </linearGradient>
        </defs>
        <path
          d="M-40 220 C 260 220, 320 340, 560 340 L 960 340 C 1140 340, 1220 240, 1480 240"
          stroke="url(#lane-violet)"
          strokeWidth="2"
          strokeDasharray="8 12"
        />
        <path
          d="M220 265 C 320 265, 360 480, 520 480 L 820 480 C 940 480, 1000 340, 1100 340"
          stroke="url(#lane-cyan)"
          strokeWidth="1.5"
          strokeDasharray="8 12"
        />
        <path
          d="M480 340 C 560 340, 620 630, 780 630 L 1140 630 C 1260 630, 1320 460, 1480 460"
          stroke="url(#lane-violet)"
          strokeWidth="1.5"
          strokeDasharray="8 12"
        />
        <circle cx="220" cy="265" r="6" fill="#8B5CF6" opacity="0.55" />
        <circle cx="560" cy="340" r="7" fill="#8B5CF6" opacity="0.6" />
        <circle cx="520" cy="480" r="5" fill="#22D3EE" opacity="0.5" />
        <circle cx="820" cy="480" r="5" fill="#22D3EE" opacity="0.5" />
        <circle cx="1100" cy="340" r="8" fill="#8B5CF6" opacity="0.65" />
        <circle cx="780" cy="630" r="6" fill="#8B5CF6" opacity="0.55" />
        <circle cx="1140" cy="630" r="6" fill="#22D3EE" opacity="0.5" />
      </svg>

      {/* Top Navigation */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-gutter-lg lg:px-page-margin py-gutter-lg flex items-center justify-between">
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
            onClick={() => setPaletteOpen(true)}
            className="inline-flex items-center gap-3 px-3.5 py-2 rounded-md bg-surface-container-low/80 backdrop-blur-md border border-outline-variant text-on-surface-variant hover:text-on-surface hover:border-electric-violet transition-colors duration-state-change"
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
            <kbd className="px-1.5 py-0.5 rounded-sm bg-surface-container-high border border-outline-variant font-mono text-mono-sm text-on-surface-variant">
              ⌘K
            </kbd>
          </button>
          <Link
            href="/explorer"
            className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-md bg-surface-container/80 backdrop-blur-md border border-outline-variant text-on-surface font-label text-label-lg hover:border-electric-violet transition-colors duration-state-change"
          >
            <span>Open Demo</span>
          </Link>
        </div>
      </header>

      {/* Hero Content */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-gutter-lg py-section max-w-4xl mx-auto w-full text-center gap-gutter-xl">
        <div className="flex flex-col items-center gap-gutter-md">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-container-low/90 backdrop-blur-md border border-outline-variant">
            <span className="w-2 h-2 rounded-full bg-secondary" />
            <span className="font-mono text-mono-sm text-secondary">
              v2.4 • Interactive Commit &amp; Module Intelligence
            </span>
          </div>

          <h1 className="font-display text-display-lg-mobile md:text-display-lg text-on-surface text-balance max-w-3xl">
            Decode any GitHub repository in minutes, not weeks.
          </h1>

          <p className="font-body text-body-md text-on-surface-variant text-pretty max-w-xl">
            Paste a repository URL to map commit lineages, inspect module
            dependencies, and ask questions backed by clickable commit-hash
            citations.
          </p>
        </div>

        {/* Glowing Border URL Input */}
        <form
          onSubmit={handleSubmit}
          className="w-full max-w-2xl flex flex-col gap-3"
          noValidate
        >
          <div className="relative p-px rounded-lg">
            <div
              className="pointer-events-none absolute inset-0 rounded-lg bg-gradient-to-r from-electric-violet via-secondary to-electric-violet opacity-75"
              aria-hidden="true"
            />
            <div className="relative flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-2 rounded-lg bg-surface-container-low/95 backdrop-blur-md">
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
                  className="w-full pl-11 pr-3 py-3 rounded-md bg-transparent border-0 text-on-surface font-mono text-mono-md placeholder:text-on-surface-variant focus:ring-0 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-electric-violet focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-violet transition-colors duration-state-change ease-state-change shrink-0"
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

        {/* Sample Repositories */}
        <section className="w-full max-w-3xl flex flex-col gap-3 text-left">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-label text-label-sm text-on-surface-variant">
              Popular repositories to inspect
            </h2>
            <span className="font-mono text-mono-sm text-on-surface-variant">
              Instant cached index
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-stretch">
            {sampleRepos.map((sample) => (
              <Link
                key={sample.fullName}
                href={`/analyze?repo=${encodeURIComponent(sample.url)}`}
                className="h-full p-5 rounded-lg bg-surface-container-low/80 backdrop-blur-md border border-outline-variant hover:border-electric-violet focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-violet transition-colors duration-state-change flex flex-col justify-between gap-3"
              >
                <header className="flex items-center justify-between gap-2">
                  <h3 className="font-mono text-mono-md text-on-surface truncate">
                    {sample.fullName}
                  </h3>
                  <span className="font-mono text-mono-sm text-secondary shrink-0">
                    {sample.language}
                  </span>
                </header>
                <p className="font-body text-body-sm text-on-surface-variant">
                  {sample.description}
                </p>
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
