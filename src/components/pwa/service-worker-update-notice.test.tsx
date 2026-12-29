// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ reloadPage: vi.fn() }));
vi.mock("./service-worker-update", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./service-worker-update")>();
  return { ...actual, reloadPage: mocks.reloadPage };
});

import { ServiceWorkerUpdateNotice } from "./service-worker-update-notice";
import { setUpdateNoticeOverlayOpen } from "./update-notice-overlay";

type FakeWorker = EventTarget & {
  state: ServiceWorkerState;
  postMessage: ReturnType<typeof vi.fn>;
};
type FakeRegistration = EventTarget & {
  waiting: FakeWorker | null;
  installing: FakeWorker | null;
  active: FakeWorker | null;
  update: ReturnType<typeof vi.fn>;
};
type FakeContainer = EventTarget & {
  controller: object | null;
  ready: Promise<FakeRegistration>;
};

function createWorker(state: ServiceWorkerState = "installing"): FakeWorker {
  const worker = new EventTarget() as FakeWorker;
  worker.state = state;
  worker.postMessage = vi.fn();
  return worker;
}

function createRegistration(): FakeRegistration {
  const registration = new EventTarget() as FakeRegistration;
  registration.waiting = null;
  registration.installing = null;
  registration.active = null;
  registration.update = vi.fn(async () => registration);
  return registration;
}

function createContainer(
  registration: FakeRegistration,
  options: { controller?: object | null } = {},
): FakeContainer {
  const container = new EventTarget() as FakeContainer;
  container.controller = options.controller ?? null;
  container.ready = Promise.resolve(registration);
  Object.defineProperty(window.navigator, "serviceWorker", {
    configurable: true,
    value: container,
  });
  return container;
}

const originalIsSecureContext = Object.getOwnPropertyDescriptor(
  window,
  "isSecureContext",
);

async function flushReady() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function renderNotice() {
  const view = render(<ServiceWorkerUpdateNotice />);
  await flushReady();
  return view;
}

function statusRegion() {
  return screen.getByRole("status");
}

function expectNoticeHidden() {
  expect(statusRegion()).toHaveClass("pwa-update-notice-idle");
  expect(statusRegion()).toBeEmptyDOMElement();
  expect(screen.queryByRole("button", { name: "Atualizar" })).toBeNull();
}

