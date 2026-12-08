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
import { usePathname } from "next/navigation";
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
  const pathname = usePathname();
  const isLanding = pathname === "/";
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
        {/* Clean corner circular accents (kept outside the neural network mesh) */}
        <svg
          viewBox="0 0 240 240"
          className="absolute -top-24 -left-24 w-64 h-64 text-electric-violet/35 animate-corner-orbit"
          fill="none"
        >
          <circle
            cx="120"
            cy="120"
            r="96"
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="6 10"
          />
          <circle
            cx="120"
            cy="120"
            r="68"
            stroke="#22D3EE"
            strokeOpacity="0.28"
            strokeWidth="1"
          />
          <circle cx="120" cy="24" r="3" fill="#22D3EE" fillOpacity="0.7" />
        </svg>
        <svg
          viewBox="0 0 240 240"
          className="absolute -bottom-28 -right-28 w-72 h-72 text-secondary/30 animate-corner-orbit-reverse"
          fill="none"
        >
          <circle
            cx="120"
            cy="120"
            r="104"
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="4 12"
          />
          <circle
            cx="120"
            cy="120"
            r="74"
            stroke="#8B5CF6"
            strokeOpacity="0.3"
            strokeWidth="1"
          />
          <circle cx="224" cy="120" r="3" fill="#8B5CF6" fillOpacity="0.75" />
        </svg>
        {mounted && sceneEnabled && (
          <div
            className={`absolute inset-0 transition-opacity duration-500 ${
              isLanding ? "opacity-100" : "opacity-35"
            }`}
          >
            <SceneCanvasErrorBoundary>
              <LazyPersistentSceneCanvas enabled={sceneEnabled} />
            </SceneCanvasErrorBoundary>
          </div>
        )}
      </div>

      {/* Application content layered cleanly above */}
      <div className="relative z-10 min-h-screen">{children}</div>

      {/* Smooth Lenis scrolling (disabled automatically for reduced motion) */}
      <SmoothScroll />
    </SceneContext.Provider>
  );
}
