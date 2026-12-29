// Auxiliares puros do aviso de atualização do PWA (testáveis sem navegador real).
export const SERVICE_WORKER_UPDATE_MESSAGE = { type: "SKIP_WAITING" } as const;

/** Intervalo mínimo entre checagens manuais de registration.update() em foco/visibilidade. */
export const SERVICE_WORKER_UPDATE_CHECK_THROTTLE_MS = 60_000;

/**
 * Só existe atualização a avisar quando o worker novo terminou de instalar
 * ("installed") e já há um controller (uma versão anterior estava controlando a página).
 * No primeiro install não há controller: nada de aviso.
 */
export function isUpdateWaiting(
  workerState: ServiceWorkerState | null | undefined,
  hasController: boolean,
): boolean {
  return workerState === "installed" && hasController;
}

/** Throttle simples para registration.update() disparado por foco/visibilitychange. */
export function shouldCheckForServiceWorkerUpdate(
  lastCheckedAt: number,
  now: number,
  throttleMs: number = SERVICE_WORKER_UPDATE_CHECK_THROTTLE_MS,
): boolean {
  if (!Number.isFinite(now)) return false;
  if (lastCheckedAt <= 0) return true;
  return now - lastCheckedAt >= throttleMs;
}

/** Campo em edição (o aviso se esconde enquanto a pessoa digita para não cobrir campos). */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  const element = target as { tagName?: unknown; isContentEditable?: unknown };
  if (element.isContentEditable === true) return true;
  return (
    element.tagName === "INPUT" ||
    element.tagName === "TEXTAREA" ||
    element.tagName === "SELECT"
  );
}

/** Isolado para os testes observarem o reload; em produção recarrega a página atual. */
export function reloadPage(): void {
  window.location.reload();
}
