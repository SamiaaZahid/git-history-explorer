/**
 * Determines whether the persistent 3D ambient background should be active.
 * Always active when WebGL is supported and the user has not requested reduced motion.
 */
export function isAmbientSceneEnabled(
  prefersReducedMotion: boolean,
  webglSupported: boolean
): boolean {
  return webglSupported && !prefersReducedMotion;
}

/**
 * Returns Canvas DPR and WebGL configuration for the always-on ambient 3D scene.
 */
export function getAmbientCanvasConfig(enabled: boolean): {
  enabled: boolean;
  dpr: [number, number];
  antialias: boolean;
} {
  if (!enabled) {
    return { enabled: false, dpr: [1, 1], antialias: false };
  }
  return { enabled: true, dpr: [1, 1.5], antialias: true };
}
