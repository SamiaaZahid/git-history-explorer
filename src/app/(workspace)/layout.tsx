"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { CommandPalette } from "@/components/CommandPalette";
import { Sidebar } from "@/components/Sidebar";
import { mockModules, mockRepoSummary } from "@/lib/mock";

/**
 * Shared workspace shell for /explorer, /modules, /ask, and /insights.
 * Hosts the persistent Sidebar and global Cmd+K CommandPalette.
 */
export default function WorkspaceLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  const [paletteOpen, setPaletteOpen] = useState(false);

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

  return (
    <div className="relative min-h-screen flex flex-col lg:flex-row bg-background text-on-surface overflow-x-hidden">
      {/* Subtle static ambient backdrop matching Stitch design */}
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
        repo={mockRepoSummary}
        onOpenCommandPalette={() => setPaletteOpen(true)}
      />

      <div className="relative z-10 flex-1 flex flex-col min-w-0 min-h-screen">
        {children}
      </div>

      <CommandPalette
        isOpen={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        repo={mockRepoSummary}
        modules={mockModules}
      />
    </div>
  );
}
