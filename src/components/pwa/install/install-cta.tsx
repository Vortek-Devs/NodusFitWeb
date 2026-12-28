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

/** Anúncio para leitor de tela quando o app termina de instalar (o botão some). */
export const INSTALLED_ANNOUNCEMENT = "Sulco FitApp instalado.";
/** Heading persistente da tela de acesso (AccessAuthClient), focável por script. */
const ACCESS_HEADING_ID = "auth-panel-heading";

/**
 * Botão secundário "Instalar app" da tela de Acesso (/acesso), só em celular/tablet:
 * Android usa o beforeinstallprompt capturado cedo (uma vez; depois cai no passo a
 * passo), iPhone/iPad e navegador interno mostram a folha de instruções. Não aparece
 * no modo app (standalone) nem depois de appinstalled.
 */
export function InstallAppCta({ tone }: { tone: "dark" | "light" }) {
  const [environment, setEnvironment] = useState(INITIAL_ENVIRONMENT);
  const [sheet, setSheet] = useState<{ guide: InstallGuideKind } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const sheetId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const installedRef = useRef(false);
  const focusReturnPendingRef = useRef(false);

  useEffect(() => {
    const matchMedia =
      typeof window.matchMedia === "function"
        ? window.matchMedia.bind(window)
        : undefined;
    const navigatorStandalone = (window.navigator as Navigator & { standalone?: boolean })
      .standalone;

    const unsubscribe = subscribeInstallPrompt((state) => {
      if (state.installed && !installedRef.current) {
        installedRef.current = true;
        setAnnouncement(INSTALLED_ANNOUNCEMENT);
      } else {
        installedRef.current = state.installed;
      }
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
      installedRef.current = promptState.installed;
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
      // Se o foco estava no botão ou na folha (portal), guarda a intenção de movê-lo
      // para um elemento persistente da tela antes de o CTA sumir. Sem foco no CTA,
      // não rouba o foco de quem está em outro campo.
      const active = document.activeElement;
      const trigger = triggerRef.current;
      const sheetElement = document.querySelector<HTMLElement>("[data-install-sheet]");
      const focusInCta =
        active instanceof HTMLElement &&
        ((trigger !== null && (active === trigger || trigger.contains(active))) ||
          Boolean(sheetElement?.contains(active)));
      if (focusInCta) focusReturnPendingRef.current = true;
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
    if (!installed) return;
    setSheet(null);
    if (!focusReturnPendingRef.current) return;
    focusReturnPendingRef.current = false;
    // Quando a folha estava aberta, a limpeza do efeito dela (que tira o inert do
    // fundo) roda antes deste efeito; o heading da tela de acesso é persistente e
    // recebe tabIndex -1, então o foco não cai no body.
    document.getElementById(ACCESS_HEADING_ID)?.focus();
  }, [installed]);

  // O foco volta ao botão pela limpeza do efeito da folha, depois de o fundo sair do
  // modo inerte (ver InstallSheet/returnFocusTo).
  const closeSheet = useCallback(() => setSheet(null), []);

  const visible =
    environment.mounted &&
    canOfferInstall(environment.platform, environment.standalone, environment.installed);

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
    <>
      {/* Fica no DOM depois que o botão some (appinstalled): o leitor de tela ouve o resultado. */}
      <p aria-atomic="true" aria-live="polite" className="auth-sr-only" role="status">
        {announcement}
      </p>
      {visible ? (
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
      ) : null}
    </>
  );
}
