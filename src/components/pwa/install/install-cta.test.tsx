// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InstallAppCta } from "./install-cta";
import {
  type BeforeInstallPromptEventLike,
  PWA_INSTALL_GLOBAL,
  readInstallPromptState,
} from "./install-prompt-store";

const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const IPAD_UA =
  "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const IPADOS_MAC_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const WINDOWS_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const MAC_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const WHATSAPP_ANDROID_UA = `${ANDROID_UA} WhatsApp/2.24.25.79 A`;
const INSTAGRAM_IPHONE_UA = `${IPHONE_UA} Instagram 340.0.0.0`;

function setDevice({
  userAgent,
  platform = "",
  maxTouchPoints = 0,
  standalone = false,
  navigatorStandalone = false,
}: {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
  standalone?: boolean;
  navigatorStandalone?: boolean;
}) {
  Object.defineProperty(window.navigator, "userAgent", {
    configurable: true,
    value: userAgent,
  });
  Object.defineProperty(window.navigator, "platform", {
    configurable: true,
    value: platform,
  });
  Object.defineProperty(window.navigator, "maxTouchPoints", {
    configurable: true,
    value: maxTouchPoints,
  });
  Object.defineProperty(window.navigator, "standalone", {
    configurable: true,
    value: navigatorStandalone,
  });
  window.matchMedia = vi.fn((query: string) => ({
    matches: query === "(display-mode: standalone)" ? standalone : false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(() => false),
  })) as unknown as typeof window.matchMedia;
}

function promptEvent(
  overrides: Partial<BeforeInstallPromptEventLike> = {},
): BeforeInstallPromptEventLike {
  return {
    prompt: vi.fn(async () => {}),
    userChoice: Promise.resolve({ outcome: "dismissed" as const }),
    ...overrides,
  };
}

/** Estado que o script inline do layout deixa em window antes do React montar. */
function storeEarlyPrompt(event: BeforeInstallPromptEventLike) {
  (window as Window & { [PWA_INSTALL_GLOBAL]?: unknown })[PWA_INSTALL_GLOBAL] = {
    prompt: event,
    installed: false,
    listeners: [],
  };
}

const installButton = () => screen.queryByRole("button", { name: "Instalar app" });
const dialog = () => screen.queryByRole("dialog");

beforeEach(() => {
  delete (window as Window & { [PWA_INSTALL_GLOBAL]?: unknown })[PWA_INSTALL_GLOBAL];
  document.documentElement.style.overflow = "";
  document.body.style.overflow = "";
});

afterEach(() => {
  cleanup();
  delete (window as Window & { [PWA_INSTALL_GLOBAL]?: unknown })[PWA_INSTALL_GLOBAL];
  for (const heading of document.querySelectorAll("#auth-panel-heading"))
    heading.remove();
});

describe("InstallAppCta visibility", () => {
  it("does not appear on a computer (desktop)", () => {
    setDevice({ userAgent: WINDOWS_UA, platform: "Win32" });
    const { rerender } = render(<InstallAppCta tone="dark" />);
    expect(installButton()).toBeNull();

    setDevice({ userAgent: MAC_UA, platform: "MacIntel", maxTouchPoints: 0 });
    rerender(<InstallAppCta tone="light" />);
    expect(installButton()).toBeNull();
  });

  it("does not appear when opened as an installed app (display-mode standalone)", () => {
    setDevice({ userAgent: ANDROID_UA, standalone: true });
    render(<InstallAppCta tone="dark" />);
    expect(installButton()).toBeNull();
  });

  it("does not appear on iOS when navigator.standalone is true", () => {
    setDevice({ userAgent: IPHONE_UA, navigatorStandalone: true });
    render(<InstallAppCta tone="dark" />);
    expect(installButton()).toBeNull();
  });

  it("appears on mobile and tablet and disappears after appinstalled", () => {
    setDevice({ userAgent: ANDROID_UA });
    render(<InstallAppCta tone="dark" />);
    expect(installButton()).not.toBeNull();

    fireEvent.click(installButton() as HTMLElement);
    expect(dialog()).not.toBeNull();

    act(() => {
      window.dispatchEvent(new Event("appinstalled"));
    });

    expect(installButton()).toBeNull();
    expect(dialog()).toBeNull();
    expect(document.body.style.overflow).toBe("");
  });
});

