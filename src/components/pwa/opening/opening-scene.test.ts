import { describe, expect, it } from "vitest";
import {
  drawOpeningScene,
  layoutOpeningScene,
  OPENING_FORMED_TIME,
  OPENING_LOGO,
  OPENING_LOGO_HREF,
  openingPhraseOpacity,
} from "./opening-scene";

const scene = (
  t: number,
  overrides: Partial<Parameters<typeof drawOpeningScene>[1]> = {},
) =>
  drawOpeningScene(t, {
    width: 390,
    height: 844,
    light: false,
    still: false,
    logoHref: OPENING_LOGO_HREF,
    ...overrides,
  });

describe("opening scene geometry", () => {
  it("lays out on 390x844 exactly like the approved etapa-3 base", () => {
    const layout = layoutOpeningScene(390, 844);
    const K = 330 / OPENING_LOGO.width;

    expect(layout.K).toBeCloseTo(K, 10);
    expect(layout.left).toBeCloseTo((390 - 330) / 2, 10);
    expect(layout.top).toBe(Math.round(844 * 0.31));
    expect(layout.camK).toBeCloseTo(844 * 0.21, 10);
    expect(layout.baseY).toBeCloseTo(layout.top + 139.5 * K, 10);
    expect(layout.horizon).toBeCloseTo(layout.baseY - layout.camK, 10);
  });

  it("keeps the phrase hidden until 2,05 s and fully visible from 2,45 s", () => {
    expect(openingPhraseOpacity(0)).toBe(0);
    expect(openingPhraseOpacity(2.05)).toBe(0);
    expect(openingPhraseOpacity(2.25)).toBeCloseTo(0.5, 5);
    expect(openingPhraseOpacity(2.45)).toBe(1);
    expect(openingPhraseOpacity(3)).toBe(1);
  });
});

describe("opening scene frames", () => {
  it("draws the track at the start and swaps to the approved logo image at the end", () => {
    const start = scene(0);
    expect(start).toContain("<defs>");
    expect(start).toContain("<path");
    expect(start).not.toContain(`href="${OPENING_LOGO_HREF}"`);

    const end = scene(OPENING_FORMED_TIME);
    expect(end).toContain(`href="${OPENING_LOGO_HREF}"`);
    expect(end).toContain("<image");
    expect(end).not.toContain("NaN");
    expect(end).not.toContain("undefined");
  });

  it("never leaves NaN/undefined along the whole intro and does not load external URLs", () => {
    for (let step = 0; step <= 60; step++) {
      const t = step / 20;
      const svg = scene(t);
      expect(svg).not.toContain("NaN");
      expect(svg).not.toContain("undefined");
      expect(svg).not.toMatch(/https?:\/\//);
    }
  });

  it("does not draw the travelling glow when still (reduced motion)", () => {
    const moving = scene(OPENING_FORMED_TIME, { still: false });
    const still = scene(OPENING_FORMED_TIME, { still: true });
    expect(moving).toContain('fill="#FF7416"');
    expect(still).not.toContain('fill="#FF7416"');
  });

  it("keeps the formed vector logo when the approved image is not ready yet", () => {
    const notReady = scene(OPENING_FORMED_TIME, { logoReady: false });
    expect(notReady).not.toContain("<image");
    expect(notReady).not.toContain(`href="${OPENING_LOGO_HREF}"`);
    expect(notReady).not.toContain("NaN");
    expect(notReady).toContain("<path");
  });
});
