"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Module, RepoSummary } from "@/lib/types";

export interface CommandItem {
  id: string;
  label: string;
  category: "Navigation" | "Module" | "Action";
  href: string;
  icon: string;
  shortcut?: string;
}

interface CommandPaletteProps {
  /** Whether the palette modal is open. */
  isOpen: boolean;
  /** Callback to close the modal. */
  onClose: () => void;
  /** Optional active repository summary for context. */
  repo?: RepoSummary;
  /** Optional active repository cache ID to preserve across routes. */
  repoId?: string | null;
  /** Optional modules list for quick navigation. */
  modules?: Module[];
}

const BASE_COMMANDS: CommandItem[] = [
  {
    id: "nav-landing",
    label: "Switch Repository (Landing)",
    category: "Navigation",
    href: "/",
    icon: "swap_horiz",
    shortcut: "G H",
  },
  {
    id: "nav-analyze",
    label: "Analyze Repository Progress",
    category: "Navigation",
    href: "/analyze",
    icon: "hourglass_top",
  },
  {
    id: "nav-overview",
    label: "Overview — Start Here (Repo Summary)",
    category: "Navigation",
    href: "/overview",
    icon: "explore",
    shortcut: "G O",
  },
  {
    id: "nav-explorer",
    label: "Commit Graph — History & Branches Graph",
    category: "Navigation",
    href: "/explorer",
    icon: "commit",
    shortcut: "G H",
  },
  {
    id: "nav-modules",
    label: "Dependency Map — Folder & Import Map",
    category: "Navigation",
    href: "/modules",
    icon: "hub",
    shortcut: "G S",
  },
  {
    id: "nav-insights",
    label: "Insights — Activity & Hot Files",
    category: "Navigation",
    href: "/insights",
    icon: "insights",
    shortcut: "G I",
  },
];

/**
 * Global Cmd+K / Ctrl+K command palette with real Next.js router navigation.
 */
export function CommandPalette({
  isOpen,
  onClose,
  repo,
  repoId,
  modules = [],
}: CommandPaletteProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);

  const items = useMemo<CommandItem[]>(() => {
    const idParam = repoId ? `id=${encodeURIComponent(repoId)}` : "";
    const withId = (href: string) => {
      if (!idParam || href === "/" || href === "/analyze") return href;
      return `${href}?${idParam}`;
    };
    const baseWithId = BASE_COMMANDS.map((cmd) => ({
      ...cmd,
      href: withId(cmd.href),
    }));
    const moduleItems: CommandItem[] = modules.map((mod) => ({
      id: `mod-${mod.id}`,
      label: `${mod.name} — ${mod.path}`,
      category: "Module",
      href: `/modules?${idParam ? `${idParam}&` : ""}selected=${encodeURIComponent(mod.id)}`,
      icon: "folder_code",
    }));
    const all = [...baseWithId, ...moduleItems];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
    );
  }, [modules, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) =>
          items.length > 0 ? (prev + 1) % items.length : 0
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((prev) =>
          items.length > 0 ? (prev - 1 + items.length) % items.length : 0
        );
      } else if (e.key === "Enter" && items[selectedIndex]) {
        e.preventDefault();
        router.push(items[selectedIndex].href);
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, items, selectedIndex, router, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-24 px-4 bg-background/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl bg-surface-container-low border border-outline-variant shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-outline-variant">
          <span
            className="material-symbols-outlined text-title-md text-on-surface-variant"
            aria-hidden="true"
          >
            search
          </span>
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              repo
                ? `Search routes or modules in ${repo.fullName}...`
                : "Jump to route or module..."
            }
            className="flex-1 bg-transparent border-none text-body-md text-on-surface placeholder:text-outline focus:ring-0 p-0"
          />
          <kbd className="px-2 py-0.5 rounded-sm bg-surface-container-high border border-outline-variant font-mono text-mono-sm text-on-surface-variant">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 flex flex-col gap-1">
          {items.length === 0 ? (
            <div className="px-4 py-8 text-center font-body text-body-sm text-on-surface-variant">
              No matching commands found.
            </div>
          ) : (
            items.map((item, idx) => {
              const active = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    router.push(item.href);
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-md text-left transition-colors duration-state-change ${
                    active
                      ? "bg-primary-container border border-electric-violet/60 text-on-primary-container"
                      : "border border-transparent text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span
                      className="material-symbols-outlined text-title-md shrink-0"
                      aria-hidden="true"
                    >
                      {item.icon}
                    </span>
                    <span className="font-body text-body-md truncate">
                      {item.label}
                    </span>
                  </span>
                  <span className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-mono-sm text-outline">
                      {item.category}
                    </span>
                    {item.shortcut && (
                      <kbd className="px-1.5 py-0.5 rounded-sm bg-surface-container-high border border-outline-variant font-mono text-mono-sm text-on-surface-variant">
                        {item.shortcut}
                      </kbd>
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
