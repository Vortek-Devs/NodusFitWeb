// @vitest-environment jsdom
import { createContext, Script } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type BeforeInstallPromptEventLike,
  captureInstallPrompt,
  consumeInstallPrompt,
  markPwaInstalled,
  PWA_INSTALL_CAPTURE_SCRIPT,
  PWA_INSTALL_GLOBAL,
  readInstallPromptState,
  subscribeInstallPrompt,
} from "./install-prompt-store";

type InstallWindow = Window & { [PWA_INSTALL_GLOBAL]?: unknown };

afterEach(() => {
  delete (window as InstallWindow)[PWA_INSTALL_GLOBAL];
});

const promptEvent = (overrides: Partial<BeforeInstallPromptEventLike> = {}) =>
  ({
    prompt: vi.fn(async () => {}),
    userChoice: Promise.resolve({ outcome: "dismissed" as const }),
    ...overrides,
  }) satisfies BeforeInstallPromptEventLike;

describe("install prompt store", () => {
  it("captures, notifies and consumes the event only once", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeInstallPrompt(listener);
    const event = promptEvent();

    expect(readInstallPromptState()).toEqual({ hasPrompt: false, installed: false });
    captureInstallPrompt(event);
    expect(readInstallPromptState()).toEqual({ hasPrompt: true, installed: false });
    expect(listener).toHaveBeenLastCalledWith({ hasPrompt: true, installed: false });

    expect(consumeInstallPrompt()).toBe(event);
    expect(readInstallPromptState()).toEqual({ hasPrompt: false, installed: false });
    expect(consumeInstallPrompt()).toBeNull();
    expect(listener).toHaveBeenLastCalledWith({ hasPrompt: false, installed: false });

    unsubscribe();
    listener.mockClear();
    captureInstallPrompt(promptEvent());
    expect(listener).not.toHaveBeenCalled();
  });

  it("marks the app installed, clears any prompt and ignores late events", () => {
    const listener = vi.fn();
    subscribeInstallPrompt(listener);
    captureInstallPrompt(promptEvent());

    markPwaInstalled();
    expect(readInstallPromptState()).toEqual({ hasPrompt: false, installed: true });
    expect(listener).toHaveBeenLastCalledWith({ hasPrompt: false, installed: true });

    captureInstallPrompt(promptEvent());
    expect(readInstallPromptState()).toEqual({ hasPrompt: false, installed: true });
  });
});

describe("inline capture script", () => {
  function runScript(pathname: string) {
    const handlers = new Map<string, (event: unknown) => void>();
    const fakeWindow = {
      addEventListener: vi.fn((type: string, handler: (event: unknown) => void) => {
        handlers.set(type, handler);
      }),
    };
    // O objeto location é o mesmo do contexto: mudar pathname simula a navegação
    // interna (client-side) sem recarregar o script inline.
    const location = { pathname };
    const context = createContext({
      window: fakeWindow,
      location,
    });
    new Script(PWA_INSTALL_CAPTURE_SCRIPT).runInContext(context);
    return { fakeWindow, handlers, location };
  }

  it("only installs listeners on /acesso and /acesso-pwa", () => {
    const elsewhere = runScript("/");
    expect(elsewhere.fakeWindow.addEventListener).not.toHaveBeenCalled();
    for (const pathname of ["/acesso", "/acesso-pwa", "/acesso-pwa/"]) {
      const page = runScript(pathname);
      expect(page.fakeWindow.addEventListener).toHaveBeenCalledWith(
        "beforeinstallprompt",
        expect.any(Function),
      );
      expect(page.fakeWindow.addEventListener).toHaveBeenCalledWith(
        "appinstalled",
        expect.any(Function),
      );
    }
  });

  it("prevents the default prompt, stores the event early and reacts to appinstalled", () => {
    const { fakeWindow, handlers } = runScript("/acesso");
    const early = promptEvent();
    const preventDefault = vi.fn();
    handlers.get("beforeinstallprompt")?.({ preventDefault, ...early });

    expect(preventDefault).toHaveBeenCalledOnce();
    const store = (fakeWindow as Record<string, unknown>)[PWA_INSTALL_GLOBAL] as {
      prompt: unknown;
      installed: boolean;
    };
    expect(store.prompt).toBeDefined();
    expect(store.installed).toBe(false);

    handlers.get("appinstalled")?.({});
    expect(store.prompt).toBeNull();
    expect(store.installed).toBe(true);
  });

  it("stops suppressing and storing the prompt after navigating away from /acesso", () => {
    const { fakeWindow, handlers, location } = runScript("/acesso");
    const store = (fakeWindow as Record<string, unknown>)[PWA_INSTALL_GLOBAL] as {
      prompt: unknown;
      installed: boolean;
    };

    // Abriu em /acesso, mas navegou por dentro para outra rota antes do evento.
    location.pathname = "/";
    const preventDefault = vi.fn();
    const event = promptEvent();
    handlers.get("beforeinstallprompt")?.({ preventDefault, ...event });

    expect(preventDefault).not.toHaveBeenCalled();
    expect(store.prompt).toBeNull();

    // appinstalled continua valendo em qualquer rota.
    handlers.get("appinstalled")?.({});
    expect(store.installed).toBe(true);
  });

  it("keeps suppressing and storing the prompt while still on /acesso", () => {
    const { fakeWindow, handlers, location } = runScript("/acesso");
    const store = (fakeWindow as Record<string, unknown>)[PWA_INSTALL_GLOBAL] as {
      prompt: unknown;
      installed: boolean;
    };

    location.pathname = "/acesso/";
    const preventDefault = vi.fn();
    const event = promptEvent();
    handlers.get("beforeinstallprompt")?.({ preventDefault, ...event });

    expect(preventDefault).toHaveBeenCalledOnce();
    expect((store.prompt as BeforeInstallPromptEventLike).prompt).toBe(event.prompt);
    expect(store.installed).toBe(false);
  });

  it("also captures on /acesso-pwa and stops when navigating away from it", () => {
    const { fakeWindow, handlers, location } = runScript("/acesso-pwa");
    const store = (fakeWindow as Record<string, unknown>)[PWA_INSTALL_GLOBAL] as {
      prompt: unknown;
      installed: boolean;
    };

    const firstPrevent = vi.fn();
    const first = promptEvent();
    handlers.get("beforeinstallprompt")?.({ preventDefault: firstPrevent, ...first });
    expect(firstPrevent).toHaveBeenCalledOnce();
    expect(store.prompt).toBeDefined();

    location.pathname = "/personal";
    const secondPrevent = vi.fn();
    const second = promptEvent();
    handlers.get("beforeinstallprompt")?.({ preventDefault: secondPrevent, ...second });
    expect(secondPrevent).not.toHaveBeenCalled();
    expect((store.prompt as BeforeInstallPromptEventLike).prompt).toBe(first.prompt);
  });
});
