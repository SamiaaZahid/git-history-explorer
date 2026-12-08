"use client";

import { useState } from "react";
import { GlassPanel } from "./GlassPanel";

interface GuidedTourProps {
  /** Whether the tour modal is currently visible. */
  open: boolean;
  /** Called when the user skips or finishes the tour. */
  onClose: () => void;
}

const TOUR_STEPS = [
  {
    title: "1. History — See how the project evolved",
    description:
      "Every dot is a saved change (commit). Lines connect each change to the one before it, and colors show parallel branches.",
    icon: "commit",
  },
  {
    title: "2. Structure — See how parts connect",
    description:
      "Explore folders and modules on the default branch. See what each module Needs and which Files rely on it.",
    icon: "hub",
  },
  {
    title: "3. Ask Commit Cat — Get grounded answers",
    description:
      "Click the Commit Cat in the bottom-right corner on any page to ask questions. Every answer cites real commits and files.",
    icon: "auto_awesome",
  },
];

/**
 * Skippable 3-step beginner onboarding tour, re-openable from the sidebar Help button.
 */
export function GuidedTour({ open, onClose }: GuidedTourProps) {
  const [stepIndex, setStepIndex] = useState(0);

  if (!open) return null;

  const current = TOUR_STEPS[stepIndex];
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  const handleFinish = () => {
    setStepIndex(0);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick workspace tour"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <GlassPanel className="w-full max-w-md p-6 border-electric-violet/60 flex flex-col gap-5">
        <div className="flex items-center justify-between">
          <span className="font-mono text-mono-sm text-secondary">
            Quick Tour • Step {stepIndex + 1} of {TOUR_STEPS.length}
          </span>
          <button
            type="button"
            onClick={handleFinish}
            className="font-mono text-mono-sm text-on-surface-variant hover:text-on-surface"
          >
            Skip tour
          </button>
        </div>

        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-primary-container border border-electric-violet/50 flex items-center justify-center text-on-primary-container shrink-0">
            <span
              className="material-symbols-outlined text-title-lg"
              aria-hidden="true"
            >
              {current.icon}
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <h2 className="font-title text-title-md text-on-surface">
              {current.title}
            </h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              {current.description}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <div className="flex items-center gap-1.5">
            {TOUR_STEPS.map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all ${
                  idx === stepIndex
                    ? "w-6 bg-electric-violet"
                    : "w-2 bg-outline-variant"
                }`}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={() => setStepIndex((i) => i - 1)}
                className="px-3 py-1.5 rounded-md bg-surface-container border border-outline-variant font-label text-label-sm text-on-surface hover:border-electric-violet"
              >
                Back
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isLast) {
                  handleFinish();
                } else {
                  setStepIndex((i) => i + 1);
                }
              }}
              className="px-4 py-1.5 rounded-md bg-primary text-on-primary font-label text-label-sm hover:bg-electric-violet"
            >
              {isLast ? "Get started" : "Next"}
            </button>
          </div>
        </div>
      </GlassPanel>
    </div>
  );
}
