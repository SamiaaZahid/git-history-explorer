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
import { isAmbientSceneEnabled } from "@/lib/sceneQuality";
import { SmoothScroll } from "./SmoothScroll";

const LazyPersistentSceneCanvas = dynamic(
  () => import("./PersistentSceneCanvas"),
  { ssr: false }
);

interface SceneContextValue {
  sceneEnabled: boolean;
  prefersReducedMotion: boolean;
  webglSupported: boolean;
}

const SceneContext = createContext<SceneContextValue>({
  sceneEnabled: false,
  prefersReducedMotion: false,
  webglSupported: false,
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
 * with pointer-events disabled, always active unless prefers-reduced-motion is set.
 */
export function SceneProvider({ children }: { children: ReactNode }) {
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

    return () => {
      mq.removeEventListener("change", onMqChange);
    };
  }, []);

  const sceneEnabled = useMemo(
    () => isAmbientSceneEnabled(prefersReducedMotion, webglSupported),
    [prefersReducedMotion, webglSupported]
  );

  const value = useMemo<SceneContextValue>(
    () => ({
      sceneEnabled,
      prefersReducedMotion,
      webglSupported,
    }),
    [sceneEnabled, prefersReducedMotion, webglSupported]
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
              "radial-gradient(circle, rgba(139,92,246,0.24) 0%, rgba(139,92,246,0) 68%)",
            filter: "blur(80px)",
          }}
        />
        <div
          className="absolute -bottom-44 -right-32 w-[580px] h-[580px] rounded-full animate-aurora-flow"
          style={{
            background:
              "radial-gradient(circle, rgba(34,211,238,0.2) 0%, rgba(34,211,238,0) 68%)",
            filter: "blur(80px)",
            animationDelay: "-6s",
          }}
        />
        {mounted && sceneEnabled && (
          <SceneCanvasErrorBoundary>
            <LazyPersistentSceneCanvas enabled={sceneEnabled} />
          </SceneCanvasErrorBoundary>
        )}
      </div>

      {/* Application content layered cleanly above */}
      <div className="relative z-10 min-h-screen">{children}</div>

      {/* Smooth Lenis scrolling (disabled automatically for reduced motion) */}
      <SmoothScroll />
    </SceneContext.Provider>
  );
}
