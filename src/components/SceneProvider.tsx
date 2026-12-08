"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import {
  isValidSceneQuality,
  resolveEffectiveQuality,
  SCENE_QUALITY_STORAGE_KEY,
  type SceneQuality,
} from "@/lib/sceneQuality";
import { SceneQualityToggle } from "./SceneQualityToggle";
import { SmoothScroll } from "./SmoothScroll";

const LazyPersistentSceneCanvas = dynamic(
  () => import("./PersistentSceneCanvas"),
  { ssr: false }
);

interface SceneContextValue {
  quality: SceneQuality;
  effectiveQuality: SceneQuality;
  prefersReducedMotion: boolean;
  webglSupported: boolean;
  setQuality: (quality: SceneQuality) => void;
}

const SceneContext = createContext<SceneContextValue>({
  quality: "high",
  effectiveQuality: "off",
  prefersReducedMotion: false,
  webglSupported: false,
  setQuality: () => {},
});

export function useScene(): SceneContextValue {
  return useContext(SceneContext);
}

class SceneCanvasErrorBoundary extends React.Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

function detectWebGL(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl") || canvas.getContext("experimental-webgl"))
    );
  } catch {
    return false;
  }
}

/**
 * Root-level 3D scene foundation provider.
 * Hosts a lazy, client-only persistent Canvas fixed behind all content
 * with pointer-events disabled, quality tiers (High / Low / Off), and
 * prefers-reduced-motion fallback.
 */
export function SceneProvider({ children }: { children: ReactNode }) {
  const [quality, setQualityState] = useState<SceneQuality>("high");
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [webglSupported, setWebglSupported] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setWebglSupported(detectWebGL());

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mq.matches);
    const onMqChange = (e: MediaQueryListEvent) =>
      setPrefersReducedMotion(e.matches);
    mq.addEventListener("change", onMqChange);

    try {
      const saved = localStorage.getItem(SCENE_QUALITY_STORAGE_KEY);
      if (isValidSceneQuality(saved)) {
        setQualityState(saved);
      }
    } catch {
      // Ignore storage errors in restricted contexts.
    }

    return () => {
      mq.removeEventListener("change", onMqChange);
    };
  }, []);

  const setQuality = (next: SceneQuality) => {
    setQualityState(next);
    try {
      localStorage.setItem(SCENE_QUALITY_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors.
    }
  };

  const effectiveQuality = useMemo(
    () => resolveEffectiveQuality(quality, prefersReducedMotion, webglSupported),
    [quality, prefersReducedMotion, webglSupported]
  );

  const value = useMemo<SceneContextValue>(
    () => ({
      quality,
      effectiveQuality,
      prefersReducedMotion,
      webglSupported,
      setQuality,
    }),
    [quality, effectiveQuality, prefersReducedMotion, webglSupported]
  );

  return (
    <SceneContext.Provider value={value}>
      {/* Flowing dark aurora backdrop + Fixed WebGL Canvas behind all content */}
      <div
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden"
        aria-hidden="true"
      >
        <div
          className="absolute -top-44 -left-32 w-[620px] h-[620px] rounded-full animate-aurora-flow"
          style={{
            background:
              "radial-gradient(circle, rgba(139,92,246,0.22) 0%, rgba(139,92,246,0) 68%)",
            filter: "blur(80px)",
          }}
        />
        <div
          className="absolute -bottom-44 -right-32 w-[580px] h-[580px] rounded-full animate-aurora-flow"
          style={{
            background:
              "radial-gradient(circle, rgba(34,211,238,0.18) 0%, rgba(34,211,238,0) 68%)",
            filter: "blur(80px)",
            animationDelay: "-6s",
          }}
        />
        {mounted && effectiveQuality !== "off" && (
          <SceneCanvasErrorBoundary>
            <LazyPersistentSceneCanvas effectiveQuality={effectiveQuality} />
          </SceneCanvasErrorBoundary>
        )}
      </div>

      {/* Existing application content layered cleanly above */}
      <div className="relative z-10 min-h-screen">{children}</div>

      {/* Smooth Lenis scrolling (disabled automatically for reduced motion) */}
      <SmoothScroll />

      {/* Quality toggle */}
      <SceneQualityToggle />
    </SceneContext.Provider>
  );
}
