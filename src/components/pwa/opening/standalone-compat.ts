// Compatibilidade de rota do PWA instalado (D-F0-7): instalações antigas abrem em
// "/" ou "/acesso"; somente em standalone elas caem em /acesso-pwa preservando a query
// string. O navegador comum não muda nada e /acesso-pwa nunca redireciona (sem laço).
export const PWA_ACCESS_PATHNAME = "/acesso-pwa";

/** Rotas antigas que, no PWA instalado, levam para PWA_ACCESS_PATHNAME. */
export const PWA_STANDALONE_COMPAT_PATHNAMES = ["/", "/acesso"] as const;

export interface StandaloneCompatEnvironment {
  readonly pathname: string;
  readonly search?: string;
  readonly hash?: string;
  readonly standalone: boolean;
}

export function normalizeCompatPathname(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

/** Destino do redirecionamento de compatibilidade, ou null quando não há redirect. */
export function standaloneCompatTarget(env: StandaloneCompatEnvironment): string | null {
  if (!env.standalone) return null;
  const pathname = normalizeCompatPathname(env.pathname);
  const search = env.search ?? "";
  if (pathname === "/") {
    // O hash de "/" é âncora da landing e não faz sentido no acesso.
    return `${PWA_ACCESS_PATHNAME}${search}`;
  }
  if (pathname === "/acesso") {
    return `${PWA_ACCESS_PATHNAME}${search}${env.hash ?? ""}`;
  }
  return null;
}

/**
 * Script inline do layout, antes da abertura e antes do React: em standalone, "/" e
 * "/acesso" viram /acesso-pwa com location.replace (não empilha histórico). Sem JS o
 * navegador segue em /acesso, que continua funcional no desktop.
 */
export function buildPwaStandaloneCompatScript(): string {
  return `(function(){try{var p=location.pathname.replace(/\\/+$/,"")||"/";if(p!=="/"&&p!=="/acesso")return;var s=(typeof window.matchMedia==="function"&&window.matchMedia("(display-mode: standalone)").matches)||window.navigator.standalone===true;if(!s)return;location.replace("${PWA_ACCESS_PATHNAME}"+location.search+(p==="/acesso"?location.hash:""))}catch(e){}})();`;
}
