// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PWA_OPENING_ATTRIBUTE } from "./opening-config";
import { navigateWhenPwaOpeningDone } from "./opening-gate";
import { PwaOpening } from "./pwa-opening";

vi.mock("./opening-scene", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./opening-scene")>();
  return {
    ...actual,
    drawOpeningScene: vi.fn(() => {
      throw new Error("draw failed");
    }),
  };
});

beforeEach(() => {
  vi.useFakeTimers();
  window.history.replaceState({}, "", "/acesso");
  window.sessionStorage.clear();
  Object.defineProperty(window.navigator, "standalone", {
    configurable: true,
    value: false,
  });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches: query === "(display-mode: standalone)",
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    })),
  });
  vi.stubGlobal(
    "requestAnimationFrame",
    vi.fn(() => 1),
  );
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
});

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute(PWA_OPENING_ATTRIBUTE);
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("PwaOpening failure path", () => {
  it("dismisses immediately when drawing throws and never blocks navigation", () => {
    // Sem html[data-pwa-opening] a camada fica oculta e o acesso aparece; o atributo
    // pendente do script inline é removido na mesma hora.
    const navigate = vi.fn();

    expect(() => {
      render(<PwaOpening />);
      navigateWhenPwaOpeningDone("/personal", navigate);
    }).not.toThrow();

    expect(document.documentElement.hasAttribute(PWA_OPENING_ATTRIBUTE)).toBe(false);
    expect(document.querySelector(".pwa-opening")).toBeNull();
    act(() => {
      expect(navigate).toHaveBeenCalledOnce();
    });
    expect(navigate).toHaveBeenCalledWith("/personal");
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(navigate).toHaveBeenCalledOnce();
  });
});
