// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PWA_OPENING_ATTRIBUTE,
  PWA_OPENING_BOOTSTRAP_TIMEOUT_MS,
  PWA_OPENING_PLAYED_KEY,
} from "./opening-config";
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
  pathname = "/acesso-pwa",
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

/** Reproduz o script inline do layout: marca "pending" e arma o teto de 5 s condicional. */
function simulateBootstrap() {
  document.documentElement.setAttribute(PWA_OPENING_ATTRIBUTE, "pending");
  window.setTimeout(() => {
    if (document.documentElement.getAttribute(PWA_OPENING_ATTRIBUTE) === "pending") {
      document.documentElement.removeAttribute(PWA_OPENING_ATTRIBUTE);
    }
  }, PWA_OPENING_BOOTSTRAP_TIMEOUT_MS);
}

class LoadedLogoImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private source = "";
  get src() {
    return this.source;
  }
  set src(value: string) {
    this.source = value;
    this.onload?.();
  }
  decode() {
    return Promise.resolve();
  }
}

class PendingLogoImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private source = "";
  get src() {
    return this.source;
  }
  set src(value: string) {
    this.source = value;
  }
}

let pendingFrame: FrameRequestCallback | null = null;
let frameNow = 0;
const raf = vi.fn((callback: FrameRequestCallback) => {
  pendingFrame = callback;
  return 1;
});
const cancelRaf = vi.fn();

function installFrames() {
  pendingFrame = null;
  frameNow = 0;
  raf.mockClear();
  cancelRaf.mockClear();
  vi.stubGlobal("requestAnimationFrame", raf);
  vi.stubGlobal("cancelAnimationFrame", cancelRaf);
}

/** Avança o relógio de parede e entrega quadros ao rAF, como num aparelho com FPS fixo. */
function runFrames(count: number, stepMs = 50) {
  act(() => {
    for (let i = 0; i < count; i++) {
      frameNow += stepMs;
      vi.advanceTimersByTime(stepMs);
      const callback = pendingFrame;
      pendingFrame = null;
      callback?.(frameNow);
    }
  });
}

const openingRoot = () => document.querySelector<HTMLElement>(".pwa-opening");
const attribute = () => document.documentElement.getAttribute(PWA_OPENING_ATTRIBUTE);
const played = () => window.sessionStorage.getItem(PWA_OPENING_PLAYED_KEY);

beforeEach(() => {
  vi.useFakeTimers();
  installFrames();
  vi.stubGlobal("Image", LoadedLogoImage);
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
  it("does nothing in the common browser, even on /acesso-pwa", () => {
    setEnvironment({ standalone: false, pathname: "/acesso-pwa" });

    const { container } = render(<PwaOpening />);

    expect(attribute()).toBeNull();
    expect(openingRoot()).toBeNull();
    expect(container.innerHTML).toBe("");
    expect(played()).toBeNull();
    expect(raf).not.toHaveBeenCalled();
  });

  it("does nothing in the installed PWA outside /acesso-pwa, including / and /acesso", () => {
    for (const pathname of ["/", "/acesso"]) {
      setEnvironment({ standalone: true, pathname });
      render(<PwaOpening />);
      expect(attribute()).toBeNull();
      expect(openingRoot()).toBeNull();
      expect(raf).not.toHaveBeenCalled();
      cleanup();
    }
    setEnvironment({ standalone: true, pathname: "/" });

    render(<PwaOpening />);

    expect(attribute()).toBeNull();
    expect(openingRoot()).toBeNull();
    expect(raf).not.toHaveBeenCalled();
  });

  it("never replays after the opening already played in this page session", () => {
    setEnvironment({ standalone: true, pathname: "/acesso-pwa", alreadyPlayed: true });
    simulateBootstrap();

    render(<PwaOpening />);

    expect(attribute()).toBeNull();
    expect(openingRoot()).toBeNull();
    expect(raf).not.toHaveBeenCalled();
  });

  it("does not start or cover again when the inline mark is already gone", () => {
    setEnvironment({ standalone: true, pathname: "/acesso-pwa" });

    render(<PwaOpening />);

    expect(attribute()).toBeNull();
    expect(openingRoot()).toBeNull();
    expect(played()).toBeNull();
    expect(raf).not.toHaveBeenCalled();
  });
});

