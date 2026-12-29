"use client";

import { useEffect, useRef, useState } from "react";
import {
  decidePwaOpening,
  detectReducedMotion,
  detectStandalone,
  markOpeningPlayed,
  PWA_OPENING_ATTRIBUTE,
  PWA_OPENING_FIRST_FRAME_TIMEOUT_MS,
  PWA_OPENING_HARD_LIMIT_MS,
  PWA_OPENING_REDUCED_HOLD_SECONDS,
  readOpeningPlayed,
} from "./opening-config";
import { holdPwaOpeningNavigation } from "./opening-gate";
import {
  drawOpeningScene,
  OPENING_EXIT_SECONDS,
  OPENING_FORMED_TIME,
  OPENING_INTRO_SECONDS,
  OPENING_LOGO_HREF,
  openingPhraseOpacity,
} from "./opening-scene";

const PHRASE = "Entrando na sua conta";

function readSessionStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Abertura animada "a pista vira a logo" (etapa-3.html aprovada em 23/12/2026).
 * Só toca no PWA instalado (display-mode: standalone) ao abrir /acesso-pwa a frio; no
 * navegador comum não toca. Camada decorativa (aria-hidden), sem foco e sem áudio.
 * Depende da marca <html data-pwa-opening="pending"> deixada pelo script inline do
 * layout; sem JS (ou se a marca já não estiver pendente) o acesso aparece direto.
 * Se o quadro ou o desenho falhar, a abertura é dispensada na hora.
 */
