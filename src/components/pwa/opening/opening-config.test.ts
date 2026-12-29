import { describe, expect, it, vi } from "vitest";
import {
  buildPwaOpeningBootstrapScript,
  decidePwaOpening,
  detectReducedMotion,
  detectStandalone,
  markOpeningPlayed,
  PWA_OPENING_BOOTSTRAP_TIMEOUT_MS,
  PWA_OPENING_PLAYED_KEY,
  readOpeningPlayed,
} from "./opening-config";

describe("decidePwaOpening", () => {
  it("skips the common browser everywhere, including /acesso and /acesso-pwa", () => {
    for (const pathname of ["/", "/acesso", "/acesso-pwa", "/personal", "/student"]) {
      expect(
        decidePwaOpening({
          standalone: false,
          pathname,
          alreadyPlayed: false,
          reducedMotion: false,
        }),
      ).toBe("skip");
    }
  });

  it("skips the installed PWA outside /acesso-pwa (including / and /acesso)", () => {
    for (const pathname of ["/", "/acesso", "/personal", "/student"]) {
      expect(
        decidePwaOpening({
          standalone: true,
          pathname,
          alreadyPlayed: false,
          reducedMotion: false,
        }),
      ).toBe("skip");
    }
  });

  it("plays the full intro on a cold standalone open of /acesso-pwa", () => {
    expect(
      decidePwaOpening({
        standalone: true,
        pathname: "/acesso-pwa",
        alreadyPlayed: false,
        reducedMotion: false,
      }),
    ).toBe("full");
  });

  it("accepts a trailing slash on /acesso-pwa", () => {
    expect(
      decidePwaOpening({
        standalone: true,
        pathname: "/acesso-pwa/",
        alreadyPlayed: false,
        reducedMotion: false,
      }),
    ).toBe("full");
  });

  it("uses only the formed logo when the user prefers reduced motion", () => {
    expect(
      decidePwaOpening({
        standalone: true,
        pathname: "/acesso-pwa",
        alreadyPlayed: false,
        reducedMotion: true,
      }),
    ).toBe("formed");
  });

  it("never replays in the same page session", () => {
    expect(
      decidePwaOpening({
        standalone: true,
        pathname: "/acesso",
        alreadyPlayed: true,
        reducedMotion: false,
      }),
    ).toBe("skip");
  });
});

describe("standalone and motion detection", () => {
  it("detects standalone by display-mode or navigator.standalone (iOS)", () => {
    const standaloneQuery = vi.fn((query: string) => ({
      matches: query === "(display-mode: standalone)",
    }));

    expect(detectStandalone(standaloneQuery, undefined)).toBe(true);
    expect(
      detectStandalone(
        vi.fn(() => ({ matches: false })),
        true,
      ),
    ).toBe(true);
    expect(
      detectStandalone(
        vi.fn(() => ({ matches: false })),
        false,
      ),
    ).toBe(false);
    expect(detectStandalone(undefined, undefined)).toBe(false);
  });

  it("detects prefers-reduced-motion", () => {
    expect(
      detectReducedMotion((query) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
      })),
    ).toBe(true);
    expect(detectReducedMotion(() => ({ matches: false }))).toBe(false);
    expect(detectReducedMotion(undefined)).toBe(false);
  });
});

describe("page-session marker", () => {
  it("reads and writes the played marker", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    };

    expect(readOpeningPlayed(storage)).toBe(false);
    markOpeningPlayed(storage);
    expect(store.get(PWA_OPENING_PLAYED_KEY)).toBe("1");
    expect(readOpeningPlayed(storage)).toBe(true);
  });

  it("fails open when storage is unavailable or throws", () => {
    expect(readOpeningPlayed(null)).toBe(false);
    const throwing = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readOpeningPlayed(throwing)).toBe(false);
    expect(() => markOpeningPlayed(throwing)).not.toThrow();
  });
});

describe("inline bootstrap script", () => {
  const script = buildPwaOpeningBootstrapScript();

  it("only marks the standalone PWA on /acesso-pwa before first paint", () => {
    expect(script).toContain('location.pathname!=="/acesso-pwa"');
    expect(script).toContain("(display-mode: standalone)");
    expect(script).toContain("navigator.standalone===true");
    expect(script).toContain('d.setAttribute("data-pwa-opening","pending")');
  });

  it("respects the played marker and only releases its own pending mark", () => {
    expect(script).toContain(`sessionStorage.getItem("${PWA_OPENING_PLAYED_KEY}")==="1"`);
    // Depois que o React assume ("playing"), o temporizador inline não corta a abertura.
    expect(script).toContain(
      `window.setTimeout(function(){if(d.getAttribute("data-pwa-opening")==="pending")d.removeAttribute("data-pwa-opening")},${PWA_OPENING_BOOTSTRAP_TIMEOUT_MS})`,
    );
    expect(script).not.toContain('function(){d.removeAttribute("data-pwa-opening")}');
    expect(PWA_OPENING_BOOTSTRAP_TIMEOUT_MS).toBe(5000);
  });
});
