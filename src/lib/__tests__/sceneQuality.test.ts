import { describe, expect, it } from "vitest";
import {
  getCanvasConfigForQuality,
  isValidSceneQuality,
  resolveEffectiveQuality,
} from "../sceneQuality";

describe("Scene quality settings and reduced-motion fallback", () => {
  it("validates quality tiers (high, low, off)", () => {
    expect(isValidSceneQuality("high")).toBe(true);
    expect(isValidSceneQuality("low")).toBe(true);
    expect(isValidSceneQuality("off")).toBe(true);
    expect(isValidSceneQuality("ultra")).toBe(false);
    expect(isValidSceneQuality(null)).toBe(false);
  });

  it("forces effective quality to off when prefers-reduced-motion or no WebGL", () => {
    expect(resolveEffectiveQuality("high", false, true)).toBe("high");
    expect(resolveEffectiveQuality("low", false, true)).toBe("low");
    expect(resolveEffectiveQuality("off", false, true)).toBe("off");
    expect(resolveEffectiveQuality("high", true, true)).toBe("off");
    expect(resolveEffectiveQuality("high", false, false)).toBe("off");
  });

  it("returns appropriate DPR and antialias config per quality tier", () => {
    expect(getCanvasConfigForQuality("high")).toEqual({
      enabled: true,
      dpr: [1, 1.5],
      antialias: true,
    });
    expect(getCanvasConfigForQuality("low")).toEqual({
      enabled: true,
      dpr: [1, 1],
      antialias: false,
    });
    expect(getCanvasConfigForQuality("off")).toEqual({
      enabled: false,
      dpr: [1, 1],
      antialias: false,
    });
  });
});
