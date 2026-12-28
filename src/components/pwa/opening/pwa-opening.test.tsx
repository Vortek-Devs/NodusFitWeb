// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PWA_OPENING_ATTRIBUTE, PWA_OPENING_PLAYED_KEY } from "./opening-config";
import { navigateWhenPwaOpeningDone } from "./opening-gate";
import { PwaOpening } from "./pwa-opening";

type Env = {
  standalone?: boolean;
  navigatorStandalone?: boolean;
  reducedMotion?: boolean;
  pathname?: string;
  alreadyPlayed?: boolean;
};

function setEnvironment({
  standalone = true,
  navigatorStandalone = false,
  reducedMotion = false,
  pathname = "/acesso",
  alreadyPlayed = false,
}: Env = {}) {
  window.history.replaceState({}, "", pathname);
  window.sessionStorage.clear();
  if (alreadyPlayed) window.sessionStorage.setItem(PWA_OPENING_PLAYED_KEY, "1");
  Object.defineProperty(window.navigator, "standalone", {
    configurable: true,
    value: navigatorStandalone,
  });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches:
        query === "(display-mode: standalone)"
          ? standalone && !navigatorStandalone
          : query === "(prefers-reduced-motion: reduce)"
            ? reducedMotion
            : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    })),
  });
}

let pendingFrame: FrameRequestCallback | null = null;
const raf = vi.fn((callback: FrameRequestCallback) => {
  pendingFrame = callback;
  return 1;
});
const cancelRaf = vi.fn();

function installFrames() {
  pendingFrame = null;
  raf.mockClear();
  cancelRaf.mockClear();
  vi.stubGlobal("requestAnimationFrame", raf);
  vi.stubGlobal("cancelAnimationFrame", cancelRaf);
}

function runFrames(count: number, stepMs = 50) {
  act(() => {
    let now = 0;
    for (let i = 0; i < count; i++) {
      now += stepMs;
      const callback = pendingFrame;
      pendingFrame = null;
      callback?.(now);
    }
  });
}

const openingRoot = () => document.querySelector<HTMLElement>(".pwa-opening");
const hasOpeningAttribute = () =>
  document.documentElement.hasAttribute(PWA_OPENING_ATTRIBUTE);

beforeEach(() => {
  vi.useFakeTimers();
  installFrames();
  document.documentElement.removeAttribute(PWA_OPENING_ATTRIBUTE);
});

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute(PWA_OPENING_ATTRIBUTE);
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("PwaOpening gate", () => {
  it("does nothing in the common browser, even on /acesso", () => {
    setEnvironment({ standalone: false, pathname: "/acesso" });

    const { container } = render(<PwaOpening />);

    expect(hasOpeningAttribute()).toBe(false);
    expect(openingRoot()).toBeNull();
    expect(container.innerHTML).toBe("");
    expect(window.sessionStorage.getItem(PWA_OPENING_PLAYED_KEY)).toBeNull();
    expect(raf).not.toHaveBeenCalled();
  });

  it("does nothing in the installed PWA outside /acesso", () => {
    setEnvironment({ standalone: true, pathname: "/" });

    render(<PwaOpening />);

    expect(hasOpeningAttribute()).toBe(false);
    expect(openingRoot()).toBeNull();
    expect(raf).not.toHaveBeenCalled();
  });

  it("never replays after the opening already played in this page session", () => {
    setEnvironment({ standalone: true, pathname: "/acesso", alreadyPlayed: true });
    document.documentElement.setAttribute(PWA_OPENING_ATTRIBUTE, "pending");

    render(<PwaOpening />);

    expect(hasOpeningAttribute()).toBe(false);
    expect(openingRoot()).toBeNull();
    expect(raf).not.toHaveBeenCalled();
  });
});

describe("PwaOpening in the installed PWA", () => {
  it("plays the full intro once on a cold open and holds the post-login navigation", () => {
    setEnvironment({ standalone: true, pathname: "/acesso" });
    document.documentElement.setAttribute(PWA_OPENING_ATTRIBUTE, "pending");
    const navigate = vi.fn();

    render(<PwaOpening />);
    act(() => {
      navigateWhenPwaOpeningDone("/personal", navigate);
    });

    expect(document.documentElement.getAttribute(PWA_OPENING_ATTRIBUTE)).toBe("playing");
    expect(window.sessionStorage.getItem(PWA_OPENING_PLAYED_KEY)).toBe("1");
    const root = openingRoot();
    expect(root).not.toBeNull();
    expect(root?.getAttribute("aria-hidden")).toBe("true");
    expect(root?.textContent).toContain("Entrando na sua conta");
    const scene = document.querySelector(".pwa-opening-scene");
    expect(scene?.innerHTML).toContain("<path");
    expect(raf).toHaveBeenCalledOnce();

    // Cobre a navegação do SessionCompletion enquanto a abertura toca.
    expect(navigate).not.toHaveBeenCalled();

    // Quadros suficientes para a troca pela logo aprovada (~60 fps).
    runFrames(75);
    expect(scene?.innerHTML).toContain('href="/brand/sulco-fitapp-logo.png"');
    expect(scene?.innerHTML).not.toContain("NaN");

    act(() => {
      vi.advanceTimersByTime(2999);
    });
    expect(root?.classList.contains("is-leaving")).toBe(false);
    expect(navigate).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(root?.classList.contains("is-leaving")).toBe(true);

    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(openingRoot()).toBeNull();
    expect(hasOpeningAttribute()).toBe(false);
    expect(cancelRaf).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith("/personal");
  });

  it("also detects iOS navigator.standalone", () => {
    setEnvironment({ standalone: false, navigatorStandalone: true, pathname: "/acesso" });

    render(<PwaOpening />);

    expect(document.documentElement.getAttribute(PWA_OPENING_ATTRIBUTE)).toBe("playing");
    expect(openingRoot()).not.toBeNull();
  });

  it("shows only the formed logo briefly when the user prefers reduced motion", () => {
    setEnvironment({ standalone: true, reducedMotion: true, pathname: "/acesso" });

    render(<PwaOpening />);

    const root = openingRoot();
    expect(root?.classList.contains("is-still")).toBe(true);
    const scene = document.querySelector(".pwa-opening-scene");
    expect(scene?.innerHTML).toContain('href="/brand/sulco-fitapp-logo.png"');
    expect(scene?.innerHTML).not.toContain('fill="#FF7416"');
    expect(raf).not.toHaveBeenCalled();
    const phrase = root?.querySelector<HTMLElement>(".pwa-opening-phrase");
    expect(phrase?.style.opacity).toBe("1");

    act(() => {
      vi.advanceTimersByTime(1199);
    });
    expect(root?.classList.contains("is-leaving")).toBe(false);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(root?.classList.contains("is-leaving")).toBe(true);

    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(openingRoot()).toBeNull();
    expect(hasOpeningAttribute()).toBe(false);
  });

  it("dismisses right away when the animation clock never delivers a frame", () => {
    setEnvironment({ standalone: true, pathname: "/acesso" });
    const navigate = vi.fn();

    render(<PwaOpening />);
    act(() => {
      navigateWhenPwaOpeningDone("/student", navigate);
    });
    expect(hasOpeningAttribute()).toBe(true);
    expect(navigate).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(500);
    });

    expect(openingRoot()).toBeNull();
    expect(hasOpeningAttribute()).toBe(false);
    expect(navigate).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith("/student");
  });
});
