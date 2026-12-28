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
  // Mantém o CTA no DOM enquanto o foco é movido para o heading no appinstalled.
  const [focusHold, setFocusHold] = useState(false);
  const sheetId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const installedRef = useRef(false);
  // Trava novos toques enquanto o pedido nativo (prompt + userChoice) está em andamento.
  const promptInFlightRef = useRef(false);

  useEffect(() => {
    const matchMedia =
      typeof window.matchMedia === "function"
        ? window.matchMedia.bind(window)
        : undefined;
    const navigatorStandalone = (window.navigator as Navigator & { standalone?: boolean })
      .standalone;

    function moveFocusBeforeCtaLeaves() {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement)) return;
      const trigger = triggerRef.current;
      const sheetElement = document.querySelector<HTMLElement>("[data-install-sheet]");
      const focusInTrigger = Boolean(
        trigger && (active === trigger || trigger.contains(active)),
      );
      const focusInSheet = Boolean(sheetElement?.contains(active));

      if (focusInSheet) {
        // Com a folha aberta o heading está no fundo inerte: segura o CTA no DOM,
        // fecha a folha (a limpeza dela tira o inert) e só então o efeito de
        // focusHold move o foco e libera o desmonte do CTA.
        setFocusHold(true);
        setSheet(null);
        return;
      }
      if (focusInTrigger) {
        // Sem folha aberta o heading não está inerte: move o foco antes de o CTA sair.
        document.getElementById(ACCESS_HEADING_ID)?.focus();
      }
    }

    const unsubscribe = subscribeInstallPrompt((state) => {
      if (state.installed && !installedRef.current) {
        installedRef.current = true;
        setAnnouncement(INSTALLED_ANNOUNCEMENT);
        moveFocusBeforeCtaLeaves();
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
      // markPwaInstalled notifica o subscribe acima, que confere se o foco está no
      // CTA/folha e o move antes de o botão sair do DOM (sem foco no CTA, nada muda).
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
    if (focusHold) {
      // A folha precisa sair primeiro; a limpeza do efeito dela (que tira o inert do
      // fundo) roda antes deste efeito. Só então o heading recebe o foco e o CTA pode
      // ser desmontado — o foco já está fora dele.
      if (sheet !== null) return;
      document.getElementById(ACCESS_HEADING_ID)?.focus();
      setFocusHold(false);
      return;
    }
    if (sheet !== null) setSheet(null);
  }, [focusHold, installed, sheet]);

  // O foco volta ao botão pela limpeza do efeito da folha, depois de o fundo sair do
  // modo inerte (ver InstallSheet/returnFocusTo).
  const closeSheet = useCallback(() => setSheet(null), []);

  const visible =
    environment.mounted &&
    canOfferInstall(
      environment.platform,
      environment.standalone,
      environment.installed && !focusHold,
    );

  const directPrompt =
    environment.platform === "android" &&
    !environment.inAppBrowser &&
    environment.hasPrompt;

  async function handleTriggerClick() {
    // Com o diálogo nativo aberto (ou o userChoice ainda pendente), um segundo toque
    // não pode cair no passo a passo e abrir a folha atrás do diálogo.
    if (promptInFlightRef.current) return;
    if (directPrompt) {
      const event = consumeInstallPrompt();
      if (event) {
        promptInFlightRef.current = true;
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
        } finally {
          // Solta a trava no aceite, na recusa ou no erro.
          promptInFlightRef.current = false;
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
