"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import { useScene } from "./SceneProvider";

/**
 * Smooth scrolling powered by Lenis.
 * Automatically disables when `prefers-reduced-motion: reduce` is active.
 */
export function SmoothScroll() {
  const { prefersReducedMotion } = useScene();

  useEffect(() => {
    if (prefersReducedMotion) return;

    const lenis = new Lenis({
      duration: 1.05,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
    });

    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, [prefersReducedMotion]);

  return null;
}
