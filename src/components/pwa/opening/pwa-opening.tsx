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
 * Só toca no PWA instalado (display-mode: standalone) ao abrir /acesso a frio; no
 * navegador comum não toca. Camada decorativa (aria-hidden), sem foco e sem áudio.
 * A marca <html data-pwa-opening> vem do script inline do layout; sem JS o acesso
 * aparece direto. Se o quadro ou o desenho falhar, a abertura é dispensada na hora.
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

    if (decision === "skip") {
      doc.removeAttribute(PWA_OPENING_ATTRIBUTE);
      setRendered(false);
      return;
    }

    markOpeningPlayed(storage);
    doc.setAttribute(PWA_OPENING_ATTRIBUTE, "playing");
    const releaseNavigation = holdPwaOpeningNavigation();
    const root = rootRef.current;
    const svg = svgRef.current;
    const phrase = phraseRef.current;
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
      });
      if (phrase) {
        phrase.style.top = `${Math.round(height * 0.57)}px`;
        phrase.style.opacity = still ? "1" : String(openingPhraseOpacity(t));
      }
    };

    // Adianta o download da logo aprovada, usada na troca a ~2 s.
    try {
      const preload = new window.Image();
      preload.src = OPENING_LOGO_HREF;
    } catch {
      // Pré-carregamento é só otimização.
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
        rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
      // Se o relógio de quadros não andar (aba congelada, rAF ausente na prática), dispensa.
      timers.push(
        window.setTimeout(() => {
          if (frames === 0) finish();
        }, PWA_OPENING_FIRST_FRAME_TIMEOUT_MS),
      );
      // Entrada completa (~3 s), saída (~0,3 s) e teto rígido caso algum temporizador falhe.
      timers.push(
        window.setTimeout(beginLeaving, Math.round(OPENING_INTRO_SECONDS * 1000)),
      );
      timers.push(
        window.setTimeout(
          finish,
          Math.round((OPENING_INTRO_SECONDS + OPENING_EXIT_SECONDS) * 1000),
        ),
      );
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
      doc.removeAttribute(PWA_OPENING_ATTRIBUTE);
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
