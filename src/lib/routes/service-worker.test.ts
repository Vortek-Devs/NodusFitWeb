import { readFileSync } from "node:fs";
import { createContext, Script } from "node:vm";
import { describe, expect, it, vi } from "vitest";

type SwEvent = {
  request?: { method: string; url: string };
  respondWith?: (response: Promise<unknown>) => void;
  waitUntil?: (work: Promise<unknown>) => void;
};

type Listener = (event: SwEvent) => void;

function createHarness() {
  const listeners = new Map<string, Listener>();
  const cachesByName = new Map<string, Map<string, unknown>>();
  const addAllCalls: Array<{ name: string; urls: string[] }> = [];

  function cacheFor(name: string) {
    let store = cachesByName.get(name);
    if (!store) {
      store = new Map<string, unknown>();
      cachesByName.set(name, store);
    }
    return store;
  }

  const caches = {
    async open(name: string) {
      const store = cacheFor(name);
      return {
        async addAll(urls: string[]) {
          addAllCalls.push({ name, urls: [...urls] });
          for (const url of urls) store.set(url, new Response(`cached:${url}`));
        },
        async put(request: { url: string }, response: unknown) {
          store.set(request.url, response);
        },
        async match(request: string | { url: string }) {
          return store.get(typeof request === "string" ? request : request.url);
        },
      };
    },
    async keys() {
      return [...cachesByName.keys()];
    },
    async delete(name: string) {
      return cachesByName.delete(name);
    },
    async match(request: string | { url: string }) {
      const key = typeof request === "string" ? request : request.url;
      for (const store of cachesByName.values()) {
        const hit = store.get(key);
        if (hit) return hit;
      }
      return undefined;
    },
  };

  const fetchMock = vi.fn(async (request: { url: string }) => {
    return new Response(`network:${request.url}`, { status: 200 });
  });
  const skipWaiting = vi.fn(async () => {});
  const claim = vi.fn(async () => {});
  const self = {
    addEventListener(type: string, listener: Listener) {
      listeners.set(type, listener);
    },
    location: { origin: "https://app.example" },
    skipWaiting,
    clients: { claim },
  };

  const source = readFileSync("public/sw.js", "utf8");
  new Script(source).runInContext(
    createContext({ self, caches, fetch: fetchMock, URL, Response }),
  );

  return {
    listeners,
    cachesByName,
    addAllCalls,
    fetchMock,
    skipWaiting,
    claim,
  };
}

describe("public/sw.js", () => {
  it("pins the training path and bumps the cache version for the role route", () => {
    const source = readFileSync("public/sw.js", "utf8");
    expect(source).toContain('const CACHE_VERSION = "nodusfit-offline-spike-v2";');
    expect(source).toContain('const TRAINING_PATH = "/student/workout";');
    expect(source).not.toContain("/aluno/treino");
  });

  it("installs the new training shell into the new cache", async () => {
    const harness = createHarness();
    const install = harness.listeners.get("install");
    expect(install).toBeDefined();
    const waitUntil = vi.fn();
    install?.({ waitUntil });
    await waitUntil.mock.calls[0]?.[0];

    expect(harness.addAllCalls).toEqual([
      {
        name: "nodusfit-offline-spike-v2-training",
        urls: ["/student/workout", "/manifest.webmanifest", "/favicon.ico"],
      },
    ]);
    expect(harness.skipWaiting).toHaveBeenCalledOnce();
  });

  it("deletes only old offline-spike cache versions on activate", async () => {
    const harness = createHarness();
    for (const name of [
      "nodusfit-offline-spike-v1-training",
      "nodusfit-offline-spike-v1-static",
      "nodusfit-offline-spike-v2-training",
      "unrelated-cache",
    ]) {
      harness.cachesByName.set(name, new Map());
    }
    const activate = harness.listeners.get("activate");
    expect(activate).toBeDefined();
    const waitUntil = vi.fn();
    activate?.({ waitUntil });
    await waitUntil.mock.calls[0]?.[0];

    expect([...harness.cachesByName.keys()]).toEqual([
      "nodusfit-offline-spike-v2-training",
      "unrelated-cache",
    ]);
    expect(harness.claim).toHaveBeenCalledOnce();
  });

  it("serves and caches the new training path, including offline fallback", async () => {
    const harness = createHarness();
    const onFetch = harness.listeners.get("fetch");
    expect(onFetch).toBeDefined();
    const request = {
      method: "GET",
      url: "https://app.example/student/workout",
    };

    const onlineRespondWith = vi.fn();
    onFetch?.({
      request,
      respondWith: onlineRespondWith,
      waitUntil: vi.fn(),
    });
    expect(onlineRespondWith).toHaveBeenCalledOnce();
    const onlineResponse = await onlineRespondWith.mock.calls[0]?.[0];
    expect(await (onlineResponse as Response).text()).toBe(
      "network:https://app.example/student/workout",
    );
    expect(harness.fetchMock).toHaveBeenCalledWith(request);
    expect(
      harness.cachesByName.get("nodusfit-offline-spike-v2-training")?.has(request.url),
    ).toBe(true);

    harness.fetchMock.mockRejectedValueOnce(new Error("offline"));
    const offlineRespondWith = vi.fn();
    onFetch?.({
      request,
      respondWith: offlineRespondWith,
      waitUntil: vi.fn(),
    });
    const offlineResponse = await offlineRespondWith.mock.calls[0]?.[0];
    expect(await (offlineResponse as Response).text()).toBe(
      "network:https://app.example/student/workout",
    );
  });

  it("does not intercept the legacy training path or mutating requests", () => {
    const harness = createHarness();
    const onFetch = harness.listeners.get("fetch");
    expect(onFetch).toBeDefined();

    const legacyRespondWith = vi.fn();
    onFetch?.({
      request: { method: "GET", url: "https://app.example/aluno/treino" },
      respondWith: legacyRespondWith,
      waitUntil: vi.fn(),
    });
    expect(legacyRespondWith).not.toHaveBeenCalled();

    const postRespondWith = vi.fn();
    onFetch?.({
      request: { method: "POST", url: "https://app.example/student/workout" },
      respondWith: postRespondWith,
      waitUntil: vi.fn(),
    });
    expect(postRespondWith).not.toHaveBeenCalled();
    expect(harness.fetchMock).not.toHaveBeenCalled();
  });
});
