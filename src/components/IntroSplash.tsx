"use client";

import { useEffect, useState } from "react";

const INTRO_SEEN_KEY = "git-explorer:introSeen";
const INTRO_DURATION_MS = 4500;
const FADE_DURATION_MS = 500;

/**
 * Brief portfolio-style intro splash ("Git History Explorer" + 5-word tagline + sleek loader)
 * that transitions smoothly into the landing page once per session.
 */
export function IntroSplash() {
  const [visible, setVisible] = useState(false);
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(INTRO_SEEN_KEY)) {
        return;
      }
      sessionStorage.setItem(INTRO_SEEN_KEY, "1");
    } catch {
      // Ignore storage errors and show splash normally.
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      return;
    }

    setVisible(true);

    const fadeTimer = window.setTimeout(() => {
      setFadingOut(true);
    }, INTRO_DURATION_MS);

    const hideTimer = window.setTimeout(() => {
      setVisible(false);
    }, INTRO_DURATION_MS + FADE_DURATION_MS);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, []);

  if (!visible) return null;

  const handleSkip = () => {
    setFadingOut(true);
    window.setTimeout(() => setVisible(false), 180);
  };

  return (
    <div
      role="status"
      aria-label="Loading Git History Explorer"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#07080F]/95 backdrop-blur-xl transition-opacity duration-500 ${
        fadingOut ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      <div className="relative flex flex-col items-center gap-5 px-6 text-center max-w-md animate-view-enter">
        <div className="w-12 h-12 rounded-xl bg-white/[0.06] border border-white/[0.14] shadow-[0_0_32px_rgba(139,92,246,0.28),inset_0_1px_0_0_rgba(255,255,255,0.1)] flex items-center justify-center text-electric-violet">
          <span
            className="material-symbols-outlined text-2xl"
            aria-hidden="true"
          >
            account_tree
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-on-surface">
            Git History Explorer
          </h1>
          <p className="font-mono text-mono-sm text-secondary tracking-wide">
            Real Git history, zero guesswork.
          </p>
        </div>

        {/* Sleek transform-based loader */}
        <div className="w-52 h-1 rounded-full bg-white/[0.08] overflow-hidden">
          <div className="h-full w-full rounded-full bg-gradient-to-r from-electric-violet via-secondary to-electric-violet animate-splash-loader" />
        </div>

        <button
          type="button"
          onClick={handleSkip}
          className="mt-1 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.1] font-mono text-[11px] text-on-surface-variant hover:text-on-surface hover:border-white/[0.22] transition-colors"
        >
          Skip intro
        </button>
      </div>
    </div>
  );
}
