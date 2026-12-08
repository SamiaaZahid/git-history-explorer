"use client";

import type { SceneQuality } from "@/lib/sceneQuality";
import { useScene } from "./SceneProvider";

const OPTIONS: Array<{ value: SceneQuality; label: string }> = [
  { value: "high", label: "High" },
  { value: "low", label: "Low" },
  { value: "off", label: "Off" },
];

/**
 * Compact, accessible 3D scene quality toggle (High / Low / Off)
 * with prefers-reduced-motion awareness.
 */
export function SceneQualityToggle() {
  const { quality, setQuality, prefersReducedMotion } = useScene();

  return (
    <div
      role="group"
      aria-label="3D scene quality"
      className="fixed bottom-4 right-[188px] z-40 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-surface-container/85 border border-outline-variant backdrop-blur-md shadow-lg"
    >
      <span className="font-mono text-[11px] text-on-surface-variant pl-1 pr-0.5 select-none">
        3D
      </span>
      {OPTIONS.map((opt) => {
        const isActive = quality === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => setQuality(opt.value)}
            aria-pressed={isActive}
            title={
              prefersReducedMotion
                ? "Reduced motion is enabled in your OS settings"
                : `Set 3D scene quality to ${opt.label}`
            }
            className={`px-2 py-0.5 rounded-full font-mono text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-violet ${
              isActive
                ? "bg-primary text-on-primary"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
      {prefersReducedMotion && (
        <span
          className="font-mono text-[10px] text-secondary pr-1"
          title="3D background paused due to prefers-reduced-motion"
        >
          Reduced
        </span>
      )}
    </div>
  );
}