export function PwaOpening() {
  // SSR e primeira renderização do cliente incluem a camada (o CSS só a mostra quando
  // <html data-pwa-opening> está presente). Depois do efeito, some se não for o caso.
  const [rendered, setRendered] = useState(true);
  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const phraseRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const doc = document.documentElement;
    const matchMedia =
      typeof window.matchMedia === "function"
        ? window.matchMedia.bind(window)
        : undefined;
    const storage = readSessionStorage();
    const navigatorStandalone = (window.navigator as Navigator & { standalone?: boolean })
      .standalone;
    const decision = decidePwaOpening({
      standalone: detectStandalone(matchMedia, navigatorStandalone),
      pathname: window.location.pathname,
      alreadyPlayed: readOpeningPlayed(storage),
      reducedMotion: detectReducedMotion(matchMedia),
    });
    // Marca que o script inline deixou na primeira pintura. Só começa quando ela ainda
    // está "pending"; se já não for "pending" ou tiver sumido (ex.: o teto inline de
    // 5 s liberou o login antes da hidratação), não inicia nem volta a cobrir o conteúdo.
    const bootstrapMark = doc.getAttribute(PWA_OPENING_ATTRIBUTE);

    if (decision === "skip") {
      doc.removeAttribute(PWA_OPENING_ATTRIBUTE);
      setRendered(false);
      return;
    }
    if (bootstrapMark !== "pending") {
      setRendered(false);
      return;
    }

    doc.setAttribute(PWA_OPENING_ATTRIBUTE, "playing");
    const releaseNavigation = holdPwaOpeningNavigation();
    const root = rootRef.current;
    const svg = svgRef.current;
    const phrase = phraseRef.current;
    const logoReady = { current: false };
    let finished = false;
    let rafId: number | null = null;
    const timers: number[] = [];

    const clearTimers = () => {
      for (const id of timers) window.clearTimeout(id);
      timers.length = 0;
    };
    const stopRaf = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimers();
      stopRaf();
      // A marca de "já tocou" só é gravada ao concluir (ou falhar de vez): no StrictMode
      // de desenvolvimento o efeito monta-desmonta-monta e a abertura não pode sumir.
      markOpeningPlayed(storage);
      doc.removeAttribute(PWA_OPENING_ATTRIBUTE);
      setRendered(false);
      releaseNavigation();
    };
    const beginLeaving = () => {
      root?.classList.add("is-leaving");
    };
    const draw = (t: number, still: boolean) => {
      if (!svg) throw new Error("PWA_OPENING_SVG_MISSING");
      const width = window.innerWidth || 390;
      const height = window.innerHeight || 844;
      svg.setAttribute("width", String(width));
      svg.setAttribute("height", String(height));
      svg.innerHTML = drawOpeningScene(t, {
        width,
        height,
        light: false,
        still,
        logoHref: OPENING_LOGO_HREF,
        logoReady: logoReady.current,
      });
      if (phrase) {
        phrase.style.top = `${Math.round(height * 0.57)}px`;
        phrase.style.opacity = still ? "1" : String(openingPhraseOpacity(t));
      }
    };

    // Pré-carrega e decodifica a logo aprovada desde o início; a troca (~2,02 s) só
    // acontece quando ela está pronta — até lá (ou se falhar) ficam os contornos
    // vetoriais já formados, sem buraco no lugar da logo.
    try {
      const image = new window.Image();
      const ready = () => {
        logoReady.current = true;
      };
      image.onload = ready;
      image.onerror = () => {
        logoReady.current = false;
      };
      image.src = OPENING_LOGO_HREF;
      if (typeof image.decode === "function") {
        image.decode().then(ready, () => undefined);
      }
    } catch {
      // Sem pré-carga o desenho segue com os contornos vetoriais da logo.
    }

    const runFormed = () => {
      // Movimento reduzido (ou sem requestAnimationFrame): logo formada por breve instante.
      root?.classList.add("is-still");
      try {
        draw(OPENING_FORMED_TIME, true);
      } catch {
        finish();
        return;
      }
      timers.push(
        window.setTimeout(
          beginLeaving,
          Math.round(PWA_OPENING_REDUCED_HOLD_SECONDS * 1000),
        ),
      );
      timers.push(
        window.setTimeout(
          finish,
          Math.round((PWA_OPENING_REDUCED_HOLD_SECONDS + OPENING_EXIT_SECONDS) * 1000),
        ),
      );
      timers.push(window.setTimeout(finish, PWA_OPENING_HARD_LIMIT_MS));
    };

    const runFull = () => {
      let t = 0;
      let last: number | null = null;
      let frames = 0;
      let exiting = false;
      let leaveStartedAt = 0;
      try {
        draw(0, false);
      } catch {
        finish();
        return;
      }
      const tick = (now: number) => {
        if (finished) return;
        frames += 1;
        const dt = last === null ? 0 : Math.min(0.05, (now - last) / 1000);
        last = now;
        t += dt;
        try {
          draw(t, false);
        } catch {
          finish();
          return;
        }
        if (!exiting && t >= OPENING_INTRO_SECONDS) {
          // A saída começa quando a sequência inteira (até a troca pela logo) terminou,
          // e não pelo relógio de parede: em aparelho lento (abaixo de ~20 fps) a cena
          // não sai antes de a logo aparecer.
          exiting = true;
          leaveStartedAt = now;
          beginLeaving();
        }
        if (exiting && now - leaveStartedAt >= OPENING_EXIT_SECONDS * 1000) {
          finish();
          return;
        }
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
      // Se o relógio de quadros não andar, dispensa em vez de prender o login.
      timers.push(
        window.setTimeout(() => {
          if (frames === 0) finish();
        }, PWA_OPENING_FIRST_FRAME_TIMEOUT_MS),
      );
      // Teto rígido: nenhuma falha de quadro/temporizador segura o login além disso.
      timers.push(window.setTimeout(finish, PWA_OPENING_HARD_LIMIT_MS));
    };

    if (decision === "formed" || typeof window.requestAnimationFrame !== "function") {
      runFormed();
    } else {
      runFull();
    }

    return () => {
      if (finished) return;
      finished = true;
      clearTimers();
      stopRaf();
      // StrictMode/next dev executa o efeito de novo em seguida: devolve a marca
      // "pending" para o segundo mount retomar a abertura. Num unmount real, o
      // temporizador inline (ou uma nova navegação) limpa a marca e libera o conteúdo.
      if (doc.getAttribute(PWA_OPENING_ATTRIBUTE) === "playing") {
        doc.setAttribute(PWA_OPENING_ATTRIBUTE, "pending");
      }
      releaseNavigation();
    };
  }, []);

  if (!rendered) return null;

  return (
    <div
      aria-hidden="true"
      className="pwa-opening"
      data-pwa-opening-layer=""
      ref={rootRef}
    >
      <svg
        aria-hidden="true"
        className="pwa-opening-scene"
        focusable="false"
        ref={svgRef}
      />
      <p className="pwa-opening-phrase" ref={phraseRef}>
        {PHRASE}
      </p>
    </div>
  );
}