describe("Android with beforeinstallprompt", () => {
  it("uses the event captured before mount once, then falls back to the Android steps", async () => {
    setDevice({ userAgent: ANDROID_UA });
    const early = promptEvent();
    storeEarlyPrompt(early);

    render(<InstallAppCta tone="dark" />);
    const trigger = installButton() as HTMLElement;
    expect(trigger).not.toHaveAttribute("aria-haspopup");

    await act(async () => {
      fireEvent.click(trigger);
    });

    expect(early.prompt).toHaveBeenCalledOnce();
    expect(dialog()).toBeNull();
    expect(readInstallPromptState()).toEqual({ hasPrompt: false, installed: false });

    // O evento é de uso único: o próximo toque mostra o passo a passo do Android.
    fireEvent.click(trigger);
    const sheet = screen.getByRole("dialog", { name: "Instalar no Android" });
    expect(within(sheet).getByText(/menu ⋮/)).toBeVisible();
    expect(
      within(sheet).getByText(/Instalar app.*Adicionar à tela inicial/),
    ).toBeVisible();
    expect(early.prompt).toHaveBeenCalledOnce();
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
  });

  it("falls back to the Android steps when the prompt is rejected", async () => {
    setDevice({ userAgent: ANDROID_UA });
    const failing = promptEvent({
      prompt: vi.fn(async () => {
        throw new Error("not allowed");
      }),
    });
    storeEarlyPrompt(failing);

    render(<InstallAppCta tone="light" />);
    await act(async () => {
      fireEvent.click(installButton() as HTMLElement);
    });

    expect(failing.prompt).toHaveBeenCalledOnce();
    expect(screen.getByRole("dialog", { name: "Instalar no Android" })).toBeVisible();
  });

  it("blocks extra taps while prompt() and userChoice are pending, then opens the steps after refusal", async () => {
    setDevice({ userAgent: ANDROID_UA });
    let resolvePrompt!: () => void;
    let resolveChoice!: (choice: { outcome: "accepted" | "dismissed" }) => void;
    const early = promptEvent({
      prompt: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolvePrompt = resolve;
          }),
      ),
      userChoice: new Promise<{ outcome: "accepted" | "dismissed" }>((resolve) => {
        resolveChoice = resolve;
      }),
    });
    storeEarlyPrompt(early);
    render(<InstallAppCta tone="dark" />);
    const trigger = installButton() as HTMLElement;

    // 1º toque: pedido nativo aberto (prompt() ainda pendente).
    await act(async () => {
      fireEvent.click(trigger);
    });
    expect(early.prompt).toHaveBeenCalledOnce();
    expect(dialog()).toBeNull();

    // 2º toque com prompt() pendente: não abre a folha atrás do diálogo.
    await act(async () => {
      fireEvent.click(trigger);
    });
    expect(early.prompt).toHaveBeenCalledOnce();
    expect(dialog()).toBeNull();

    // prompt() resolveu, mas userChoice ainda está pendente: a trava continua.
    await act(async () => {
      resolvePrompt();
    });
    await act(async () => {
      fireEvent.click(trigger);
    });
    expect(dialog()).toBeNull();

    // Recusa: a trava solta e o próximo toque abre o passo a passo do Android.
    await act(async () => {
      resolveChoice({ outcome: "dismissed" });
    });
    expect(dialog()).toBeNull();
    await act(async () => {
      fireEvent.click(trigger);
    });
    const sheet = screen.getByRole("dialog", { name: "Instalar no Android" });
    expect(sheet).toBeVisible();
    expect(early.prompt).toHaveBeenCalledOnce();
  });

  it("releases the lock after a prompt error so the Android sheet can be reopened", async () => {
    setDevice({ userAgent: ANDROID_UA });
    const failing = promptEvent({
      prompt: vi.fn(async () => {
        throw new Error("not allowed");
      }),
    });
    storeEarlyPrompt(failing);
    render(<InstallAppCta tone="light" />);
    const trigger = installButton() as HTMLElement;

    await act(async () => {
      fireEvent.click(trigger);
    });
    const sheet = screen.getByRole("dialog", { name: "Instalar no Android" });
    expect(sheet).toBeVisible();

    // Fecha a folha e toca de novo: a trava foi solta no erro.
    fireEvent.click(
      within(sheet).getAllByRole("button", { name: "Fechar" }).at(-1) as HTMLElement,
    );
    expect(dialog()).toBeNull();
    await act(async () => {
      fireEvent.click(trigger);
    });
    expect(screen.getByRole("dialog", { name: "Instalar no Android" })).toBeVisible();
    expect(failing.prompt).toHaveBeenCalledOnce();
  });
});

