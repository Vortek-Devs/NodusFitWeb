// Regras da abertura animada do PWA instalado (Sulco FitApp).
// A sequência "a pista vira a logo" (etapa-3.html, aprovada em 23/12/2026) só toca no
// PWA instalado (display-mode: standalone) ao abrir /acesso-pwa a frio, uma vez por
// sessão da página. No navegador comum nada toca, em nenhuma rota; em /acesso e / o
// PWA instalado só é redirecionado para /acesso-pwa (sem abertura dupla).

import { OPENING_EXIT_SECONDS, OPENING_INTRO_SECONDS } from "./opening-scene";
import { PWA_ACCESS_PATHNAME } from "./standalone-compat";

/** Rota inicial do PWA instalado (start_url do manifest). */
export const PWA_OPENING_PATHNAME = PWA_ACCESS_PATHNAME;
/** Marca na sessão da página: a abertura já tocou nesta aba/janela. */
export const PWA_OPENING_PLAYED_KEY = "sulco-pwa-opening-played";
/** Atributo em <html> que, aplicado antes da primeira pintura, mostra a camada e esconde o acesso. */
export const PWA_OPENING_ATTRIBUTE = "data-pwa-opening";
/** Tempo fixo da logo formada no movimento reduzido antes de dispensar. */
export const PWA_OPENING_REDUCED_HOLD_SECONDS = 1.2;
/** Se o primeiro quadro não chegar até aqui, o relógio de animação falhou: dispensa. */
export const PWA_OPENING_FIRST_FRAME_TIMEOUT_MS = 500;
/** Folga após entrada + saída: teto rígido caso algum temporizador/quadro falhe. */
export const PWA_OPENING_SLACK_SECONDS = 1.2;
export const PWA_OPENING_HARD_LIMIT_MS = Math.round(
  (OPENING_INTRO_SECONDS + OPENING_EXIT_SECONDS + PWA_OPENING_SLACK_SECONDS) * 1000,
);
/** Teto do script inline (sem React): nunca deixa o conteúdo escondido além disso. */
export const PWA_OPENING_BOOTSTRAP_TIMEOUT_MS = PWA_OPENING_HARD_LIMIT_MS + 500;

export type PwaOpeningMode = "full" | "formed";
export type PwaOpeningDecision = PwaOpeningMode | "skip";

export interface PwaOpeningEnvironment {
  readonly standalone: boolean;
  readonly pathname: string;
  readonly alreadyPlayed: boolean;
  readonly reducedMotion: boolean;
}

/** Decide se a abertura toca e como: completa, só logo formada (movimento reduzido) ou nada. */
export function decidePwaOpening(env: PwaOpeningEnvironment): PwaOpeningDecision {
  if (!env.standalone) return "skip";
  if (normalizePathname(env.pathname) !== PWA_OPENING_PATHNAME) return "skip";
  if (env.alreadyPlayed) return "skip";
  return env.reducedMotion ? "formed" : "full";
}

function normalizePathname(pathname: string) {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

type MatchMediaLike = (query: string) => { matches: boolean };

/** PWA instalado: display-mode standalone no Chrome/Android ou navigator.standalone no iOS. */
export function detectStandalone(
  matchMedia: MatchMediaLike | undefined,
  navigatorStandalone: unknown,
): boolean {
  if (navigatorStandalone === true) return true;
  return Boolean(matchMedia?.("(display-mode: standalone)")?.matches);
}

export function detectReducedMotion(matchMedia: MatchMediaLike | undefined): boolean {
  return Boolean(matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
}

export interface OpeningSessionStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function readOpeningPlayed(
  storage: OpeningSessionStorage | null | undefined,
): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(PWA_OPENING_PLAYED_KEY) === "1";
  } catch {
    return false;
  }
}

export function markOpeningPlayed(
  storage: OpeningSessionStorage | null | undefined,
): void {
  if (!storage) return;
  try {
    storage.setItem(PWA_OPENING_PLAYED_KEY, "1");
  } catch {
    // Sem storage (modo privado restrito): toca uma vez por carregamento e segue.
  }
}

/**
 * Script inline colocado no início do <body>: marca <html data-pwa-opening="pending">
 * antes da primeira pintura para a camada preta cobrir o acesso e não haver flash do
 * login. Sem JS nada é marcado e o conteúdo de /acesso aparece normalmente. Se o
 * restante do JS falhar, o temporizador abaixo remove a marca e libera o conteúdo —
 * mas só quando o valor ainda é "pending": depois que o React assume ("playing"), quem
 * controla o fim da abertura é a própria animação (não cortar aos 5 s).
 */
export function buildPwaOpeningBootstrapScript(): string {
  return `(function(){try{var d=document.documentElement;if(location.pathname!=="${PWA_OPENING_PATHNAME}")return;var s=(typeof window.matchMedia==="function"&&window.matchMedia("(display-mode: standalone)").matches)||window.navigator.standalone===true;if(!s)return;var r=false;try{r=window.sessionStorage.getItem("${PWA_OPENING_PLAYED_KEY}")==="1"}catch(e){}if(r)return;d.setAttribute("${PWA_OPENING_ATTRIBUTE}","pending");window.setTimeout(function(){if(d.getAttribute("${PWA_OPENING_ATTRIBUTE}")==="pending")d.removeAttribute("${PWA_OPENING_ATTRIBUTE}")},${PWA_OPENING_BOOTSTRAP_TIMEOUT_MS})}catch(e){}})();`;
}
