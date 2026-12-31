import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createContext, Script } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import {
  renderServiceWorkerSource,
  SERVICE_WORKER_CACHE_PREFIX,
  SERVICE_WORKER_PLACEHOLDER,
  writeServiceWorker,
} from "../../../scripts/generate-service-worker.mjs";

const committedServiceWorker = readFileSync("public/sw.js", "utf8");
const committedCacheVersion =
  /const CACHE_VERSION = "([^"]+)";/.exec(committedServiceWorker)?.[1] ?? "";
// Os testes de comportamento rodam o template atual (não dependem da versão gerada
// no arquivo commitado); o public/sw.js gerado é conferido à parte.
const TEST_CACHE_VERSION = "nodusfit-offline-spike-abcdef012345";
const serviceWorkerTestSource = renderServiceWorkerSource(TEST_CACHE_VERSION);
const trainingCacheName = `${TEST_CACHE_VERSION}-training`;
const staticCacheName = `${TEST_CACHE_VERSION}-static`;

type SwEvent = {
  request?: {
    method: string;
    url: string;
    headers?: Headers;
    cache?: string;
    mode?: string;
  };
  data?: unknown;
  resultingClientId?: string;
  source?: { id?: string };
  respondWith?: (response: Promise<unknown>) => void;
  waitUntil?: (work: Promise<unknown>) => void;
};

type Listener = (event: SwEvent) => void;

function createHarness() {
  const listeners = new Map<string, Listener>();
  const cachesByName = new Map<string, Map<string, unknown>>();
  const addAllCalls: Array<{ name: string; urls: string[] }> = [];
  const fail = {
    trainingPut: false,
    ownerPutKeys: new Set<string>(),
    ownerDeleteKeys: new Set<string>(),
    cacheDelete: false,
  };
  let docMatchGate: Promise<void> | null = null;
  let docMatchHook: (() => void) | null = null;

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
        async put(request: string | { url: string }, response: unknown) {
          const key = typeof request === "string" ? request : request.url;
          if (fail.trainingPut && name === trainingCacheName) {
            throw new Error("put falhou");
          }
          if (name === "nodusfit-treino-owner" && fail.ownerPutKeys.has(key)) {
            throw new Error("put falhou");
          }
          store.set(key, response);
        },
        async delete(request: string | { url: string }) {
          const key = typeof request === "string" ? request : request.url;
          if (name === "nodusfit-treino-owner" && fail.ownerDeleteKeys.has(key)) {
            throw new Error("delete falhou");
          }
          return store.delete(key);
        },
        async match(request: string | { url: string }) {
          const key = typeof request === "string" ? request : request.url;
          if (name === trainingCacheName && key.includes("/__doc__/") && docMatchGate) {
            docMatchHook?.();
            await docMatchGate;
          }
          const hit = store.get(key);
          return hit instanceof Response ? hit.clone() : hit;
        },
      };
    },
    async keys() {
      return [...cachesByName.keys()];
    },
    async delete(name: string) {
      if (fail.cacheDelete) throw new Error("cache delete falhou");
      return cachesByName.delete(name);
    },
    async match(request: string | { url: string }) {
      const key = typeof request === "string" ? request : request.url;
      for (const store of cachesByName.values()) {
        const hit = store.get(key);
        if (hit) return hit instanceof Response ? hit.clone() : hit;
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

  new Script(serviceWorkerTestSource).runInContext(
    createContext({ self, caches, fetch: fetchMock, URL, Response }),
  );

  return {
    listeners,
    cachesByName,
    addAllCalls,
    fetchMock,
    skipWaiting,
    claim,
    fail,
    setDocMatchGate(gate: Promise<void> | null) {
      docMatchGate = gate;
    },
    setDocMatchHook(hook: (() => void) | null) {
      docMatchHook = hook;
    },
  };
}

const OWNER_CACHE_NAME = "nodusfit-treino-owner";
const OWNER_KEY = "/__nodusfit_workout_owner__";
const PAGE_META_KEY = "/__nodusfit_workout_page_meta__";
const BARRIER_KEY = "/__nodusfit_workout_barrier__";

function ownerStore(harness: ReturnType<typeof createHarness>) {
  let store = harness.cachesByName.get(OWNER_CACHE_NAME);
  if (!store) {
    store = new Map<string, unknown>();
    harness.cachesByName.set(OWNER_CACHE_NAME, store);
  }
  return store;
}

function setCurrentOwner(harness: ReturnType<typeof createHarness>, owner: string) {
  const store = ownerStore(harness);
  if (owner) store.set(OWNER_KEY, new Response(owner));
  else store.delete(OWNER_KEY);
}

async function sendSwMessage(
  harness: ReturnType<typeof createHarness>,
  data: unknown,
  sourceId = "client-a",
) {
  const message = harness.listeners.get("message");
  const waitUntil = vi.fn();
  message?.({ data, source: { id: sourceId }, waitUntil });
  for (const call of waitUntil.mock.calls) {
    await call[0];
  }
}

const documentRequest = {
  method: "GET",
  url: "https://app.example/student/workout",
  mode: "navigate",
};

function dispatchDocumentFetch(
  harness: ReturnType<typeof createHarness>,
  clientId: string,
  request: {
    method: string;
    url: string;
    mode?: string;
    headers?: Headers;
  } = documentRequest,
) {
  const respondWith = vi.fn();
  harness.listeners.get("fetch")?.({
    request,
    resultingClientId: clientId,
    respondWith,
    waitUntil: vi.fn(),
  });
  return respondWith;
}

function htmlResponse(body: string, headers: Record<string, string> = {}) {
  return new Response(body, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", ...headers },
  });
}

