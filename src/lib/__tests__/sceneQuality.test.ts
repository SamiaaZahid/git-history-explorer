import { describe, expect, it } from "vitest";
import {
  getAmbientCanvasConfig,
  isAmbientSceneEnabled,
} from "../sceneQuality";

describe("Ambient 3D scene activation and reduced-motion fallback", () => {
  it("keeps 3D active when WebGL is supported and reduced motion is off", () => {
    expect(isAmbientSceneEnabled(false, true)).toBe(true);
  });

  it("disables 3D when prefers-reduced-motion is enabled or WebGL is unavailable", () => {
    expect(isAmbientSceneEnabled(true, true)).toBe(false);
    expect(isAmbientSceneEnabled(false, false)).toBe(false);
    expect(isAmbientSceneEnabled(true, false)).toBe(false);
  });

  it("returns appropriate DPR and antialias config when enabled or disabled", () => {
    expect(getAmbientCanvasConfig(true)).toEqual({
      enabled: true,
      dpr: [1, 1.5],
      antialias: true,
    });
    expect(getAmbientCanvasConfig(false)).toEqual({
      enabled: false,
      dpr: [1, 1],
      antialias: false,
    });
  });
});
