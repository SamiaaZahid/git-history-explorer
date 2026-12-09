"use client";

import type { ReactNode } from "react";
import { Suspense, useEffect, useState } from "react";
import { CommandPalette } from "@/components/CommandPalette";
import { CommitCatWidget } from "@/components/CommitCatWidget";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { GuidedTour } from "@/components/GuidedTour";
import { Sidebar } from "@/components/Sidebar";
import type { Module, RepoSummary } from "@/lib/types";
import { useActiveRepoId } from "@/lib/useActiveRepoId";

const TOUR_STORAGE_KEY = "git-explorer:tourDismissed";

const EMPTY_REPO_SUMMARY: RepoSummary = {
  owner: "none",
  name: "No repository",
  fullName: "No repository loaded",
  url: "",
  description: "Analyze a public GitHub repository to explore its history.",
  defaultBranch: "main",
  totalCommits: 0,
  totalBranches: 0,
  totalContributors: 0,
  totalFiles: 0,
  primaryLanguage: "Unknown",
  analyzedAt: "",
};

function WorkspaceShell({ children }: { children: ReactNode }) {
  const { repoId } = useActiveRepoId();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [repo, setRepo] = useState<RepoSummary>(EMPTY_REPO_SUMMARY);
  const [modules, setModules] = useState<Module[]>([]);

  useEffect(() => {
    try {
      if (!localStorage.getItem(TOUR_STORAGE_KEY)) {
        setTourOpen(true);
      }
    } catch {
      // Ignore storage errors.
    }
  }, []);

  const handleCloseTour = () => {
    setTourOpen(false);
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, "1");
    } catch {
      // Ignore storage errors.
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (!repoId) {
      setRepo(EMPTY_REPO_SUMMARY);
      setModules([]);
      return;
    }

    let cancelled = false;
    fetch(`/api/repo/${encodeURIComponent(repoId)}/modules`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { summary?: RepoSummary; modules?: Module[] } | null) => {
        if (cancelled || !data) return;
        if (data.summary) setRepo(data.summary);
        if (Array.isArray(data.modules)) setModules(data.modules);
      })
      .catch(() => {
        // Individual views handle and surface specific API errors.
      });

    return () => {
      cancelled = true;
    };
  }, [repoId]);

  return (
    <div className="relative min-h-screen flex flex-col lg:flex-row bg-transparent text-on-surface overflow-x-hidden">
      {/* Subtle static ambient backdrop */}
      <div
        className="pointer-events-none fixed inset-0 overflow-hidden"
        aria-hidden="true"
      >
        <div
          className="absolute -top-40 -left-40 w-[560px] h-[560px] rounded-full opacity-25"
          style={{
            background:
              "radial-gradient(circle, rgba(139,92,246,0.35) 0%, rgba(139,92,246,0) 70%)",
            filter: "blur(90px)",
          }}
        />
        <div
          className="absolute -bottom-40 -right-40 w-[560px] h-[560px] rounded-full opacity-20"
          style={{
            background:
              "radial-gradient(circle, rgba(34,211,238,0.3) 0%, rgba(34,211,238,0) 70%)",
            filter: "blur(90px)",
          }}
        />
        <div
          className="absolute top-16 right-12 w-72 h-72 rounded-full border border-electric-violet/20 animate-ambient-3d"
          style={{
            background:
              "radial-gradient(circle at 30% 30%, rgba(34,211,238,0.12), transparent 68%)",
          }}
        />
        <div
          className="absolute inset-0 opacity-50"
          style={{
            backgroundImage:
              "radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)",
            backgroundSize: "24px 24px",
            maskImage:
              "radial-gradient(ellipse at center, black 35%, transparent 85%)",
            WebkitMaskImage:
              "radial-gradient(ellipse at center, black 35%, transparent 85%)",
          }}
        />
      </div>

      <Sidebar
        repo={repo}
        repoId={repoId}
        onOpenCommandPalette={() => setPaletteOpen(true)}
        onOpenTour={() => setTourOpen(true)}
      />

      <div className="relative z-10 flex-1 flex flex-col min-w-0 min-h-screen">
        <ErrorBoundary fallbackTitle="Workspace view failed to render">
          {children}
        </ErrorBoundary>
      </div>

      <CommandPalette
        isOpen={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        repo={repo}
        repoId={repoId}
        modules={modules}
      />

      <GuidedTour open={tourOpen} onClose={handleCloseTour} />

      <CommitCatWidget
        repoId={repoId}
        repoName={repoId ? repo.fullName : undefined}
      />
    </div>
  );
}

/**
 * Shared workspace shell for /explorer, /modules, /ask, and /insights.
 * Hosts the persistent Sidebar and global Cmd+K CommandPalette.
 */
export default function WorkspaceLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-background text-on-surface flex items-center justify-center font-mono text-mono-sm">
          Loading workspace...
        </div>
      }
    >
      <WorkspaceShell>{children}</WorkspaceShell>
    </Suspense>
  );
}