describe("Android without the event", () => {
  it("opens the menu ⋮ / Instalar app / Adicionar à tela inicial steps", () => {
    setDevice({ userAgent: ANDROID_UA });
    render(<InstallAppCta tone="dark" />);
    const trigger = installButton() as HTMLElement;
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");

    fireEvent.click(trigger);

    const sheet = screen.getByRole("dialog", { name: "Instalar no Android" });
    expect(within(sheet).getByText(/Toque no menu ⋮ do navegador/)).toBeVisible();
    expect(
      within(sheet).getByText(/“Instalar app” ou “Adicionar à tela inicial”/),
    ).toBeVisible();
  });
});

describe("iPhone and iPad", () => {
  it("shows the Share → Add to Home Screen steps on iPhone", () => {
    setDevice({ userAgent: IPHONE_UA });
    render(<InstallAppCta tone="light" />);

    fireEvent.click(installButton() as HTMLElement);

    const sheet = screen.getByRole("dialog", {
      name: "Instalar no iPhone ou iPad",
    });
    expect(
      within(sheet).getByText(
        "Pelo botão Compartilhar do navegador você adiciona o Sulco FitApp à Tela de Início.",
      ),
    ).toBeVisible();
    expect(within(sheet).getByText(/toque em Compartilhar/i)).toBeVisible();
    expect(within(sheet).getByText(/Adicionar à Tela de Início/)).toBeVisible();
  });

  it("shows the iOS steps on iPad (including iPadOS identifying as Mac)", () => {
    setDevice({ userAgent: IPAD_UA });
    render(<InstallAppCta tone="dark" />);
    fireEvent.click(installButton() as HTMLElement);
    expect(
      screen.getByRole("dialog", { name: "Instalar no iPhone ou iPad" }),
    ).toBeVisible();
    cleanup();

    setDevice({
      userAgent: IPADOS_MAC_UA,
      platform: "MacIntel",
      maxTouchPoints: 5,
    });
    render(<InstallAppCta tone="dark" />);
    fireEvent.click(installButton() as HTMLElement);
    expect(
      screen.getByRole("dialog", { name: "Instalar no iPhone ou iPad" }),
    ).toBeVisible();
  });
});

