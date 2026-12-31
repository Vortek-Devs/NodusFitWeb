import { afterEach, describe, expect, it, vi } from "vitest";

const OWNER_CACHE = "nodusfit-treino-owner";
const OWNER_KEY = "/__nodusfit_workout_owner__";
const PAGE_META_KEY = "/__nodusfit_workout_page_meta__";
const BARRIER_KEY = "/__nodusfit_workout_barrier__";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function loadModule() {
  vi.resetModules();
  return import("./workout-session-offline-cache");
}

function stubOwnerCache() {
  const store = new Map<string, Response>();
  const cache = {
    put: async (key: string, response: Response) => {
      store.set(key, response);
    },
    delete: async (key: string) => store.delete(key),
    match: async (key: string) => {
      const hit = store.get(key);
      return hit ? hit.clone() : undefined;
    },
  };
  vi.stubGlobal("caches", {
    open: async (name: string) => {
      expect(name).toBe(OWNER_CACHE);
      return cache;
    },
  });
  return { store, cache };
}

describe("dono do documento offline do treino (Web)", () => {
  it("registra aluno+geração no cache de identidade e avisa o service worker", async () => {
    const { rememberWorkoutCacheOwner } = await loadModule();
    const { store } = stubOwnerCache();
    const postMessage = vi.fn();
    vi.stubGlobal("navigator", { serviceWorker: { controller: { postMessage } } });
    await rememberWorkoutCacheOwner("aluno-1");
    const owner = await store.get(OWNER_KEY)?.text();
    expect(owner).toMatch(/^aluno-1:[0-9a-f-]{36}$/);
    expect(postMessage).toHaveBeenCalledWith({
      type: "WORKOUT_CACHE_OWNER",
      owner,
      barrier: "",
    });
  });

  it("limpar apaga os marcadores, grava barreira nova e avisa logout; registro posterior é bloqueado", async () => {
    const { clearWorkoutCacheOwner, rememberWorkoutCacheOwner } = await loadModule();
    const { store } = stubOwnerCache();
    store.set(OWNER_KEY, new Response("aluno-1:tok"));
    store.set(PAGE_META_KEY, new Response("meta-antiga"));
    const postMessage = vi.fn();
    vi.stubGlobal("navigator", { serviceWorker: { controller: { postMessage } } });
    await clearWorkoutCacheOwner();
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "WORKOUT_CACHE_LOGOUT",
        barrier: expect.any(String),
      }),
    );
    expect(store.has(OWNER_KEY)).toBe(false);
    expect(store.has(PAGE_META_KEY)).toBe(false);
    expect(await store.get(BARRIER_KEY)?.text()).toEqual(expect.any(String));

    postMessage.mockClear();
    await rememberWorkoutCacheOwner("aluno-1");
    expect(store.has(OWNER_KEY)).toBe(false);
    expect(postMessage).not.toHaveBeenCalled();
  });

  it("Alta/Média (Luna 3): montagem pendente termina depois do logout e não recria marcadores mesmo com delete falhando", async () => {
    const { clearWorkoutCacheOwner, rememberWorkoutCacheOwner } = await loadModule();
    const store = new Map<string, Response>();
    let releasePut!: () => void;
    const putGate = new Promise<void>((resolve) => {
      releasePut = resolve;
    });
    let markPutStarted!: () => void;
    const putStarted = new Promise<void>((resolve) => {
      markPutStarted = resolve;
    });
    let ownerPutCalls = 0;
    const cache = {
      put: async (key: string, response: Response) => {
        if (key === OWNER_KEY) {
          ownerPutCalls += 1;
          if (ownerPutCalls === 1) {
            markPutStarted();
            await putGate;
          }
        }
        store.set(key, response);
      },
      delete: async () => {
        throw new Error("delete falhou");
      },
      match: async (key: string) => {
        const hit = store.get(key);
        return hit ? hit.clone() : undefined;
      },
    };
    vi.stubGlobal("caches", {
      open: async (name: string) => {
        expect(name).toBe(OWNER_CACHE);
        return cache;
      },
    });
    const postMessage = vi.fn();
    vi.stubGlobal("navigator", { serviceWorker: { controller: { postMessage } } });

    const pendingMount = rememberWorkoutCacheOwner("aluno-a");
    await putStarted;
    const logout = clearWorkoutCacheOwner();
    releasePut();
    await Promise.all([pendingMount, logout]);

    const ownerMessages = postMessage.mock.calls.filter(
      (call) => (call[0] as { type?: string })?.type === "WORKOUT_CACHE_OWNER",
    );
    expect(ownerMessages).toHaveLength(0);
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "WORKOUT_CACHE_LOGOUT",
        barrier: expect.any(String),
      }),
    );
    expect(await store.get(OWNER_KEY)?.text()).toBe("");
    expect(await store.get(PAGE_META_KEY)?.text()).toBe("");
  });
});
