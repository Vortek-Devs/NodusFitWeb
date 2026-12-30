/**
 * Logout do Aluno: usa o signOut existente do Better Auth e volta para a rota de
 * acesso com navegação de documento (o compat standalone do PWA decide o destino).
 */
export function navigateToAccess(): void {
  // O cache do service worker pode guardar a página personalizada do treino (HTML com o
  // aluno da sessão): apaga antes de sair para o próximo aluno do aparelho não recebê-la.
  const clear = clearServiceWorkerCaches();
  if (clear) void clear.finally(() => window.location.assign("/acesso"));
  else window.location.assign("/acesso");
}

/** Apaga os caches do service worker desta tela (prefixo novo e o do experimento antigo). */
export function clearServiceWorkerCaches(): Promise<void> | null {
  try {
    if (typeof caches === "undefined") return null;
    return caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith("nodusfit-treino-") ||
                key.startsWith("nodusfit-offline-spike-"),
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => undefined)
      .catch(() => undefined);
  } catch {
    return null;
  }
}
