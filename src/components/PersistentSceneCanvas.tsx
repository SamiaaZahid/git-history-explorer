"use client";

import { useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { Ambient3DBackground } from "@/components/Ambient3DBackground";
import {
  getCanvasConfigForQuality,
  type SceneQuality,
} from "@/lib/sceneQuality";

interface PersistentSceneCanvasProps {
  effectiveQuality: SceneQuality;
}

/**
 * Lazy-loaded, client-only persistent Three.js Canvas foundation.
 * Fixed behind all application content with pointer-events disabled.
 * No 3D visuals are mounted in Phase 1; this provides the foundation for later phases.
 */
export default function PersistentSceneCanvas({
  effectiveQuality,
}: PersistentSceneCanvasProps) {
  const [tabVisible, setTabVisible] = useState(true);

  useEffect(() => {
    const onVis = () => setTabVisible(document.visibilityState === "visible");
    setTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const config = getCanvasConfigForQuality(effectiveQuality);
  if (!config.enabled) {
    return null;
  }

  return (
    <Canvas
      key={effectiveQuality}
      dpr={config.dpr}
      frameloop={tabVisible ? "always" : "never"}
      camera={{ position: [0, 0, 5], fov: 45 }}
      gl={{
        alpha: true,
        antialias: config.antialias,
        powerPreference:
          effectiveQuality === "high" ? "high-performance" : "low-power",
      }}
      style={{
        width: "100%",
        height: "100%",
        background: "transparent",
        pointerEvents: "none",
      }}
      aria-hidden="true"
    >
      <Ambient3DBackground quality={effectiveQuality} tabVisible={tabVisible} />
    </Canvas>
  );
}
