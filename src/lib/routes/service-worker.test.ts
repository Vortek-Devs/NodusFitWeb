import { readFileSync } from "node:fs";
import { createContext, Script } from "node:vm";
import { describe, expect, it, vi } from "vitest";

type SwEvent = {
  request?: {
    method: string;
    url: string;
    headers?: Headers;
    cache?: string;
  };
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
    expect(source).toContain('const CACHE_VERSION = "nodusfit-offline-spike-v3";');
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
        name: "nodusfit-offline-spike-v3-training",
        urls: ["/student/workout", "/manifest.webmanifest", "/favicon.ico"],
      },
    ]);
    expect(harness.skipWaiting).toHaveBeenCalledOnce();
  });

  it("deletes only old offline-spike cache versions on activate", async () => {
    const harness = createHarness();
    for (const name of [
      "nodusfit-offline-spike-v1-training",
      "nodusfit-offline-spike-v2-training",
      "nodusfit-offline-spike-v2-static",
      "nodusfit-offline-spike-v3-training",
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
      "nodusfit-offline-spike-v3-training",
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
      harness.cachesByName.get("nodusfit-offline-spike-v3-training")?.has(request.url),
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

  it("never intercepts API, authenticated or no-store requests", () => {
    const harness = createHarness();
    const onFetch = harness.listeners.get("fetch");
    expect(onFetch).toBeDefined();

    for (const url of [
      "https://app.example/api/backend/me",
      "https://app.example/api/auth/get-session",
      "https://app.example/api/registration-invites/accept",
    ]) {
      const respondWith = vi.fn();
      onFetch?.({ request: { method: "GET", url }, respondWith, waitUntil: vi.fn() });
      expect(respondWith).not.toHaveBeenCalled();
    }

    const authorizedRespondWith = vi.fn();
    onFetch?.({
      request: {
        method: "GET",
        url: "https://app.example/student/workout",
        headers: new Headers({ authorization: "Bearer secret" }),
      },
      respondWith: authorizedRespondWith,
      waitUntil: vi.fn(),
    });
    expect(authorizedRespondWith).not.toHaveBeenCalled();

    const noStoreRespondWith = vi.fn();
    onFetch?.({
      request: {
        method: "GET",
        url: "https://app.example/student/workout",
        cache: "no-store",
      },
      respondWith: noStoreRespondWith,
      waitUntil: vi.fn(),
    });
    expect(noStoreRespondWith).not.toHaveBeenCalled();
    expect(harness.fetchMock).not.toHaveBeenCalled();
  });

  it("does not cache responses marked no-store, private or no-cache", async () => {
    for (const cacheControl of ["no-store", "private, max-age=0", "no-cache"]) {
      const harness = createHarness();
      const onFetch = harness.listeners.get("fetch");
      harness.fetchMock.mockResolvedValueOnce(
        new Response("private", {
          status: 200,
          headers: { "cache-control": cacheControl },
        }),
      );
      const respondWith = vi.fn();
      const request = { method: "GET", url: "https://app.example/student/workout" };
      onFetch?.({ request, respondWith, waitUntil: vi.fn() });
      const response = await (respondWith.mock.calls[0]?.[0] as Promise<Response>);
      expect(await response.text()).toBe("private");
      expect(
        harness.cachesByName.get("nodusfit-offline-spike-v3-training")?.has(request.url),
      ).toBe(false);
    }
  });

  it("does not cache responses that expose Set-Cookie", async () => {
    const harness = createHarness();
    const onFetch = harness.listeners.get("fetch");
    harness.fetchMock.mockResolvedValueOnce(
      new Response("session", {
        status: 200,
        headers: { "set-cookie": "better-auth.session_token=abc; Path=/; HttpOnly" },
      }),
    );
    const respondWith = vi.fn();
    const request = { method: "GET", url: "https://app.example/student/workout" };
    onFetch?.({ request, respondWith, waitUntil: vi.fn() });
    await respondWith.mock.calls[0]?.[0];
    expect(
      harness.cachesByName.get("nodusfit-offline-spike-v3-training")?.has(request.url),
    ).toBe(false);
  });

  it("keeps static chunks cache-first but skips no-store responses", async () => {
    const request = {
      method: "GET",
      url: "https://app.example/_next/static/chunks/app.js",
    };

    const privateHarness = createHarness();
    privateHarness.fetchMock.mockResolvedValueOnce(
      new Response("chunk", { status: 200, headers: { "cache-control": "no-store" } }),
    );
    const privateRespondWith = vi.fn();
    privateHarness.listeners.get("fetch")?.({
      request,
      respondWith: privateRespondWith,
      waitUntil: vi.fn(),
    });
    await privateRespondWith.mock.calls[0]?.[0];
    expect(
      privateHarness.cachesByName
        .get("nodusfit-offline-spike-v3-static")
        ?.has(request.url) ?? false,
    ).toBe(false);

    const publicHarness = createHarness();
    const publicRespondWith = vi.fn();
    publicHarness.listeners.get("fetch")?.({
      request,
      respondWith: publicRespondWith,
      waitUntil: vi.fn(),
    });
    await publicRespondWith.mock.calls[0]?.[0];
    expect(
      publicHarness.cachesByName
        .get("nodusfit-offline-spike-v3-static")
        ?.get(request.url),
    ).toBeInstanceOf(Response);
    expect(publicHarness.fetchMock).toHaveBeenCalledOnce();
  });
});
