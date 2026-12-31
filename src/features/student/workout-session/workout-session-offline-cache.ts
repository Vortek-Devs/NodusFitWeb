import { newUuidV4 } from "./workout-session-ids";

/** Cache fixo de identidade do documento offline do treino (mesmos nomes do SW). */
export const WORKOUT_OWNER_CACHE = "nodusfit-treino-owner";
export const WORKOUT_OWNER_KEY = "/__nodusfit_workout_owner__";
export const WORKOUT_PAGE_OWNER_KEY = "/__nodusfit_workout_page_owner__";

type OwnerCache = {
  put(key: string, response: Response): Promise<void>;
  delete(key: string): Promise<boolean>;
};

function openOwnerCache(): Promise<OwnerCache> | null {
  try {
    if (typeof caches === "undefined" || typeof caches.open !== "function") return null;
    return Promise.resolve(caches.open(WORKOUT_OWNER_CACHE)) as Promise<OwnerCache>;
  } catch {
    return null;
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

/**
 * A página autenticada registra o dono atual (aluno + geração/token desta montagem).
 * O service worker só entrega o documento guardado offline se o dono atual for igual
 * ao dono que confirmou aquele documento (isolamento entre alunos/sessões).
 */
export async function rememberWorkoutCacheOwner(studentId: string): Promise<void> {
  if (!studentId) return;
  const owner = `${studentId}:${newUuidV4()}`;
  const opening = openOwnerCache();
  if (opening) {
    try {
      const cache = await opening;
      await cache.put(WORKOUT_OWNER_KEY, new Response(owner));
    } catch {
      // marcador local falhou: SW não terá dono atual e não serve documento offline
    }
  }
  notifyServiceWorker({ type: "WORKOUT_CACHE_OWNER", owner });
}

/** Logout/expiração: invalida o dono atual e o do documento; SW também recebe o aviso. */
export async function clearWorkoutCacheOwner(): Promise<void> {
  notifyServiceWorker({ type: "WORKOUT_CACHE_LOGOUT" });
  const opening = openOwnerCache();
  if (!opening) return;
  try {
    const cache = await opening;
    try {
      await Promise.all([
        cache.delete(WORKOUT_OWNER_KEY),
        cache.delete(WORKOUT_PAGE_OWNER_KEY),
      ]);
    } catch {
      await cache.put(WORKOUT_OWNER_KEY, new Response(""));
      await cache.put(WORKOUT_PAGE_OWNER_KEY, new Response(""));
    }
  } catch {
    // melhor esforço: a limpeza dos caches do SW também acontece no chamador
  }
}
