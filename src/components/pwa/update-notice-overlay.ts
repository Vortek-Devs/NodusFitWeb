"use client";

type Listener = () => void;

const openOverlays = new Map<string, boolean>();
const listeners = new Set<Listener>();

/**
 * Overlays com modal aberto no shell Personal (gaveta e folha de conta) ocultam o
 * aviso de atualização do PWA enquanto estão abertos e o liberam ao fechar.
 */
export function setUpdateNoticeOverlayOpen(id: string, open: boolean) {
  const current = openOverlays.get(id) ?? false;
  if (current === open) return;
  if (open) openOverlays.set(id, true);
  else openOverlays.delete(id);
  for (const listener of listeners) listener();
}

export function isUpdateNoticeSuppressed() {
  return openOverlays.size > 0;
}

export function subscribeUpdateNoticeSuppression(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
