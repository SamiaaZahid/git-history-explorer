"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { RepoSummary } from "@/lib/types";
import { RepoBadge } from "./RepoBadge";

interface SidebarProps {
  /** Active repository metadata displayed in the sidebar header. */
  repo: RepoSummary;
  /** Optional active repository cache ID to preserve across workspace routes. */
  repoId?: string | null;
  /** Callback to open the global Cmd+K command palette. */
  onOpenCommandPalette: () => void;
  /** Callback to re-open the 3-step beginner guided tour. */
  onOpenTour?: () => void;
}

const NAV_ITEMS = [
  {
    href: "/overview",
    label: "Overview",
    subtitle: "Start Here — Repo Summary",
    icon: "explore",
  },
  {
    href: "/explorer",
    label: "Commit Graph",
    subtitle: "History & Branches Graph",
    icon: "commit",
  },
  {
    href: "/modules",
    label: "Dependency Map",
    subtitle: "Folder & Import Map",
    icon: "hub",
  },
  {
    href: "/insights",
    label: "Insights",
    subtitle: "Activity & Hot Files",
    icon: "insights",
  },
] as const;

/**
 * Shared left navigation sidebar for workspace routes (/overview, /explorer, /modules, /insights).
 */
export function Sidebar({
  repo,
  repoId,
  onOpenCommandPalette,
  onOpenTour,
}: SidebarProps) {
  const pathname = usePathname();
  const querySuffix = repoId ? `?id=${encodeURIComponent(repoId)}` : "";

  return (
    <aside className="relative z-10 w-full lg:w-60 shrink-0 border-b lg:border-b-0 lg:border-r border-outline-variant bg-surface-container-low/80 backdrop-blur-md p-4 flex flex-col justify-between gap-6 lg:min-h-screen">
      <div className="flex flex-col gap-5">
        {/* Brand */}
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 px-2 py-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-violet"
        >
          <span className="w-8 h-8 rounded-md bg-primary-container border border-electric-violet/50 flex items-center justify-center text-on-primary-container">
            <span
              className="material-symbols-outlined text-title-md"
              aria-hidden="true"
            >
              account_tree
            </span>
          </span>
          <span className="font-title text-title-md text-on-surface">
            Git Explorer
          </span>
        </Link>

        {/* Active Repo Pill */}
        <Link
          href={`/overview${querySuffix}`}
          className="block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-violet"
          title="Open Start here overview"
        >
          <RepoBadge repo={repo} />
        </Link>

        {/* Cmd+K Trigger */}
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="w-full flex items-center justify-between px-3 py-2 rounded-md bg-surface-container border border-outline-variant text-on-surface-variant hover:text-on-surface hover:border-electric-violet transition-colors duration-state-change"
        >
          <span className="flex items-center gap-2">
            <span
              className="material-symbols-outlined text-body-md"
              aria-hidden="true"
            >
              search
            </span>
            <span className="font-body text-body-sm">Quick search</span>
          </span>
          <kbd className="px-1.5 py-0.5 rounded-sm bg-surface-container-high border border-outline-variant font-mono text-mono-sm text-on-surface-variant">
            ⌘K
          </kbd>
        </button>

        {/* Primary Navigation Tabs (3 plain-name tabs) */}
        <nav
          aria-label="Workspace views"
          className="flex flex-row lg:flex-col gap-1.5 overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={`${item.href}${querySuffix}`}
                aria-current={isActive ? "page" : undefined}
                className={
                  isActive
                    ? "flex items-center gap-2.5 px-3 py-2.5 rounded-md bg-primary-container border border-electric-violet/60 text-on-primary-container font-label text-label-lg shrink-0"
                    : "flex items-center gap-2.5 px-3 py-2.5 rounded-md border border-transparent text-on-surface-variant hover:text-on-surface hover:bg-surface-container font-label text-label-lg transition-colors duration-state-change shrink-0"
                }
              >
                <span
                  className="material-symbols-outlined text-title-md shrink-0"
                  aria-hidden="true"
                >
                  {item.icon}
                </span>
                <span className="flex flex-col leading-tight">
                  <span>{item.label}</span>
                  <span className="hidden lg:block font-mono text-[10px] text-on-surface-variant font-normal">
                    {item.subtitle}
                  </span>
                </span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Bottom Help / Tour & Switch Repo */}
      <div className="flex flex-row lg:flex-col gap-2">
        {onOpenTour && (
          <button
            type="button"
            onClick={onOpenTour}
            className="flex items-center gap-2 px-3 py-2 rounded-md bg-surface-container border border-outline-variant hover:border-secondary font-label text-label-sm text-on-surface-variant hover:text-on-surface transition-colors duration-state-change"
          >
            <span
              className="material-symbols-outlined text-body-md text-secondary"
              aria-hidden="true"
            >
              help
            </span>
            <span>Help &amp; Tour</span>
          </button>
        )}
        <Link
          href="/"
          className="flex items-center gap-2 px-3 py-2 rounded-md border border-transparent hover:bg-surface-container font-label text-label-sm text-on-surface-variant hover:text-on-surface transition-colors duration-state-change"
        >
          <span
            className="material-symbols-outlined text-body-md"
            aria-hidden="true"
          >
            swap_horiz
          </span>
          <span>Switch repository</span>
        </Link>
      </div>
    </aside>
  );
}