function expectNoticeShown() {
  expect(statusRegion()).not.toHaveClass("pwa-update-notice-idle");
  expect(statusRegion()).toHaveTextContent("Nova versão disponível");
  expect(statusRegion()).toHaveTextContent("Salve o que estiver preenchendo antes.");
  expect(screen.getByRole("button", { name: "Atualizar" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Depois" })).toBeVisible();
}

async function showWaitingWorker(
  registration: FakeRegistration,
  state: ServiceWorkerState = "installed",
) {
  const worker = createWorker(state);
  registration.waiting = worker;
  await renderNotice();
  await screen.findByText("Nova versão disponível");
  return worker;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NODE_ENV", "production");
  Object.defineProperty(window, "isSecureContext", {
    configurable: true,
    value: true,
  });
});

afterEach(() => {
  cleanup();
  setUpdateNoticeOverlayOpen("test-overlay", false);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, "visibilityState");
  Reflect.deleteProperty(window.navigator, "serviceWorker");
  if (originalIsSecureContext) {
    Object.defineProperty(window, "isSecureContext", originalIsSecureContext);
  } else {
    Reflect.deleteProperty(window, "isSecureContext");
  }
});

describe("ServiceWorkerUpdateNotice", () => {
  it("keeps the status live region mounted empty until an update exists", async () => {
    const registration = createRegistration();
    createContainer(registration, { controller: {} });
    await renderNotice();

    expect(statusRegion()).toHaveAttribute("aria-live", "polite");
    expect(statusRegion()).toHaveAttribute("aria-atomic", "true");
    expectNoticeHidden();
  });

  it("shows the notice when updatefound installs a new worker with an existing controller", async () => {
    const registration = createRegistration();
    createContainer(registration, { controller: {} });
    await renderNotice();
    expectNoticeHidden();

    const worker = createWorker("installing");
    registration.installing = worker;
    await act(async () => {
      registration.dispatchEvent(new Event("updatefound"));
    });
    // Ainda instalando: não avisa antes de "installed".
    expectNoticeHidden();

    await act(async () => {
      worker.state = "installed";
      worker.dispatchEvent(new Event("statechange"));
    });

    expectNoticeShown();
  });

  it("shows the notice when a waiting worker is already registered on load", async () => {
    const registration = createRegistration();
    createContainer(registration, { controller: {} });
    await showWaitingWorker(registration);
    expectNoticeShown();
  });

  it("does not show the notice on the first install (no controller)", async () => {
    const registration = createRegistration();
    createContainer(registration, { controller: null });
    await renderNotice();

    const worker = createWorker("installing");
    registration.installing = worker;
    await act(async () => {
      registration.dispatchEvent(new Event("updatefound"));
    });
    await act(async () => {
      worker.state = "installed";
      worker.dispatchEvent(new Event("statechange"));
    });

    expectNoticeHidden();
    expect(mocks.reloadPage).not.toHaveBeenCalled();
  });

  it("sends SKIP_WAITING on Atualizar and reloads once on controllerchange", async () => {
    const registration = createRegistration();
    const container = createContainer(registration, { controller: {} });
    const worker = await showWaitingWorker(registration);
    expectNoticeShown();

    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));

    expect(worker.postMessage).toHaveBeenCalledOnce();
    expect(worker.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(screen.getByRole("button", { name: "Atualizando..." })).toBeDisabled();
    expect(mocks.reloadPage).not.toHaveBeenCalled();

    await act(async () => {
      container.dispatchEvent(new Event("controllerchange"));
    });
    expect(mocks.reloadPage).toHaveBeenCalledOnce();

    // Uma única recarga mesmo se controllerchange repetir.
    await act(async () => {
      container.dispatchEvent(new Event("controllerchange"));
    });
    expect(mocks.reloadPage).toHaveBeenCalledOnce();
  });

  it("reloads instead of hanging in Atualizando when another window already activated the worker", async () => {
    const registration = createRegistration();
    createContainer(registration, { controller: {} });
    const worker = await showWaitingWorker(registration);

    // Outra janela aplicou a atualização: o worker aqui já está activated.
    await act(async () => {
      worker.state = "activated";
      worker.dispatchEvent(new Event("statechange"));
    });
    expect(mocks.reloadPage).not.toHaveBeenCalled();
    expectNoticeShown();

    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));

    expect(worker.postMessage).not.toHaveBeenCalled();
    expect(mocks.reloadPage).toHaveBeenCalledOnce();
    // Não fica preso em "Atualizando...".
    expect(screen.getByRole("button", { name: "Atualizar" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Atualizando..." })).toBeNull();
  });

  it("reloads once when the worker becomes activated after the click before controllerchange", async () => {
    const registration = createRegistration();
    const container = createContainer(registration, { controller: {} });
    const worker = await showWaitingWorker(registration);

    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    expect(worker.postMessage).toHaveBeenCalledOnce();
    expect(mocks.reloadPage).not.toHaveBeenCalled();

    await act(async () => {
      worker.state = "activated";
      worker.dispatchEvent(new Event("statechange"));
    });
    expect(mocks.reloadPage).toHaveBeenCalledOnce();

    // controllerchange tardio não recarrega de novo.
    await act(async () => {
      container.dispatchEvent(new Event("controllerchange"));
    });
    expect(mocks.reloadPage).toHaveBeenCalledOnce();
  });

  it("reloads once when the worker becomes redundant after the click", async () => {
    const registration = createRegistration();
    const container = createContainer(registration, { controller: {} });
    const worker = await showWaitingWorker(registration);

    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    await act(async () => {
      worker.state = "redundant";
      worker.dispatchEvent(new Event("statechange"));
    });

    expect(mocks.reloadPage).toHaveBeenCalledOnce();
    await act(async () => {
      container.dispatchEvent(new Event("controllerchange"));
    });
    expect(mocks.reloadPage).toHaveBeenCalledOnce();
  });

  it("hides the notice when the waiting worker becomes redundant before any click", async () => {
    const registration = createRegistration();
    createContainer(registration, { controller: {} });
    const worker = await showWaitingWorker(registration);

    await act(async () => {
      worker.state = "redundant";
      worker.dispatchEvent(new Event("statechange"));
    });

    expectNoticeHidden();
    expect(mocks.reloadPage).not.toHaveBeenCalled();
  });

  it("dismisses with Depois and never reloads", async () => {
    const registration = createRegistration();
    const container = createContainer(registration, { controller: {} });
    const worker = await showWaitingWorker(registration);

    fireEvent.click(screen.getByRole("button", { name: "Depois" }));
    expectNoticeHidden();
    expect(worker.postMessage).not.toHaveBeenCalled();

    await act(async () => {
      container.dispatchEvent(new Event("controllerchange"));
    });
    expect(mocks.reloadPage).not.toHaveBeenCalled();
  });

  it("shows the notice again when a newer worker appears after Depois", async () => {
    const registration = createRegistration();
    createContainer(registration, { controller: {} });
    await showWaitingWorker(registration);
    fireEvent.click(screen.getByRole("button", { name: "Depois" }));
    expectNoticeHidden();

    const newer = createWorker("installing");
    registration.installing = newer;
    await act(async () => {
      registration.dispatchEvent(new Event("updatefound"));
    });
    await act(async () => {
      newer.state = "installed";
      newer.dispatchEvent(new Event("statechange"));
    });

    expectNoticeShown();
  });

  it("never reloads on its own when controllerchange arrives without consent", async () => {
    const registration = createRegistration();
    const container = createContainer(registration, { controller: {} });
    const worker = await showWaitingWorker(registration);

    await act(async () => {
      container.dispatchEvent(new Event("controllerchange"));
    });

    expect(worker.postMessage).not.toHaveBeenCalled();
    expect(mocks.reloadPage).not.toHaveBeenCalled();
    expectNoticeShown();
  });

  it("checks registration.update on focus/visibility with throttle and skips hidden pages", async () => {
    let now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const registration = createRegistration();
    createContainer(registration, { controller: {} });
    await renderNotice();

    // Logo após a carga (a navegação já checou): foco não dispara update.
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(registration.update).not.toHaveBeenCalled();

    // Passado o throttle, foco/visibilidade dispara uma checagem só.
    now += 60_000;
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(registration.update).toHaveBeenCalledOnce();

    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(registration.update).toHaveBeenCalledOnce();

    // Página escondida não checa mesmo depois do throttle.
    now += 60_000;
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("focus"));
    });
    expect(registration.update).toHaveBeenCalledOnce();
  });

  it("hides visually over open Personal overlays and returns when they close", async () => {
    const registration = createRegistration();
    createContainer(registration, { controller: {} });
    await showWaitingWorker(registration);

    expect(statusRegion()).not.toHaveClass("pwa-update-notice-suppressed");
    act(() => {
      setUpdateNoticeOverlayOpen("test-overlay", true);
    });
    expect(statusRegion()).toHaveClass("pwa-update-notice-suppressed");
    expect(statusRegion()).not.toHaveClass("pwa-update-notice-idle");
    expect(statusRegion()).toHaveTextContent("Nova versão disponível");

    act(() => {
      setUpdateNoticeOverlayOpen("test-overlay", false);
    });
    expect(statusRegion()).not.toHaveClass("pwa-update-notice-suppressed");
    expect(screen.getByRole("button", { name: "Atualizar" })).toBeVisible();
  });

  it("respects the PWA opening, focused fields and the student light theme in CSS", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toContain("html[data-pwa-opening] .pwa-update-notice {");
    expect(css).toContain("html:has(.student-theme) .pwa-update-notice {");
    // Campo focado usa máscara visual: a região viva continua no DOM e anunciável.
    // Cobre input sem type e type=date, excluindo apenas checkbox/radio/range/botões/arquivo.
    const compactCss = css.replace(/\s+/g, " ");
    expect(compactCss).toContain(
      'input:not( [type="checkbox"], [type="radio"], [type="range"], [type="button"], [type="submit"], [type="file"] ):focus',
    );
    expect(compactCss).toContain(
      '[contenteditable="true"]:focus ) .pwa-update-notice { opacity: 0; pointer-events: none; }',
    );
    expect(compactCss).not.toMatch(
      /body:has\( input:not\([\s\S]*?\[contenteditable="true"\]:focus \) \.pwa-update-notice \{ display: none;/,
    );
    expect(css).toContain(".pwa-update-notice-suppressed {");
    expect(css).toContain(".pwa-update-notice-idle {");
  });
});
