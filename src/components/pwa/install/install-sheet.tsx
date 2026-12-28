"use client";

import { IconX } from "@tabler/icons-react";
import { type RefObject, useCallback, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import type { InstallPlatform } from "./install-detect";

export type InstallGuideKind = "in-app" | "android" | "ios";

interface GuideContent {
  readonly title: string;
  readonly lead: string;
  readonly steps: readonly string[];
}

/** Passo a passo exibido na folha para cada situação (Android, iPhone/iPad, navegador interno). */
export function installGuideContent(
  guide: InstallGuideKind,
  platform: InstallPlatform,
): GuideContent {
  if (guide === "in-app") {
    return {
      title: "Abra no navegador para instalar",
      lead: "O navegador interno de apps como WhatsApp e Instagram não instala o Sulco FitApp. Abra a página no navegador do celular e toque em “Instalar app”.",
      steps:
        platform === "ios"
          ? [
              "Toque em ⋯ ou no botão de compartilhar e escolha “Abrir no Safari”.",
              "No Safari, toque em Compartilhar e depois em “Adicionar à Tela de Início”.",
              "Toque em “Adicionar”. O app abre na tela de acesso.",
            ]
          : [
              "Toque no menu ⋮ e escolha “Abrir no Chrome” ou “Abrir no navegador”.",
              "No navegador, toque em “Instalar app” e siga o passo a passo.",
            ],
    };
  }

  if (guide === "ios") {
    return {
      title: "Instalar no iPhone ou iPad",
      lead: "Pelo botão Compartilhar do navegador você adiciona o Sulco FitApp à Tela de Início.",
      steps: [
        "Toque em Compartilhar (o ícone de quadrado com a seta para cima).",
        "Role e escolha “Adicionar à Tela de Início”.",
        "Toque em “Adicionar”. O app abre na tela de acesso.",
      ],
    };
  }

  return {
    title: "Instalar no Android",
    lead: "Pelo próprio navegador você adiciona o Sulco FitApp à tela inicial.",
    steps: [
      "Toque no menu ⋮ do navegador (os três pontos no canto superior).",
      "Escolha “Instalar app” ou “Adicionar à tela inicial”.",
      "Confirme em “Instalar” ou “Adicionar”. O app abre na tela de acesso.",
    ],
  };
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface InstallSheetProps {
  readonly guide: InstallGuideKind | null;
  readonly id: string;
  readonly onClose: () => void;
  readonly open: boolean;
  readonly platform: InstallPlatform;
  /** Botão que reabre o convite: recebe o foco só depois que o fundo deixa de estar inerte. */
  readonly returnFocusTo?: RefObject<HTMLElement | null>;
  readonly tone: "dark" | "light";
}

/**
 * Folha de instruções para instalar o app (Android sem evento, iPhone/iPad e
 * navegador interno). Portal para o <body>, com foco preso, Escape, fundo inerte e
 * fechamento pelo botão ou pelo toque fora sem vazar o clique para o conteúdo atrás.
 */
export function InstallSheet({
  guide,
  id,
  onClose,
  open,
  platform,
  returnFocusTo,
  tone,
}: InstallSheetProps) {
  const titleId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const lockedOverflowRef = useRef<{ body: string; html: string } | null>(null);
  const inertElementsRef = useRef<HTMLElement[]>([]);
  const restoreFocusRef = useRef(false);

  // Fechamento pedido pela pessoa (botão, X, toque fora, Escape): o foco volta ao botão
  // na limpeza do efeito, depois de o fundo sair do modo inerte (focus() em elemento
  // dentro de [inert] é ignorado pelo navegador).
  const requestClose = useCallback(() => {
    restoreFocusRef.current = true;
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open || !guide) return;
    const panel = panelRef.current;
    const container = containerRef.current;
    panel?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)?.focus();

    lockedOverflowRef.current = {
      body: document.body.style.overflow,
      html: document.documentElement.style.overflow,
    };
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    for (const child of Array.from(document.body.children)) {
      if (child === container) continue;
      if (child instanceof HTMLElement && !child.hasAttribute("inert")) {
        child.setAttribute("inert", "");
        inertElementsRef.current.push(child);
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        requestClose();
        return;
      }
      if (event.key !== "Tab" || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      const previousOverflow = lockedOverflowRef.current;
      if (previousOverflow) {
        document.documentElement.style.overflow = previousOverflow.html;
        document.body.style.overflow = previousOverflow.body;
        lockedOverflowRef.current = null;
      }
      for (const element of inertElementsRef.current) element.removeAttribute("inert");
      inertElementsRef.current = [];
      if (restoreFocusRef.current) {
        restoreFocusRef.current = false;
        returnFocusTo?.current?.focus();
      }
    };
  }, [guide, open, requestClose, returnFocusTo]);

  if (!open || !guide) return null;
  const portalTarget = typeof document !== "undefined" ? document.body : null;
  if (!portalTarget) return null;

  const content = installGuideContent(guide, platform);

  return createPortal(
    <div
      className={`auth-install-sheet ${tone}`}
      data-install-sheet=""
      ref={containerRef}
    >
      <div
        aria-hidden="true"
        className="auth-install-sheet-overlay"
        data-install-sheet-overlay=""
        onClick={requestClose}
      />
      <div
        aria-labelledby={titleId}
        aria-modal="true"
        className="auth-install-sheet-panel"
        id={id}
        ref={panelRef}
        role="dialog"
      >
        <div className="auth-install-sheet-head">
          <div>
            <p className="auth-install-sheet-kicker">Instalar app</p>
            <h2 className="auth-install-sheet-title" id={titleId}>
              {content.title}
            </h2>
          </div>
          <button
            aria-label="Fechar"
            className="auth-install-sheet-x"
            onClick={requestClose}
            type="button"
          >
            <IconX aria-hidden="true" size={18} stroke={2} />
          </button>
        </div>
        <p className="auth-install-sheet-lead">{content.lead}</p>
        <ol className="auth-install-steps">
          {content.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <button
          className="auth-install-sheet-button"
          onClick={requestClose}
          type="button"
        >
          Fechar
        </button>
      </div>
    </div>,
    portalTarget,
  );
}
