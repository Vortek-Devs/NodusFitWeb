"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { detectStandalone } from "./opening-config";
import { standaloneCompatTarget } from "./standalone-compat";

/**
 * Mesma regra do script inline de compatibilidade, aplicada nas navegações internas
 * do Next (logout via router.replace("/acesso"), voltar da recuperação de senha, logo
 * para "/"): no PWA instalado o documento cai em /acesso-pwa com a query preservada.
 */
export function PwaStandaloneCompat() {
  const pathname = usePathname();

  useEffect(() => {
    const matchMedia =
      typeof window.matchMedia === "function"
        ? window.matchMedia.bind(window)
        : undefined;
    const navigatorStandalone = (window.navigator as Navigator & { standalone?: boolean })
      .standalone;
    const target = standaloneCompatTarget({
      pathname: pathname || window.location.pathname,
      search: window.location.search,
      hash: window.location.hash,
      standalone: detectStandalone(matchMedia, navigatorStandalone),
    });
    if (target) window.location.replace(target);
  }, [pathname]);

  return null;
}
