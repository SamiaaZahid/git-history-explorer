export type SceneQuality = "high" | "low" | "off";

export const SCENE_QUALITY_STORAGE_KEY = "git-explorer:sceneQuality";

export function isValidSceneQuality(value: unknown): value is SceneQuality {
  return value === "high" || value === "low" || value === "off";
}

/**
 * Resolves the effective rendering quality taking into account `prefers-reduced-motion`
 * and WebGL availability.
 */
export function resolveEffectiveQuality(
  quality: SceneQuality,
  prefersReducedMotion: boolean,
  webglSupported: boolean
): SceneQuality {
  if (!webglSupported) return "off";
  if (prefersReducedMotion) return "off";
  return quality;
}

/**
 * Returns Canvas DPR and WebGL configuration for the given effective quality tier.
 */
export function getCanvasConfigForQuality(quality: SceneQuality): {
  enabled: boolean;
  dpr: [number, number];
  antialias: boolean;
} {
  if (quality === "high") {
    return { enabled: true, dpr: [1, 1.5], antialias: true };
  }
  if (quality === "low") {
    return { enabled: true, dpr: [1, 1], antialias: false };
  }
  return { enabled: false, dpr: [1, 1], antialias: false };
}
