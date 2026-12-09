"use client";

import Link from "next/link";
import { GlassPanel } from "@/components/GlassPanel";

export default function WorkspaceError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex-1 flex items-center justify-center p-6">
      <GlassPanel className="w-full max-w-lg p-6 border-error/50 flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <span
            className="material-symbols-outlined text-headline-md text-error shrink-0"
            aria-hidden="true"
          >
            error
          </span>
          <div className="flex flex-col gap-1 min-w-0">
            <h1 className="font-title text-title-lg text-on-surface">
              Workspace error
            </h1>
            <p className="font-body text-body-sm text-on-surface-variant break-words">
              {error.message || "Failed to render the workspace view."}
            </p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3">
          <Link
            href="/"
            className="px-3.5 py-2 rounded-md bg-surface-container border border-outline-variant font-label text-label-md text-on-surface hover:border-electric-violet transition-colors"
          >
            Change Repository
          </Link>
          <button
            type="button"
            onClick={() => reset()}
            className="px-3.5 py-2 rounded-md bg-primary text-on-primary font-label text-label-md hover:bg-electric-violet transition-colors"
          >
            Retry
          </button>
        </div>
      </GlassPanel>
    </div>
  );
}
