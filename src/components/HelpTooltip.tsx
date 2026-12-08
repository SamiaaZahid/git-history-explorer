"use client";

import { useState } from "react";

interface HelpTooltipProps {
  /** Short term being explained (e.g. "merge", "branch", "dependency"). */
  term: string;
  /** Plain-English explanation shown when hovered or focused. */
  explanation: string;
}

/**
 * Small accessible "?" tooltip explaining Git or architecture jargon in plain English.
 */
export function HelpTooltip({ term, explanation }: HelpTooltipProps) {
  const [open, setOpen] = useState(false);

  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-label={`What is a ${term}?`}
        className="w-4 h-4 rounded-full bg-surface-container-high border border-outline-variant text-on-surface-variant hover:text-on-surface hover:border-secondary font-mono text-[10px] leading-none inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-violet"
      >
        ?
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-56 p-2.5 rounded-md bg-surface-container-highest border border-electric-violet/50 shadow-xl font-body text-body-sm text-on-surface z-40 pointer-events-none"
        >
          <strong className="font-label text-secondary capitalize">{term}:</strong>{" "}
          {explanation}
        </span>
      )}
    </span>
  );
}
