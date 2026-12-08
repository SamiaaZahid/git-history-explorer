"use client";

import { useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { Ambient3DBackground } from "@/components/Ambient3DBackground";
import { getAmbientCanvasConfig } from "@/lib/sceneQuality";

interface PersistentSceneCanvasProps {
  enabled: boolean;
}

/**
 * Lazy-loaded, client-only persistent Three.js Canvas.
 * Fixed behind all application content with pointer-events disabled.
 */
export default function PersistentSceneCanvas({
  enabled,
}: PersistentSceneCanvasProps) {
  const [tabVisible, setTabVisible] = useState(true);

  useEffect(() => {
    const onVis = () => setTabVisible(document.visibilityState === "visible");
    setTabVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const config = getAmbientCanvasConfig(enabled);
  if (!config.enabled) {
    return null;
  }

  return (
    <Canvas
      dpr={config.dpr}
      frameloop={tabVisible ? "always" : "never"}
      camera={{ position: [0, 0, 5.5], fov: 46 }}
      gl={{
        alpha: true,
        antialias: config.antialias,
        powerPreference: "high-performance",
      }}
      style={{
        width: "100%",
        height: "100%",
        background: "transparent",
        pointerEvents: "none",
      }}
      aria-hidden="true"
    >
      <Ambient3DBackground tabVisible={tabVisible} />
    </Canvas>
  );
}
