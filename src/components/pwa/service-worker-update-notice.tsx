"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  isUpdateWaiting,
  reloadPage,
  SERVICE_WORKER_UPDATE_CHECK_THROTTLE_MS,
  SERVICE_WORKER_UPDATE_MESSAGE,
  shouldCheckForServiceWorkerUpdate,
} from "./service-worker-update";
import {
  isUpdateNoticeSuppressed,
  subscribeUpdateNoticeSuppression,
} from "./update-notice-overlay";

/**
 * Aviso não intrusivo de nova versão do PWA: detecta um service worker novo que
 * terminou de instalar com um controller existente (updatefound/installed/waiting),
 * mostra "Nova versão disponível" e só aplica com consentimento — envia SKIP_WAITING
 * ao worker em waiting e recarrega uma única vez no controllerchange. Nunca
 * recarrega sozinho (não perde formulários) e não aparece no primeiro install.
 */
export function ServiceWorkerUpdateNotice() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [updating, setUpdating] = useState(false);
  const reloadRequestedRef = useRef(false);
  const reloadedRef = useRef(false);
  const lastCheckAtRef = useRef(0);
  const dismissedWorkerRef = useRef<ServiceWorker | null>(null);

  const reloadOnce = useCallback(() => {
    if (reloadedRef.current) return;
    reloadedRef.current = true;
    reloadPage();
  }, []);

  useEffect(() => {
    if (
      process.env.NODE_ENV !== "production" ||
      !("serviceWorker" in navigator) ||
      !window.isSecureContext
    ) {
      return;
    }

    let active = true;
    let registration: ServiceWorkerRegistration | null = null;
    const watchedWorkers = new Set<ServiceWorker>();
    const cleanups: Array<() => void> = [];

    function announce(worker: ServiceWorker | null) {
      if (!active || !worker) return;
      if (!isUpdateWaiting(worker.state, Boolean(navigator.serviceWorker.controller))) {
        return;
      }
      if (dismissedWorkerRef.current && dismissedWorkerRef.current !== worker) {
        // Uma versão ainda mais nova voltou a ficar disponível: mostra de novo.
        dismissedWorkerRef.current = null;
        setDismissed(false);
      }
      if (dismissedWorkerRef.current === worker) return;
      setWaitingWorker((current) => (current === worker ? current : worker));
    }

    function watchWorker(worker: ServiceWorker | null) {
      if (!active || !worker) return;
      announce(worker);
      if (watchedWorkers.has(worker)) return;
      watchedWorkers.add(worker);
      const onWorkerStateChange = () => {
        if (!active) return;
        if (worker.state === "installed") announce(worker);
        if (worker.state === "activated") {
          // Outra janela pode ter aplicado a atualização; se o aceite já foi pedido aqui,
          // conclui o fluxo mesmo se o controllerchange não chegar.
          if (reloadRequestedRef.current) reloadOnce();
        }
        if (worker.state === "redundant") {
          if (reloadRequestedRef.current) reloadOnce();
          else setWaitingWorker((current) => (current === worker ? null : current));
        }
      };
      worker.addEventListener("statechange", onWorkerStateChange);
      cleanups.push(() => {
        worker.removeEventListener("statechange", onWorkerStateChange);
      });
    }

    function inspectRegistration() {
      if (!registration) return;
      if (registration.waiting) watchWorker(registration.waiting);
      if (registration.installing) watchWorker(registration.installing);
    }

    function onUpdateFound() {
      if (!registration) return;
      watchWorker(registration.installing);
    }

    function onControllerChange() {
      if (!reloadRequestedRef.current) return;
      reloadOnce();
    }

    function maybeCheckForUpdate() {
      if (document.visibilityState === "hidden") return;
      const now = Date.now();
      if (
        !shouldCheckForServiceWorkerUpdate(
          lastCheckAtRef.current,
          now,
          SERVICE_WORKER_UPDATE_CHECK_THROTTLE_MS,
        )
      ) {
        return;
      }
      lastCheckAtRef.current = now;
      registration?.update().catch(() => {
        // Sem rede/serviço indisponível: tenta de novo no próximo foco/visibilidade.
      });
    }

    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    document.addEventListener("visibilitychange", maybeCheckForUpdate);
    window.addEventListener("focus", maybeCheckForUpdate);

    Promise.resolve(navigator.serviceWorker.ready)
      .then((reg) => {
        if (!active) return;
        registration = reg;
        // A navegação já fez a checagem inicial do SW; só checa de novo após o throttle.
        lastCheckAtRef.current = Date.now();
        reg.addEventListener("updatefound", onUpdateFound);
        cleanups.push(() => reg.removeEventListener("updatefound", onUpdateFound));
        inspectRegistration();
      })
      .catch(() => {
        // Sem registro ativo: nada a avisar.
      });

    return () => {
      active = false;
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      document.removeEventListener("visibilitychange", maybeCheckForUpdate);
      window.removeEventListener("focus", maybeCheckForUpdate);
      for (const cleanup of cleanups) cleanup();
    };
  }, [reloadOnce]);

  const handleUpdate = useCallback(() => {
    if (!waitingWorker) return;
    reloadRequestedRef.current = true;
    if (waitingWorker.state !== "installed") {
      // Outra janela já aplicou a atualização (worker activated/redundant): não há novo
      // controllerchange para esperar; recarrega uma vez para pegar o build já ativo.
      reloadOnce();
      return;
    }
    setUpdating(true);
    try {
      waitingWorker.postMessage(SERVICE_WORKER_UPDATE_MESSAGE);
    } catch {
      reloadOnce();
    }
  }, [reloadOnce, waitingWorker]);

  const handleDismiss = useCallback(() => {
    dismissedWorkerRef.current = waitingWorker;
    setDismissed(true);
  }, [waitingWorker]);

  const showNotice = Boolean(waitingWorker) && !dismissed;
  const suppressed = useSyncExternalStore(
    subscribeUpdateNoticeSuppression,
    isUpdateNoticeSuppressed,
    () => false,
  );

  return (
    <div
      aria-atomic="true"
      aria-live="polite"
      className={`pwa-update-notice${showNotice ? "" : " pwa-update-notice-idle"}${suppressed ? " pwa-update-notice-suppressed" : ""}`}
      role="status"
    >
      {showNotice ? (
        <>
          <div className="pwa-update-notice-copy">
            <p className="pwa-update-notice-title">Nova versão disponível</p>
            <p className="pwa-update-notice-text">
              Atualize para carregar as melhorias mais recentes. Salve o que estiver
              preenchendo antes.
            </p>
          </div>
          <div className="pwa-update-notice-actions">
            <button
              className="pwa-update-notice-later"
              onClick={handleDismiss}
              type="button"
            >
              Depois
            </button>
            <button
              className="pwa-update-notice-update"
              disabled={updating}
              onClick={handleUpdate}
              type="button"
            >
              {updating ? "Atualizando..." : "Atualizar"}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
