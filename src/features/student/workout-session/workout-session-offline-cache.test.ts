import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearWorkoutCacheOwner,
  rememberWorkoutCacheOwner,
  WORKOUT_OWNER_CACHE,
  WORKOUT_OWNER_KEY,
  WORKOUT_PAGE_OWNER_KEY,
} from "./workout-session-offline-cache";

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubOwnerCache() {
  const store = new Map<string, Response>();
  const cache = {
    put: async (key: string, response: Response) => {
      store.set(key, response);
    },
    delete: async (key: string) => store.delete(key),
  };
  vi.stubGlobal("caches", {
    open: async (name: string) => {
      expect(name).toBe(WORKOUT_OWNER_CACHE);
      return cache;
    },
  });
  return store;
}

describe("dono do documento offline do treino (Web)", () => {
  it("registra aluno+geração no cache de identidade e avisa o service worker", async () => {
    const store = stubOwnerCache();
    const postMessage = vi.fn();
    vi.stubGlobal("navigator", { serviceWorker: { controller: { postMessage } } });
    await rememberWorkoutCacheOwner("aluno-1");
    const owner = await store.get(WORKOUT_OWNER_KEY)?.text();
    expect(owner).toMatch(/^aluno-1:[0-9a-f-]{36}$/);
    expect(postMessage).toHaveBeenCalledWith({ type: "WORKOUT_CACHE_OWNER", owner });
  });

  it("limpar apaga os dois marcadores e avisa o service worker do logout", async () => {
    const store = stubOwnerCache();
    store.set(WORKOUT_OWNER_KEY, new Response("aluno-1:tok"));
    store.set(WORKOUT_PAGE_OWNER_KEY, new Response("aluno-1:tok"));
    const postMessage = vi.fn();
    vi.stubGlobal("navigator", { serviceWorker: { controller: { postMessage } } });
    await clearWorkoutCacheOwner();
    expect(postMessage).toHaveBeenCalledWith({ type: "WORKOUT_CACHE_LOGOUT" });
    expect(store.has(WORKOUT_OWNER_KEY)).toBe(false);
    expect(store.has(WORKOUT_PAGE_OWNER_KEY)).toBe(false);
  });
});