describe("in-app browser", () => {
  it("tells Android users of WhatsApp/Instagram to open in the browser", () => {
    setDevice({ userAgent: WHATSAPP_ANDROID_UA });
    const ignored = promptEvent();
    storeEarlyPrompt(ignored);
    render(<InstallAppCta tone="dark" />);

    fireEvent.click(installButton() as HTMLElement);

    const sheet = screen.getByRole("dialog", { name: "Abra no navegador para instalar" });
    expect(within(sheet).getByText(/Abrir no Chrome/)).toBeVisible();
    expect(within(sheet).queryByText(/Instalar no Android/)).toBeNull();
    expect(ignored.prompt).not.toHaveBeenCalled();
  });

  it("tells iPhone users of Instagram to open in Safari", () => {
    setDevice({ userAgent: INSTAGRAM_IPHONE_UA });
    render(<InstallAppCta tone="light" />);

    fireEvent.click(installButton() as HTMLElement);

    const sheet = screen.getByRole("dialog", { name: "Abra no navegador para instalar" });
    expect(within(sheet).getByText(/Abrir no Safari/)).toBeVisible();
  });
});

describe("install sheet interaction", () => {
  it("closes on the button, outside tap and Escape without leaking the tap behind", () => {
    setDevice({ userAgent: ANDROID_UA });
    const behind = document.createElement("button");
    behind.textContent = "Atrás";
    const behindClick = vi.fn();
    behind.addEventListener("click", behindClick);
    document.body.appendChild(behind);

    render(<InstallAppCta tone="dark" />);
    const trigger = installButton() as HTMLElement;

    // Instrumenta o focus() do botão para registrar se ele ainda estava dentro de
    // [inert] no instante da chamada (o jsdom não implementa o bloqueio do inert).
    const focusLog: boolean[] = [];
    const originalFocus = trigger.focus.bind(trigger);
    trigger.focus = vi.fn(() => {
      focusLog.push(trigger.closest("[inert]") === null);
      originalFocus();
    });

    function expectFocusedOnlyAfterInertRemoved() {
      expect(dialog()).toBeNull();
      expect(trigger).toHaveFocus();
      expect(focusLog.length).toBeGreaterThan(0);
      expect(focusLog.every(Boolean)).toBe(true);
      expect(trigger.closest("[inert]")).toBeNull();
    }

    // Fecha pelo botão do rodapé.
    fireEvent.click(trigger);
    const sheet = screen.getByRole("dialog", { name: "Instalar no Android" });
    expect(document.documentElement.style.overflow).toBe("hidden");
    expect(behind).toHaveAttribute("inert");
    // Enquanto a folha está aberta, o botão está dentro de um ancestral inerte.
    expect(trigger.closest("[inert]")).not.toBeNull();
    fireEvent.click(
      within(sheet).getAllByRole("button", { name: "Fechar" }).at(-1) as HTMLElement,
    );
    expectFocusedOnlyAfterInertRemoved();
    expect(document.documentElement.style.overflow).toBe("");
    expect(behind).not.toHaveAttribute("inert");

    // Fecha pelo X do cabeçalho.
    focusLog.length = 0;
    fireEvent.click(trigger);
    fireEvent.click(
      within(screen.getByRole("dialog")).getAllByRole("button", { name: "Fechar" })[0],
    );
    expectFocusedOnlyAfterInertRemoved();
    expect(behindClick).not.toHaveBeenCalled();

    // Fecha tocando fora (overlay) — o toque não chega ao elemento atrás.
    focusLog.length = 0;
    fireEvent.click(trigger);
    const overlay = document.querySelector<HTMLElement>("[data-install-sheet-overlay]");
    expect(overlay).not.toBeNull();
    fireEvent.pointerDown(overlay as HTMLElement);
    fireEvent.click(overlay as HTMLElement);
    expectFocusedOnlyAfterInertRemoved();
    expect(behindClick).not.toHaveBeenCalled();

    // Fecha com Escape devolvendo o foco ao botão.
    focusLog.length = 0;
    fireEvent.click(trigger);
    expect(dialog()).not.toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expectFocusedOnlyAfterInertRemoved();

    behind.remove();
  });
});

