"use client";

import { IconDownload } from "@tabler/icons-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  canOfferInstall,
  detectInstallPlatform,
  type InstallPlatform,
  isInAppBrowser,
  isStandaloneDisplay,
} from "./install-detect";
import {
  type BeforeInstallPromptEventLike,
  captureInstallPrompt,
  consumeInstallPrompt,
  markPwaInstalled,
  readInstallPromptState,
  subscribeInstallPrompt,
} from "./install-prompt-store";
import { type InstallGuideKind, InstallSheet } from "./install-sheet";

interface InstallEnvironmentState {
  readonly mounted: boolean;
  readonly platform: InstallPlatform;
  readonly inAppBrowser: boolean;
  readonly standalone: boolean;
  readonly hasPrompt: boolean;
  readonly installed: boolean;
}

const INITIAL_ENVIRONMENT: InstallEnvironmentState = {
  mounted: false,
  platform: "other",
  inAppBrowser: false,
  standalone: false,
  hasPrompt: false,
  installed: false,
};

/**
 * Botão secundário "Instalar app" da tela de Acesso (/acesso), só em celular/tablet:
 * Android usa o beforeinstallprompt capturado cedo (uma vez; depois cai no passo a
 * passo), iPhone/iPad e navegador interno mostram a folha de instruções. Não aparece
 * no modo app (standalone) nem depois de appinstalled.
 */
export function InstallAppCta({ tone }: { tone: "dark" | "light" }) {
  const [environment, setEnvironment] = useState(INITIAL_ENVIRONMENT);
  const [sheet, setSheet] = useState<{ guide: InstallGuideKind } | null>(null);
  const sheetId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const matchMedia =
      typeof window.matchMedia === "function"
        ? window.matchMedia.bind(window)
        : undefined;
    const navigatorStandalone = (window.navigator as Navigator & { standalone?: boolean })
      .standalone;

    const unsubscribe = subscribeInstallPrompt((state) => {
      setEnvironment((current) => ({
        ...current,
        hasPrompt: state.hasPrompt,
        installed: state.installed,
      }));
    });

    const sync = () => {
      const userAgent = window.navigator.userAgent || "";
      const platform = detectInstallPlatform({
        userAgent,
        platform: window.navigator.platform,
        maxTouchPoints: window.navigator.maxTouchPoints,
      });
      const promptState = readInstallPromptState();
      setEnvironment({
        mounted: true,
        platform,
        inAppBrowser: isInAppBrowser(userAgent),
        standalone: isStandaloneDisplay(matchMedia, navigatorStandalone),
        hasPrompt: promptState.hasPrompt,
        installed: promptState.installed,
      });
    };
    sync();

    // Rede de segurança além do script inline: captura o que chegar depois de montar.
    function onBeforeInstallPrompt(event: Event) {
      event.preventDefault();
      captureInstallPrompt(event as unknown as BeforeInstallPromptEventLike);
    }
    function onAppInstalled() {
      markPwaInstalled();
    }
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);

    let displayMode: MediaQueryList | null = null;
    try {
      displayMode = matchMedia?.("(display-mode: standalone)") ?? null;
      displayMode?.addEventListener?.("change", sync);
    } catch {
      displayMode = null;
    }

    return () => {
      unsubscribe();
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
      try {
        displayMode?.removeEventListener?.("change", sync);
      } catch {
        // Navegador sem remoção compatível do listener de mídia.
      }
    };
  }, []);

  const installed = environment.installed;
  useEffect(() => {
    if (installed) setSheet(null);
  }, [installed]);

  // O foco volta ao botão pela limpeza do efeito da folha, depois de o fundo sair do
  // modo inerte (ver InstallSheet/returnFocusTo).
  const closeSheet = useCallback(() => setSheet(null), []);

  const visible =
    environment.mounted &&
    canOfferInstall(environment.platform, environment.standalone, environment.installed);
  if (!visible) return null;

  const directPrompt =
    environment.platform === "android" &&
    !environment.inAppBrowser &&
    environment.hasPrompt;

  async function handleTriggerClick() {
    if (directPrompt) {
      const event = consumeInstallPrompt();
      if (event) {
        try {
          await event.prompt();
          try {
            await event.userChoice;
          } catch {
            // Recusa/indisponível: o evento já foi consumido e o próximo toque cai no passo a passo.
          }
          return;
        } catch {
          // Evento inválido ou expirado: abre o passo a passo do Android.
          setSheet({ guide: "android" });
          return;
        }
      }
    }
    if (environment.inAppBrowser) {
      setSheet({ guide: "in-app" });
    } else if (environment.platform === "ios") {
      setSheet({ guide: "ios" });
    } else {
      setSheet({ guide: "android" });
    }
  }

  return (
    <div className="auth-install-area">
      <button
        aria-controls={sheet ? sheetId : undefined}
        aria-expanded={sheet ? true : undefined}
        aria-haspopup={directPrompt ? undefined : "dialog"}
        className={`auth-install-trigger ${tone}`}
        onClick={() => void handleTriggerClick()}
        ref={triggerRef}
        type="button"
      >
        <IconDownload aria-hidden="true" size={18} stroke={1.8} />
        <span>Instalar app</span>
      </button>
      <InstallSheet
        guide={sheet?.guide ?? null}
        id={sheetId}
        onClose={closeSheet}
        open={sheet !== null}
        platform={environment.platform}
        returnFocusTo={triggerRef}
        tone={tone}
      />
    </div>
  );
}
