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
  it("shows the notice when updatefound installs a new worker with an existing controller", async () => {
    const registration = createRegistration();
    createContainer(registration, { controller: {} });
    await renderNotice();
    expect(screen.queryByRole("status")).toBeNull();

    const worker = createWorker("installing");
    registration.installing = worker;
    await act(async () => {
      registration.dispatchEvent(new Event("updatefound"));
    });
    // Ainda instalando: não avisa antes de "installed".
    expect(screen.queryByRole("status")).toBeNull();

    await act(async () => {
      worker.state = "installed";
      worker.dispatchEvent(new Event("statechange"));
    });

    const notice = screen.getByRole("status");
    expect(notice).toHaveTextContent("Nova versão disponível");
    expect(notice).toHaveAttribute("aria-live", "polite");
    expect(screen.getByRole("button", { name: "Atualizar" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Depois" })).toBeVisible();
  });

  it("shows the notice when a waiting worker is already registered on load", async () => {
    const registration = createRegistration();
    registration.waiting = createWorker("installed");
    createContainer(registration, { controller: {} });
    await renderNotice();

    expect(await screen.findByRole("status")).toHaveTextContent("Nova versão disponível");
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

    expect(screen.queryByRole("status")).toBeNull();
    expect(mocks.reloadPage).not.toHaveBeenCalled();
  });

  it("sends SKIP_WAITING on Atualizar and reloads once on controllerchange", async () => {
    const registration = createRegistration();
    const worker = createWorker("installed");
    registration.waiting = worker;
    const container = createContainer(registration, { controller: {} });
    await renderNotice();
    await screen.findByRole("status");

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

  it("dismisses with Depois and never reloads", async () => {
    const registration = createRegistration();
    const worker = createWorker("installed");
    registration.waiting = worker;
    const container = createContainer(registration, { controller: {} });
    await renderNotice();
    await screen.findByRole("status");

    fireEvent.click(screen.getByRole("button", { name: "Depois" }));
    expect(screen.queryByRole("status")).toBeNull();
    expect(worker.postMessage).not.toHaveBeenCalled();

    await act(async () => {
      container.dispatchEvent(new Event("controllerchange"));
    });
    expect(mocks.reloadPage).not.toHaveBeenCalled();
  });

  it("never reloads on its own when controllerchange arrives without consent", async () => {
    const registration = createRegistration();
    const worker = createWorker("installed");
    registration.waiting = worker;
    const container = createContainer(registration, { controller: {} });
    await renderNotice();
    await screen.findByRole("status");

    await act(async () => {
      container.dispatchEvent(new Event("controllerchange"));
    });

    expect(worker.postMessage).not.toHaveBeenCalled();
    expect(mocks.reloadPage).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toBeVisible();
  });

  it("hides while an editable field is focused and returns after blur", async () => {
    const registration = createRegistration();
    registration.waiting = createWorker("installed");
    createContainer(registration, { controller: {} });
    await renderNotice();
    await screen.findByRole("status");

    const input = document.createElement("input");
    document.body.appendChild(input);
    fireEvent.focusIn(input);
    expect(screen.getByRole("status")).toHaveAttribute("data-editing", "true");
    fireEvent.focusOut(input);
    expect(screen.getByRole("status")).not.toHaveAttribute("data-editing");
    input.remove();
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

  it("respects the PWA opening and the student light theme in CSS", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toContain("html[data-pwa-opening] .pwa-update-notice {");
    expect(css).toContain("html:has(.student-theme) .pwa-update-notice {");
    expect(css).toContain('.pwa-update-notice[data-editing="true"] {');
  });
});