describe("PwaOpening in the installed PWA", () => {
  it("plays the full intro once on a cold open and holds the post-login navigation", () => {
    setEnvironment({ standalone: true, pathname: "/acesso-pwa" });
    simulateBootstrap();
    const navigate = vi.fn();

    render(<PwaOpening />);
    act(() => {
      navigateWhenPwaOpeningDone("/personal", navigate);
    });

    expect(attribute()).toBe("playing");
    // A marca de "já tocou" só é gravada quando a abertura termina.
    expect(played()).toBeNull();
    const root = openingRoot();
    expect(root).not.toBeNull();
    expect(root?.getAttribute("aria-hidden")).toBe("true");
    expect(root?.textContent).toContain("Entrando na sua conta");
    const scene = document.querySelector(".pwa-opening-scene");
    expect(scene?.innerHTML).toContain("<path");
    expect(raf).toHaveBeenCalledOnce();
    expect(navigate).not.toHaveBeenCalled();

    // Até 2,75 s a cena já trocou para a logo aprovada, mas a saída ainda não começou.
    runFrames(55);
    expect(scene?.innerHTML).toContain('href="/brand/sulco-fitapp-logo.png"');
    expect(scene?.innerHTML).not.toContain("NaN");
    expect(root?.classList.contains("is-leaving")).toBe(false);
    expect(navigate).not.toHaveBeenCalled();

    // A saída só começa quando a animação chega a t = 3 (quadro 62, ~3,1 s).
    runFrames(6);
    expect(root?.classList.contains("is-leaving")).toBe(false);
    runFrames(1);
    expect(root?.classList.contains("is-leaving")).toBe(true);
    expect(openingRoot()).not.toBeNull();
    expect(navigate).not.toHaveBeenCalled();

    runFrames(5);
    expect(openingRoot()).not.toBeNull();
    expect(navigate).not.toHaveBeenCalled();

    runFrames(1);
    expect(openingRoot()).toBeNull();
    expect(attribute()).toBeNull();
    expect(played()).toBe("1");
    expect(cancelRaf).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith("/personal");
  });

  it("also detects iOS navigator.standalone", () => {
    setEnvironment({
      standalone: false,
      navigatorStandalone: true,
      pathname: "/acesso-pwa",
    });
    simulateBootstrap();

    render(<PwaOpening />);

    expect(attribute()).toBe("playing");
    expect(openingRoot()).not.toBeNull();
  });

  it("shows only the formed logo briefly when the user prefers reduced motion", () => {
    setEnvironment({ standalone: true, reducedMotion: true, pathname: "/acesso-pwa" });
    simulateBootstrap();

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
    expect(attribute()).toBeNull();
    expect(played()).toBe("1");
  });

  it("dismisses right away when the animation clock never delivers a frame", () => {
    setEnvironment({ standalone: true, pathname: "/acesso-pwa" });
    simulateBootstrap();
    const navigate = vi.fn();

    render(<PwaOpening />);
    act(() => {
      navigateWhenPwaOpeningDone("/student", navigate);
    });
    expect(attribute()).toBe("playing");
    expect(navigate).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(500);
    });

    expect(openingRoot()).toBeNull();
    expect(attribute()).toBeNull();
    expect(navigate).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith("/student");
  });

  it("only leaves after the full sequence on a slow device (~14 fps)", () => {
    setEnvironment({ standalone: true, pathname: "/acesso-pwa" });
    simulateBootstrap();

    render(<PwaOpening />);
    const root = openingRoot();
    const scene = document.querySelector(".pwa-opening-scene");

    // Relógio real em 3,01 s, mas a animação ainda está em t = 2,10 s: não sai antes
    // de a logo aparecer (o relógio de parede não decide mais a saída).
    runFrames(43, 70);
    expect(root?.classList.contains("is-leaving")).toBe(false);
    expect(scene?.innerHTML).not.toContain("NaN");

    // Em 4,2 s reais a cena chega a t = 2,95 s: logo já visível, saída ainda não.
    runFrames(17, 70);
    expect(scene?.innerHTML).toContain('href="/brand/sulco-fitapp-logo.png"');
    expect(root?.classList.contains("is-leaving")).toBe(false);

    // Ainda em 4,27 s reais (quadro 61) a saída não começou; só no quadro seguinte.
    runFrames(1, 70);
    expect(root?.classList.contains("is-leaving")).toBe(false);
    runFrames(1, 70);
    expect(root?.classList.contains("is-leaving")).toBe(true);
    expect(openingRoot()).not.toBeNull();

    // O teto rígido de 4,5 s continua valendo para qualquer falha.
    runFrames(4, 70);
    expect(openingRoot()).toBeNull();
    expect(attribute()).toBeNull();
    expect(played()).toBe("1");
  });

  it("does not cut the opening at 5 s when hydration arrives late (1,7 s)", () => {
    setEnvironment({ standalone: true, pathname: "/acesso-pwa" });
    simulateBootstrap();
    const navigate = vi.fn();

    // Script inline na primeira pintura; React só hidrata 1,7 s depois.
    act(() => {
      vi.advanceTimersByTime(1700);
    });
    expect(attribute()).toBe("pending");

    render(<PwaOpening />);
    act(() => {
      navigateWhenPwaOpeningDone("/personal", navigate);
    });
    expect(attribute()).toBe("playing");

    // 66 quadros = 3,3 s após a hidratação = 5,0 s de página: o teto inline dispara
    // aqui, mas o valor já é "playing" e não pode remover a marca.
    runFrames(66);
    expect(openingRoot()).not.toBeNull();
    expect(openingRoot()?.classList.contains("is-leaving")).toBe(true);
    expect(attribute()).toBe("playing");
    expect(played()).toBeNull();
    expect(navigate).not.toHaveBeenCalled();

    runFrames(2);
    expect(openingRoot()).toBeNull();
    expect(attribute()).toBeNull();
    expect(played()).toBe("1");
    expect(navigate).toHaveBeenCalledOnce();
  });

  it("does not cover the login again when hydration arrives after the 5 s inline cap", () => {
    setEnvironment({ standalone: true, pathname: "/acesso-pwa" });
    simulateBootstrap();
    const navigate = vi.fn();

    act(() => {
      vi.advanceTimersByTime(5100);
    });
    expect(attribute()).toBeNull();

    render(<PwaOpening />);

    expect(attribute()).toBeNull();
    expect(openingRoot()).toBeNull();
    expect(played()).toBeNull();
    expect(raf).not.toHaveBeenCalled();
    // Sem abertura ativa, o portão não retém a navegação.
    navigateWhenPwaOpeningDone("/personal", navigate);
    expect(navigate).toHaveBeenCalledOnce();
  });

  it("keeps the vector logo when the approved PNG is not ready yet (slow network)", () => {
    setEnvironment({ standalone: true, pathname: "/acesso-pwa" });
    vi.stubGlobal("Image", PendingLogoImage);
    simulateBootstrap();

    render(<PwaOpening />);

    runFrames(55);
    const scene = document.querySelector(".pwa-opening-scene");
    expect(scene?.innerHTML).toContain("<path");
    expect(scene?.innerHTML).not.toContain("<image");
    expect(scene?.innerHTML).not.toContain("NaN");
    expect(openingRoot()?.classList.contains("is-leaving")).toBe(false);
  });

  it("plays through a StrictMode double effect and only marks played at the end", () => {
    setEnvironment({ standalone: true, pathname: "/acesso-pwa" });
    simulateBootstrap();
    const navigate = vi.fn();

    render(
      <StrictMode>
        <PwaOpening />
      </StrictMode>,
    );
    act(() => {
      navigateWhenPwaOpeningDone("/student", navigate);
    });

    expect(attribute()).toBe("playing");
    expect(openingRoot()).not.toBeNull();
    expect(played()).toBeNull();

    runFrames(68);
    expect(openingRoot()).toBeNull();
    expect(attribute()).toBeNull();
    expect(played()).toBe("1");
    expect(navigate).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith("/student");
  });
});
