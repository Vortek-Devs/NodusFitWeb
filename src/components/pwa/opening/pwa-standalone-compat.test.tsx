// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PwaStandaloneCompat } from "./pwa-standalone-compat";

let currentPathname = "/acesso";
let currentSearch = "";
vi.mock("next/navigation", () => ({
  usePathname: () => currentPathname,
}));

const replace = vi.fn();

beforeEach(() => {
  replace.mockReset();
  currentSearch = "";
  vi.stubGlobal(
    "window",
    new Proxy(window, {
      get: (target, property) =>
        property === "location"
          ? {
              pathname: currentPathname,
              search: currentSearch,
              hash: "",
              replace,
            }
          : Reflect.get(target, property),
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setStandalone(standalone: boolean) {
  Object.defineProperty(window.navigator, "standalone", {
    configurable: true,
    value: false,
  });
  window.matchMedia = vi.fn((query: string) => ({
    matches: standalone && query === "(display-mode: standalone)",
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(() => false),
  })) as unknown as typeof window.matchMedia;
}

describe("PwaStandaloneCompat (client navigations)", () => {
  it("sends client-side navigation to /acesso in standalone to /acesso-pwa keeping the query", () => {
    setStandalone(true);
    currentPathname = "/acesso";
    // Volta da recuperação de senha ou logout com o perfil na query.
    currentSearch = "?perfil=personal";
    render(<PwaStandaloneCompat />);
    expect(replace).toHaveBeenCalledWith("/acesso-pwa?perfil=personal");
  });

  it("sends client-side navigation to / in standalone to /acesso-pwa", () => {
    setStandalone(true);
    currentPathname = "/";
    render(<PwaStandaloneCompat />);
    expect(replace).toHaveBeenCalledWith("/acesso-pwa");
  });

  it("does nothing in the common browser and on /acesso-pwa", () => {
    setStandalone(false);
    currentPathname = "/acesso";
    render(<PwaStandaloneCompat />);
    expect(replace).not.toHaveBeenCalled();
    cleanup();

    setStandalone(true);
    currentPathname = "/acesso-pwa";
    render(<PwaStandaloneCompat />);
    expect(replace).not.toHaveBeenCalled();
  });

  it("does not touch internal routes like /personal or /student", () => {
    setStandalone(true);
    for (const pathname of ["/personal", "/student", "/recuperar-senha"]) {
      currentPathname = pathname;
      render(<PwaStandaloneCompat />);
      expect(replace).not.toHaveBeenCalled();
      cleanup();
    }
  });
});
