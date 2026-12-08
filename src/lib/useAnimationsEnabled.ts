"use client";

import { useEffect, useState } from "react";

const STORAGE_KEY = "git-explorer:animations";
const EVENT_NAME = "git-explorer:animations-changed";

/**
 * Tracks whether 3D/motion animations are enabled, respecting `prefers-reduced-motion`
 * and a user-controllable toggle persisted in localStorage.
 */
export function useAnimationsEnabled(): {
  animationsEnabled: boolean;
  prefersReducedMotion: boolean;
  toggleAnimations: () => void;
} {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [userEnabled, setUserEnabled] = useState(true);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mq.matches);
    const onMqChange = (e: MediaQueryListEvent) =>
      setPrefersReducedMotion(e.matches);
    mq.addEventListener("change", onMqChange);

    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "0") setUserEnabled(false);
    } catch {
      // Ignore storage errors.
    }

    const onCustom = () => {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        setUserEnabled(saved !== "0");
      } catch {
        // Ignore
      }
    };
    window.addEventListener(EVENT_NAME, onCustom);

    return () => {
      mq.removeEventListener("change", onMqChange);
      window.removeEventListener(EVENT_NAME, onCustom);
    };
  }, []);

  const toggleAnimations = () => {
    const next = !userEnabled;
    setUserEnabled(next);
    try {
      localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Ignore storage errors.
    }
    window.dispatchEvent(new Event(EVENT_NAME));
  };

  return {
    animationsEnabled: !prefersReducedMotion && userEnabled,
    prefersReducedMotion,
    toggleAnimations,
  };
}
