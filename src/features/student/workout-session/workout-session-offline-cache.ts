import { newUuidV4 } from "./workout-session-ids";

/** Cache fixo de identidade do documento offline do treino (mesmos nomes do SW). */
export const WORKOUT_OWNER_CACHE = "nodusfit-treino-owner";
export const WORKOUT_OWNER_KEY = "/__nodusfit_workout_owner__";
export const WORKOUT_PAGE_META_KEY = "/__nodusfit_workout_page_meta__";
export const WORKOUT_BARRIER_KEY = "/__nodusfit_workout_barrier__";

type OwnerCache = {
  put(key: string, response: Response): Promise<void>;
  delete(key: string): Promise<boolean>;
  match(key: string): Promise<Response | undefined>;
};

let generation = 0;
let logoutBlocked = false;
let ownerQueue: Promise<unknown> = Promise.resolve();

function openOwnerCache(): Promise<OwnerCache> | null {
  try {
    if (typeof caches === "undefined" || typeof caches.open !== "function") return null;
    return Promise.resolve(caches.open(WORKOUT_OWNER_CACHE)) as Promise<OwnerCache>;
  } catch {
    return null;
  }
}

async function readCacheText(cache: OwnerCache, key: string): Promise<string> {
  try {
    const response = await cache.match(key);
    if (!response) return "";
    return (await response.text()).trim();
  } catch {
    return "";
  }
}

function notifyServiceWorker(message: unknown): void {
  if (typeof navigator === "undefined" || !navigator.serviceWorker) return;
  const serviceWorker = navigator.serviceWorker;
  try {
    if (serviceWorker.controller) {
      serviceWorker.controller.postMessage(message);
      return;
    }
    void serviceWorker.ready
      .then((registration) => registration.active?.postMessage(message))
      .catch(() => undefined);
  } catch {
    // melhor esforço: sem SW a página segue normal
  }
}

function enqueue(task: () => Promise<void>): Promise<void> {
  const next = ownerQueue.then(task, task);
  ownerQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next.then(
    () => undefined,
    () => undefined,
  );
}

/**
 * A página autenticada registra o dono atual (aluno + geração/token desta montagem) e a
 * barreira de logout vigente. Gravações são serializadas; logout invalida tudo que
 * começou antes (geração) e bloqueia registros da mesma página depois de iniciado.
 */
export function rememberWorkoutCacheOwner(studentId: string): Promise<void> {
  if (!studentId || logoutBlocked) return Promise.resolve();
  const myGeneration = generation;
  const owner = `${studentId}:${newUuidV4()}`;
  return enqueue(async () => {
    if (myGeneration !== generation || logoutBlocked) return;
    let barrier = "";
    const opening = openOwnerCache();
    if (opening) {
      try {
        const cache = await opening;
        barrier = await readCacheText(cache, WORKOUT_BARRIER_KEY);
        if (myGeneration !== generation || logoutBlocked) return;
        await cache.put(WORKOUT_OWNER_KEY, new Response(owner));
      } catch {
        // marcador local falhou: SW não terá dono atual e não serve documento offline
      }
    }
    if (myGeneration !== generation || logoutBlocked) return;
    notifyServiceWorker({ type: "WORKOUT_CACHE_OWNER", owner, barrier });
  });
}

/** Logout/expiração: domina registros anteriores/posteriores e invalida os marcadores. */
export function clearWorkoutCacheOwner(): Promise<void> {
  generation += 1;
  logoutBlocked = true;
  const barrier = newUuidV4();
  return enqueue(async () => {
    notifyServiceWorker({ type: "WORKOUT_CACHE_LOGOUT", barrier });
    const opening = openOwnerCache();
    if (!opening) return;
    try {
      const cache = await opening;
      try {
        await Promise.all([
          cache.delete(WORKOUT_OWNER_KEY),
          cache.delete(WORKOUT_PAGE_META_KEY),
        ]);
      } catch {
        await cache.put(WORKOUT_OWNER_KEY, new Response(""));
        await cache.put(WORKOUT_PAGE_META_KEY, new Response(""));
      }
      try {
        await cache.put(WORKOUT_BARRIER_KEY, new Response(barrier));
      } catch {
        // o aviso WORKOUT_CACHE_LOGOUT já leva a barreira ao worker
      }
    } catch {
      // melhor esforço: a limpeza dos caches do SW também acontece no chamador
    }
  });
}