describe("public/sw.js", () => {
  it("pins the training path and carries a per-build cache version", () => {
    expect(committedCacheVersion).toMatch(/^nodusfit-treino-[a-f0-9]{12}$/);
    expect(committedServiceWorker).not.toContain(SERVICE_WORKER_PLACEHOLDER);
    // public/sw.js é o template preenchido com a versão (sem edição manual esquecida).
    expect(committedServiceWorker).toBe(renderServiceWorkerSource(committedCacheVersion));
    expect(committedServiceWorker).toContain('const TRAINING_PATH = "/student/workout";');
    expect(committedServiceWorker).not.toContain("/aluno/treino");
  });

  it("installs the training shell into the per-build cache without skipping waiting in install", async () => {
    const harness = createHarness();
    const install = harness.listeners.get("install");
    expect(install).toBeDefined();
    const waitUntil = vi.fn();
    install?.({ waitUntil });
    await waitUntil.mock.calls[0]?.[0];

    expect(harness.addAllCalls).toEqual([
      {
        name: trainingCacheName,
        urls: ["/manifest.webmanifest", "/favicon.ico"],
      },
    ]);
    // No primeiro install o navegador ativa sozinho; o install nunca chama skipWaiting.
    expect(harness.skipWaiting).not.toHaveBeenCalled();
  });

  it("activates only after the page sends SKIP_WAITING", async () => {
    const harness = createHarness();
    const install = harness.listeners.get("install");
    expect(install).toBeDefined();
    const waitUntil = vi.fn();
    install?.({ waitUntil });
    await waitUntil.mock.calls[0]?.[0];
    expect(harness.skipWaiting).not.toHaveBeenCalled();

    const message = harness.listeners.get("message");
    expect(message).toBeDefined();
    message?.({ data: { type: "OUTRA_COISA" }, waitUntil: vi.fn() });
    expect(harness.skipWaiting).not.toHaveBeenCalled();

    const messageWaitUntil = vi.fn();
    message?.({ data: { type: "SKIP_WAITING" }, waitUntil: messageWaitUntil });
    await messageWaitUntil.mock.calls[0]?.[0];
    expect(harness.skipWaiting).toHaveBeenCalledOnce();
  });

  it("keeps the credential filters and offline caches after the update change", () => {
    const source = readFileSync("public/sw.js", "utf8");
    expect(source).toContain('url.pathname.startsWith("/api/")');
    expect(source).toContain('request.cache === "no-store"');
    expect(source).toContain("hasAuthorizationHeader");
    expect(source).toContain("self.clients.claim()");
    expect(source).toContain(
      'const APP_SHELL_URLS = ["/manifest.webmanifest", "/favicon.ico"];',
    );
  });

  it("deletes only old caches of this app on activate and keeps unrelated caches", async () => {
    const harness = createHarness();
    for (const name of [
      "nodusfit-offline-spike-v1-training",
      "nodusfit-offline-spike-v2-training",
      "nodusfit-offline-spike-v2-static",
      "nodusfit-treino-v1-training",
      "nodusfit-treino-v2-static",
      `${SERVICE_WORKER_CACHE_PREFIX}000000000000-training`,
      trainingCacheName,
      staticCacheName,
      "unrelated-cache",
      "outro-app-v1",
    ]) {
      harness.cachesByName.set(name, new Map());
    }
    const activate = harness.listeners.get("activate");
    expect(activate).toBeDefined();
    const waitUntil = vi.fn();
    activate?.({ waitUntil });
    await waitUntil.mock.calls[0]?.[0];

    expect([...harness.cachesByName.keys()]).toEqual([
      trainingCacheName,
      staticCacheName,
      "unrelated-cache",
      "outro-app-v1",
    ]);
    expect(harness.claim).toHaveBeenCalledOnce();
  });

  it("(a) reabre offline só para o mesmo dono; (b) logout/troca/limpeza falha não entrega o documento de A", async () => {
    const harness = createHarness();

    // online de A: página privada/no-store é guardada como documento, ainda sem dono confirmado
    harness.fetchMock.mockResolvedValueOnce(
      htmlResponse("treino-de-A", { "cache-control": "private, no-store" }),
    );
    const respondOnline = dispatchDocumentFetch(harness, "client-a");
    const online = (await respondOnline.mock.calls[0]?.[0]) as Response;
    expect(await online.text()).toBe("treino-de-A");
    expect(
      [...(harness.cachesByName.get(trainingCacheName)?.keys() ?? [])].some((key) =>
        key.includes("/__doc__/"),
      ),
    ).toBe(true);

    // documento em cache sem dono confirmado não é servido offline (privado sem dono)
    harness.fetchMock.mockRejectedValueOnce(new Error("offline"));
    const respondNoOwner = dispatchDocumentFetch(harness, "client-a");
    const noOwner = (await respondNoOwner.mock.calls[0]?.[0]) as Response;
    expect(noOwner.status).toBe(503);
    expect(await noOwner.text()).not.toContain("treino-de-A");

    // página autenticada de A montou: marcador atual + confirmação do dono no SW
    setCurrentOwner(harness, "aluno-a:tok-1");
    await sendSwMessage(
      harness,
      { type: "WORKOUT_CACHE_OWNER", owner: "aluno-a:tok-1", barrier: "" },
      "client-a",
    );

    // (a) A offline reabre e vê o treino de A
    harness.fetchMock.mockRejectedValueOnce(new Error("offline"));
    const respondA = dispatchDocumentFetch(harness, "client-a");
    const offlineA = (await respondA.mock.calls[0]?.[0]) as Response;
    expect(offlineA.status).toBe(200);
    expect(await offlineA.text()).toBe("treino-de-A");

    // (b) logout mesmo com a limpeza do cache falhando (barreira/marcadores invalidados)
    await sendSwMessage(harness, {
      type: "WORKOUT_CACHE_LOGOUT",
      barrier: "bar-2",
    });
    harness.fetchMock.mockRejectedValueOnce(new Error("offline"));
    const respondOut = dispatchDocumentFetch(harness, "client-a");
    const loggedOut = (await respondOut.mock.calls[0]?.[0]) as Response;
    expect(loggedOut.status).toBe(503);
    expect(await loggedOut.text()).not.toContain("treino-de-A");

    // troca para B offline sem documento próprio: nunca recebe o documento de A
    setCurrentOwner(harness, "aluno-b:tok-1");
    harness.fetchMock.mockRejectedValueOnce(new Error("offline"));
    const respondB = dispatchDocumentFetch(harness, "client-b");
    const offlineB = (await respondB.mock.calls[0]?.[0]) as Response;
    expect(offlineB.status).toBe(503);
    expect(await offlineB.text()).not.toContain("treino-de-A");

    // B online normal: substitui o documento e confirma o dono de B; offline abre o de B
    harness.fetchMock.mockResolvedValueOnce(
      htmlResponse("treino-de-B", { "cache-control": "private, no-store" }),
    );
    const respondBOnline = dispatchDocumentFetch(harness, "client-b");
    expect(await ((await respondBOnline.mock.calls[0]?.[0]) as Response).text()).toBe(
      "treino-de-B",
    );
    await sendSwMessage(
      harness,
      { type: "WORKOUT_CACHE_OWNER", owner: "aluno-b:tok-1", barrier: "bar-2" },
      "client-b",
    );
    harness.fetchMock.mockRejectedValueOnce(new Error("offline"));
    const respondBOffline = dispatchDocumentFetch(harness, "client-b");
    const offlineB2 = (await respondBOffline.mock.calls[0]?.[0]) as Response;
    expect(offlineB2.status).toBe(200);
    expect(await offlineB2.text()).toBe("treino-de-B");
  });

  it("Alta (Luna 1): duas respostas em voo e montagem atrasada de A não confirma o HTML de B", async () => {
    const harness = createHarness();
    let resolveA!: (response: Response) => void;
    let resolveB!: (response: Response) => void;
    const pendingA = new Promise<Response>((resolve) => {
      resolveA = resolve;
    });
    const pendingB = new Promise<Response>((resolve) => {
      resolveB = resolve;
    });
    harness.fetchMock
      .mockImplementationOnce(() => pendingA)
      .mockImplementationOnce(() => pendingB);
    const respondA = dispatchDocumentFetch(harness, "client-a");
    const respondB = dispatchDocumentFetch(harness, "client-b");

    // nav A recebe o HTML de A; nav B sobrescreve o documento guardado
    resolveA(htmlResponse("treino-de-A", { "cache-control": "private, no-store" }));
    expect(await ((await respondA.mock.calls[0]?.[0]) as Response).text()).toBe(
      "treino-de-A",
    );
    resolveB(htmlResponse("treino-de-B", { "cache-control": "private, no-store" }));
    expect(await ((await respondB.mock.calls[0]?.[0]) as Response).text()).toBe(
      "treino-de-B",
    );

    // montagem atrasada de A tenta confirmar o dono A: não confirma o HTML de B
    setCurrentOwner(harness, "aluno-a:tok-1");
    await sendSwMessage(
      harness,
      { type: "WORKOUT_CACHE_OWNER", owner: "aluno-a:tok-1", barrier: "" },
      "client-a",
    );
    harness.fetchMock.mockRejectedValueOnce(new Error("offline"));
    const respondOfflineA = dispatchDocumentFetch(harness, "client-a");
    const offlineA = (await respondOfflineA.mock.calls[0]?.[0]) as Response;
    expect(offlineA.status).toBe(503);
    expect(await offlineA.text()).not.toContain("treino-de-B");

    // a montagem de B (clientId da navegação B) confirma o próprio documento
    setCurrentOwner(harness, "aluno-b:tok-1");
    await sendSwMessage(
      harness,
      { type: "WORKOUT_CACHE_OWNER", owner: "aluno-b:tok-1", barrier: "" },
      "client-b",
    );
    harness.fetchMock.mockRejectedValueOnce(new Error("offline"));
    const respondOfflineB = dispatchDocumentFetch(harness, "client-b");
    const offlineB = (await respondOfflineB.mock.calls[0]?.[0]) as Response;
    expect(offlineB.status).toBe(200);
    expect(await offlineB.text()).toBe("treino-de-B");
  });

  it("Média (Luna 2): falha ao gravar documento/meta mantém a resposta de rede e não cai no offline antigo", async () => {
    for (const mode of ["documento", "meta"] as const) {
      const harness = createHarness();
      // documento anterior elegível de A
      harness.fetchMock.mockResolvedValueOnce(
        htmlResponse("antigo-de-A", { "cache-control": "private, no-store" }),
      );
      const first = dispatchDocumentFetch(harness, "client-a");
      await ((await first.mock.calls[0]?.[0]) as Response).text();
      setCurrentOwner(harness, "aluno-a:tok-1");
      await sendSwMessage(
        harness,
        { type: "WORKOUT_CACHE_OWNER", owner: "aluno-a:tok-1", barrier: "" },
        "client-a",
      );

      // nova navegação online chega, mas a persistência falha
      if (mode === "documento") harness.fail.trainingPut = true;
      else harness.fail.ownerPutKeys.add(PAGE_META_KEY);
      harness.fetchMock.mockResolvedValueOnce(
        htmlResponse("novo-de-A", { "cache-control": "private, no-store" }),
      );
      const second = dispatchDocumentFetch(harness, "client-b");
      const response = (await second.mock.calls[0]?.[0]) as Response;
      expect(response.status).toBe(200);
      expect(await response.text()).toBe("novo-de-A");
    }
  });

  it("Média (Luna 3): barreira de logout domina mensagens de dono antigas no worker", async () => {
    const harness = createHarness();
    harness.fetchMock.mockResolvedValueOnce(
      htmlResponse("treino-de-A", { "cache-control": "private, no-store" }),
    );
    await (
      (await dispatchDocumentFetch(harness, "client-a").mock.calls[0]?.[0]) as Response
    ).text();
    await sendSwMessage(
      harness,
      { type: "WORKOUT_CACHE_LOGOUT", barrier: "bar-2" },
      "client-a",
    );
    // mensagem de dono da montagem antiga com barreira anterior é ignorada
    setCurrentOwner(harness, "aluno-a:tok-1");
    await sendSwMessage(
      harness,
      { type: "WORKOUT_CACHE_OWNER", owner: "aluno-a:tok-1", barrier: "bar-1" },
      "client-a",
    );
    harness.fetchMock.mockRejectedValueOnce(new Error("offline"));
    const offlineOld = (await dispatchDocumentFetch(harness, "client-a").mock
      .calls[0]?.[0]) as Response as Response;
    expect(offlineOld.status).toBe(503);
    expect(await offlineOld.text()).not.toContain("treino-de-A");

    // nova navegação de B: barreira antiga é recusada, a vigente confirma
    harness.fetchMock.mockResolvedValueOnce(
      htmlResponse("treino-de-B", { "cache-control": "private, no-store" }),
    );
    await (
      (await dispatchDocumentFetch(harness, "client-b").mock.calls[0]?.[0]) as Response
    ).text();
    setCurrentOwner(harness, "aluno-b:tok-1");
    await sendSwMessage(
      harness,
      { type: "WORKOUT_CACHE_OWNER", owner: "aluno-b:tok-1", barrier: "bar-1" },
      "client-b",
    );
    harness.fetchMock.mockRejectedValueOnce(new Error("offline"));
    const offlineBadBarrier = (await dispatchDocumentFetch(harness, "client-b").mock
      .calls[0]?.[0]) as Response as Response;
    expect(offlineBadBarrier.status).toBe(503);
    await sendSwMessage(
      harness,
      { type: "WORKOUT_CACHE_OWNER", owner: "aluno-b:tok-1", barrier: "bar-2" },
      "client-b",
    );
    harness.fetchMock.mockRejectedValueOnce(new Error("offline"));
    const offlineB = (await dispatchDocumentFetch(harness, "client-b").mock
      .calls[0]?.[0]) as Response as Response;
    expect(offlineB.status).toBe(200);
    expect(await offlineB.text()).toBe("treino-de-B");
  });

  it("Alta (Luna delta3): logout no meio do Cache.match da entrega offline nega o documento", async () => {
    const harness = createHarness();
    harness.fetchMock.mockResolvedValueOnce(
      htmlResponse("treino-de-A", { "cache-control": "private, no-store" }),
    );
    await (
      (await dispatchDocumentFetch(harness, "client-a").mock.calls[0]?.[0]) as Response
    ).text();
    setCurrentOwner(harness, "aluno-a:tok-1");
    await sendSwMessage(
      harness,
      { type: "WORKOUT_CACHE_OWNER", owner: "aluno-a:tok-1", barrier: "" },
      "client-a",
    );

    let releaseMatch!: () => void;
    const matchGate = new Promise<void>((resolve) => {
      releaseMatch = resolve;
    });
    let markMatchStarted!: () => void;
    const matchStarted = new Promise<void>((resolve) => {
      markMatchStarted = resolve;
    });
    harness.setDocMatchGate(matchGate);
    harness.setDocMatchHook(markMatchStarted);
    harness.fetchMock.mockRejectedValueOnce(new Error("offline"));
    const respond = dispatchDocumentFetch(harness, "client-a");
    await matchStarted;
    // logout acontece enquanto o documento já lido está pendente no Cache.match
    await sendSwMessage(harness, {
      type: "WORKOUT_CACHE_LOGOUT",
      barrier: "bar-logout",
    });
    releaseMatch();
    const response = (await respond.mock.calls[0]?.[0]) as Response;
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("treino-de-A");
  });

  it("Média (Luna delta3): falha ao persistir barreira com metadados antigos preservados falha fechado após restart", async () => {
    const harness = createHarness();
    harness.fetchMock.mockResolvedValueOnce(
      htmlResponse("treino-de-A", { "cache-control": "private, no-store" }),
    );
    await (
      (await dispatchDocumentFetch(harness, "client-a").mock.calls[0]?.[0]) as Response
    ).text();
    setCurrentOwner(harness, "aluno-a:tok-1");
    await sendSwMessage(
      harness,
      { type: "WORKOUT_CACHE_OWNER", owner: "aluno-a:tok-1", barrier: "" },
      "client-a",
    );

    // logout: put da barreira falha; delete de OWNER/meta e puts vazios falham;
    // caches.delete falha; a remoção da BARRIER_KEY antiga funciona (invalidação)
    harness.fail.ownerPutKeys.add(BARRIER_KEY);
    harness.fail.ownerPutKeys.add(OWNER_KEY);
    harness.fail.ownerPutKeys.add(PAGE_META_KEY);
    harness.fail.ownerDeleteKeys.add(OWNER_KEY);
    harness.fail.ownerDeleteKeys.add(PAGE_META_KEY);
    harness.fail.cacheDelete = true;
    await sendSwMessage(harness, {
      type: "WORKOUT_CACHE_LOGOUT",
      barrier: "bar-restart",
    });
    const oldOwnerStore = harness.cachesByName.get(OWNER_CACHE_NAME);
    if (!oldOwnerStore) throw new Error("cache de identidade devia existir");
    expect(oldOwnerStore.has(BARRIER_KEY)).toBe(false);
    const oldMeta = oldOwnerStore.get(PAGE_META_KEY);
    expect(oldMeta).toBeInstanceOf(Response);
    expect(await (oldMeta as Response).clone().text()).toContain("aluno-a");

    // restart: novo worker no mesmo Cache Storage persistente
    const restarted = createHarness();
    for (const [name, store] of harness.cachesByName) {
      restarted.cachesByName.set(name, store);
    }
    restarted.fetchMock.mockRejectedValueOnce(new Error("offline"));
    const response = (await dispatchDocumentFetch(restarted, "client-a").mock
      .calls[0]?.[0]) as Response;
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("treino-de-A");
  });

  it("(c) online normal segue servindo a rede; (d) redirect, RSC e estático privado não são cacheados", async () => {
    const harness = createHarness();
    const onFetch = harness.listeners.get("fetch");
    expect(onFetch).toBeDefined();
    const documentKey = "https://app.example/student/workout";

    // redirect no documento: rede responde, mas nada vai para o cache
    const redirected = {
      ok: true,
      redirected: true,
      headers: new Headers({ "content-type": "text/html" }),
    };
    harness.fetchMock.mockResolvedValueOnce(redirected as unknown as Response);
    const respondRedirect = vi.fn();
    onFetch?.({
      request: documentRequest,
      respondWith: respondRedirect,
      waitUntil: vi.fn(),
    });
    expect(await respondRedirect.mock.calls[0]?.[0]).toBe(redirected);
    expect(harness.cachesByName.get(trainingCacheName)?.has(documentKey) ?? false).toBe(
      false,
    );

    // RSC / não-documento da mesma rota não é interceptado
    const rscRespond = vi.fn();
    onFetch?.({
      request: {
        method: "GET",
        url: "https://app.example/student/workout",
        mode: "cors",
        headers: new Headers({ RSC: "1" }),
      },
      respondWith: rscRespond,
      waitUntil: vi.fn(),
    });
    expect(rscRespond).not.toHaveBeenCalled();

    // estático privado/no-store continua sem ser cacheado
    const asset = { method: "GET", url: "https://app.example/_next/static/chunk.js" };
    harness.fetchMock.mockResolvedValueOnce(
      new Response("asset", {
        status: 200,
        headers: {
          "content-type": "text/javascript",
          "cache-control": "private, no-store",
        },
      }),
    );
    const respondAsset = vi.fn();
    onFetch?.({ request: asset, respondWith: respondAsset, waitUntil: vi.fn() });
    await respondAsset.mock.calls[0]?.[0];
    expect(harness.cachesByName.get(staticCacheName)?.has(asset.url) ?? false).toBe(
      false,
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

  it("does not cache static assets marked no-store, private or no-cache (a página do treino é a exceção)", async () => {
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
      const request = { method: "GET", url: "https://app.example/_next/static/chunk.js" };
      onFetch?.({ request, respondWith, waitUntil: vi.fn() });
      const response = await (respondWith.mock.calls[0]?.[0] as Promise<Response>);
      expect(await response.text()).toBe("private");
      expect(harness.cachesByName.get(staticCacheName)?.has(request.url) ?? false).toBe(
        false,
      );
    }
  });

  it("does not cache responses that expose Set-Cookie (nem respostas redirecionadas)", async () => {
    const harness = createHarness();
    const onFetch = harness.listeners.get("fetch");
    harness.fetchMock.mockResolvedValueOnce(
      new Response("session", {
        status: 200,
        headers: { "set-cookie": "better-auth.session_token=abc; Path=/; HttpOnly" },
      }),
    );
    const respondWith = vi.fn();
    const request = { method: "GET", url: "https://app.example/_next/static/chunk.js" };
    onFetch?.({ request, respondWith, waitUntil: vi.fn() });
    await respondWith.mock.calls[0]?.[0];
    expect(harness.cachesByName.get(staticCacheName)?.has(request.url) ?? false).toBe(
      false,
    );

    const redirected = {
      ok: true,
      redirected: true,
      headers: new Headers(),
      clone: () => redirected,
    };
    harness.fetchMock.mockResolvedValueOnce(redirected as unknown as Response);
    const redirectRequest = {
      method: "GET",
      url: "https://app.example/_next/static/chunk-redirect.js",
    };
    const respondRedirect = vi.fn();
    onFetch?.({
      request: redirectRequest,
      respondWith: respondRedirect,
      waitUntil: vi.fn(),
    });
    await respondRedirect.mock.calls[0]?.[0];
    expect(
      harness.cachesByName.get(staticCacheName)?.has(redirectRequest.url) ?? false,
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
      privateHarness.cachesByName.get(staticCacheName)?.has(request.url) ?? false,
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
      publicHarness.cachesByName.get(staticCacheName)?.get(request.url),
    ).toBeInstanceOf(Response);
    expect(publicHarness.fetchMock).toHaveBeenCalledOnce();
  });
});

describe("service worker build version generation", () => {
  function makeRoot() {
    const root = mkdtempSync(path.join(tmpdir(), "sulco-sw-"));
    mkdirSync(path.join(root, "src", "app"), { recursive: true });
    mkdirSync(path.join(root, "public"), { recursive: true });
    writeFileSync(path.join(root, "src", "app", "tela.tsx"), "export const tela = 1;\n");
    writeFileSync(path.join(root, "public", "favicon.ico"), "icon-v1");
    return root;
  }

  it("changes sw.js bytes and CACHE_VERSION when only a screen changes", () => {
    const rootA = makeRoot();
    const rootB = makeRoot();
    try {
      const first = writeServiceWorker({ rootDir: rootA });
      const same = writeServiceWorker({ rootDir: rootB });
      expect(same.version).toBe(first.version);
      expect(same.source).toBe(first.source);
      expect(first.version).toMatch(/^nodusfit-treino-[a-f0-9]{12}$/);
      expect(first.source).toContain(`const CACHE_VERSION = "${first.version}";`);
      expect(first.source).not.toContain(SERVICE_WORKER_PLACEHOLDER);

      // Só uma tela muda no build B.
      writeFileSync(
        path.join(rootB, "src", "app", "tela.tsx"),
        "export const tela = 2;\n",
      );
      const changed = writeServiceWorker({ rootDir: rootB });
      expect(changed.version).not.toBe(first.version);
      expect(changed.source).not.toBe(first.source);
      expect(changed.source).toContain(`const CACHE_VERSION = "${changed.version}";`);
      expect(readFileSync(path.join(rootB, "public", "sw.js"), "utf8")).toBe(
        changed.source,
      );
    } finally {
      rmSync(rootA, { recursive: true, force: true });
      rmSync(rootB, { recursive: true, force: true });
    }
  });

  it("also changes the version when only a public asset changes", () => {
    const root = makeRoot();
    try {
      const first = writeServiceWorker({ rootDir: root });
      writeFileSync(path.join(root, "public", "favicon.ico"), "icon-v2");
      const second = writeServiceWorker({ rootDir: root });
      expect(second.version).not.toBe(first.version);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("includes locked dependencies and build config files in the version", () => {
    const root = makeRoot();
    try {
      writeFileSync(path.join(root, "package-lock.json"), '{"v":1}\n');
      const first = writeServiceWorker({ rootDir: root });
      writeFileSync(path.join(root, "package-lock.json"), '{"v":2}\n');
      const second = writeServiceWorker({ rootDir: root });
      expect(second.version).not.toBe(first.version);

      writeFileSync(path.join(root, "postcss.config.mjs"), "export default {};\n");
      const third = writeServiceWorker({ rootDir: root });
      expect(third.version).not.toBe(second.version);

      writeFileSync(path.join(root, "tsconfig.json"), "{}\n");
      const fourth = writeServiceWorker({ rootDir: root });
      expect(fourth.version).not.toBe(third.version);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("renders the template version and rejects templates without the placeholder", () => {
    expect(renderServiceWorkerSource("nodusfit-offline-spike-abcdef012345")).toContain(
      'const CACHE_VERSION = "nodusfit-offline-spike-abcdef012345";',
    );
    const root = makeRoot();
    try {
      const badTemplate = path.join(root, "bad-template.js");
      writeFileSync(badTemplate, "self.addEventListener('install', () => {});\n");
      expect(() => renderServiceWorkerSource("x", badTemplate)).toThrow(/placeholder/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