describe("appinstalled with focus and live announcement", () => {
  function appendAccessHeading() {
    const heading = document.createElement("h1");
    heading.id = "auth-panel-heading";
    heading.tabIndex = -1;
    heading.textContent = "Acesso";
    document.body.appendChild(heading);
    return heading;
  }

  // Registra o estado do DOM no instante exato em que o heading recebe o focus().
  function spyHeadingFocus(heading: HTMLElement) {
    const calls: Array<{
      buttonConnected: boolean;
      headingInert: boolean;
      sheetGone: boolean;
    }> = [];
    const original = heading.focus.bind(heading);
    const spy = vi.fn(() => {
      calls.push({
        buttonConnected:
          document.querySelector(".auth-install-trigger")?.isConnected === true,
        headingInert: heading.closest("[inert]") !== null,
        sheetGone: document.querySelector("[data-install-sheet]") === null,
      });
      original();
    });
    heading.focus = spy;
    return { calls, spy };
  }

  it("moves focus to the access heading before the CTA leaves the DOM", () => {
    setDevice({ userAgent: ANDROID_UA });
    const heading = appendAccessHeading();
    const { calls, spy } = spyHeadingFocus(heading);
    render(<InstallAppCta tone="dark" />);
    const trigger = installButton() as HTMLElement;
    trigger.focus();
    expect(trigger).toHaveFocus();
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent("");

    act(() => {
      window.dispatchEvent(new Event("appinstalled"));
    });

    // No instante do focus() o botão do CTA ainda estava conectado no DOM.
    expect(spy).toHaveBeenCalledOnce();
    expect(calls).toEqual([
      { buttonConnected: true, headingInert: false, sheetGone: true },
    ]);
    // Depois do flush o CTA desmonta, o anúncio permanece e o foco ficou no heading.
    expect(trigger.isConnected).toBe(false);
    expect(installButton()).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Sulco FitApp instalado.");
    expect(document.activeElement).toBe(heading);
    expect(heading).toHaveFocus();
    expect(document.activeElement).not.toBe(document.body);
    heading.remove();
  });

  it("does not steal focus when appinstalled fires with focus outside the CTA", () => {
    setDevice({ userAgent: ANDROID_UA });
    const heading = appendAccessHeading();
    render(<InstallAppCta tone="dark" />);
    expect(installButton()).not.toBeNull();
    heading.focus();
    expect(heading).toHaveFocus();
    // O espião entra depois do foco inicial: só conta chamadas feitas pelo appinstalled.
    const { spy } = spyHeadingFocus(heading);

    act(() => {
      window.dispatchEvent(new Event("appinstalled"));
    });

    expect(spy).not.toHaveBeenCalled();
    expect(installButton()).toBeNull();
    expect(heading).toHaveFocus();
    expect(document.activeElement).toBe(heading);
    expect(screen.getByRole("status")).toHaveTextContent("Sulco FitApp instalado.");
    heading.remove();
  });

  it("moves focus from the open sheet to the heading after inert is gone and before the CTA unmounts", () => {
    setDevice({ userAgent: ANDROID_UA });
    const heading = appendAccessHeading();
    const { calls, spy } = spyHeadingFocus(heading);
    render(<InstallAppCta tone="dark" />);
    fireEvent.click(installButton() as HTMLElement);
    const sheet = screen.getByRole("dialog", { name: "Instalar no Android" });
    expect(sheet.contains(document.activeElement)).toBe(true);
    // Com a folha aberta, o heading está no fundo inerte.
    expect(heading.closest("[inert]")).not.toBeNull();

    act(() => {
      window.dispatchEvent(new Event("appinstalled"));
    });

    expect(spy).toHaveBeenCalledOnce();
    expect(calls).toEqual([
      { buttonConnected: true, headingInert: false, sheetGone: true },
    ]);
    expect(dialog()).toBeNull();
    expect(installButton()).toBeNull();
    expect(heading.closest("[inert]")).toBeNull();
    expect(document.activeElement).toBe(heading);
    expect(screen.getByRole("status")).toHaveTextContent("Sulco FitApp instalado.");
    heading.remove();
  });
});
