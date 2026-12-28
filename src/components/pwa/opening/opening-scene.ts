// Cena SVG da abertura "a pista vira a logo", portada de
// retomada-2026-12-22/b40-loading/etapa-3.html (base web aprovada pelo usuário em 23/12/2026).
// Sem three.js, vídeo ou áudio: são contornos SVG recalculados a cada quadro.
// O app (work/app-ref/src/components/opening-animation/geometry.ts) usa a mesma matemática;
// este port mantém as fórmulas do HTML aprovado e troca o PNG embutido em data URI pelo
// arquivo aprovado em public/brand/sulco-fitapp-logo.png (mesmo SHA-256 9db2b8ad...).
import { OPENING_PIECES } from "./opening-pieces";

export const OPENING_LOGO = { width: 427, height: 181 } as const;
/** Logo aprovada; o mesmo arquivo embutido em data URI no etapa-3.html. */
export const OPENING_LOGO_HREF = "/brand/sulco-fitapp-logo.png";

export const OPENING_INTRO_SECONDS = 3;
export const OPENING_FORMED_TIME = 3;
export const OPENING_EXIT_SECONDS = 0.3;

export interface OpeningSceneOptions {
  width: number;
  height: number;
  /** Tema claro do HTML aprovado (área Aluno); o overlay do acesso é sempre escuro. */
  light: boolean;
  /** Sem o brilho que percorre a linha do chão (movimento reduzido). */
  still: boolean;
  /** Caminho ou URL da logo aprovada usada na troca final. */
  logoHref: string;
  /**
   * false enquanto a logo aprovada ainda não carregou/decodificou: a cena mantém os
   * contornos vetoriais já formados no lugar da imagem, sem buraco na troca.
   * Ausente equivale a true (base HTML aprovada sempre tinha a imagem embutida).
   */
  logoReady?: boolean;
}

export interface OpeningLayout {
  readonly W: number;
  readonly H: number;
  readonly K: number;
  readonly left: number;
  readonly top: number;
  readonly camK: number;
  readonly baseY: number;
  readonly horizon: number;
}

const LANE = {
  L: { c: 69.3, joint: 92 },
  M: { c: 101.7, joint: 87 },
  R: { c: 132.5, joint: 75 },
} as const;
const UC = 100.2;
const BASE = 139.5;
const DEPTH = 420;
const SLANT = 0.37;
const HALF = 10.5;
const TILT = (84 * Math.PI) / 180;
const EDGE_STEPS = 150;

const clamp = (x: number) => Math.max(0, Math.min(1, x));
export const openingSmooth = (a: number, b: number, t: number) => {
  const x = clamp((t - a) / (b - a));
  return x * x * (3 - 2 * x);
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

// Curva de Bézier cúbica (.7, 0, .2, 1) resolvida por 22 bisseções:
// sai pesada do chão e desacelera sem quicar.
function heavy(x: number) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let lo = 0;
  let hi = 1;
  let s = 0.5;
  for (let i = 0; i < 22; i++) {
    s = (lo + hi) / 2;
    const bx = 3 * (1 - s) * (1 - s) * s * 0.7 + 3 * (1 - s) * s * s * 0.2 + s * s * s;
    if (bx < x) lo = s;
    else hi = s;
  }
  return 3 * (1 - s) * s * s + s * s * s;
}

function mix(from: string, to: string, k: number) {
  let out = "#";
  for (let i = 1; i < 6; i += 2) {
    const a = Number.parseInt(from.slice(i, i + 2), 16);
    const b = Number.parseInt(to.slice(i, i + 2), 16);
    out += Math.round(lerp(a, b, k))
      .toString(16)
      .padStart(2, "0");
  }
  return out;
}

export function layoutOpeningScene(W: number, H: number): OpeningLayout {
  const K = Math.min(330, W * 0.85) / OPENING_LOGO.width;
  const left = (W - OPENING_LOGO.width * K) / 2;
  const top = Math.round(H * 0.31);
  const camK = H * 0.21;
  return {
    W,
    H,
    K,
    left,
    top,
    camK,
    baseY: top + BASE * K,
    horizon: top + BASE * K - camK,
  };
}

/** Opacidade da frase de status abaixo da logo (0 até 2,05 s; 1 a partir de 2,45 s). */
export function openingPhraseOpacity(t: number) {
  return openingSmooth(2.05, 2.45, t);
}

/**
 * Devolve o conteúdo interno do `<svg>` (defs + grupo) para o tempo `t` em segundos
 * desde o início da entrada.
 */
export function drawOpeningScene(t: number, o: OpeningSceneOptions): string {
  const g = layoutOpeningScene(o.width, o.height);
  const { K } = g;
  // Até 0,9 s vale a abertura aprovada; m faz a passagem para a subida.
  const m = openingSmooth(0.9, 1.2, t);
  const rise0 = heavy((t - 0.8) / 1.2);
  // Um movimento só: levanta, freia e encaixa grande no centro; depois desliza para o lugar.
  const rise = lerp(rise0, heavy((t - 0.8) / 0.95), m);
  const slide = heavy((t - 1.7) / 0.32);
  const theta = TILT * (1 - rise);
  const sin = Math.sin(theta);
  const cos = Math.cos(theta);
  const bend = openingSmooth(0.9, 1.3, t); // a estrada vira reta com um único S, o do símbolo
  const cut = openingSmooth(1.38, 1.74, t); // as faixas viram os pedaços do símbolo
  // As pontas ficam fora da tela e só recolhem no fim, já como as bases inclinadas do símbolo.
  const far0 = lerp(-870, -250, openingSmooth(0.55, 1.05, t));
  const vFar = lerp(lerp(far0, -900, m), 26.75, openingSmooth(1.4, 1.7, t));
  const vNear = lerp(440, BASE, openingSmooth(1.4, 1.7, t));
  const big = Math.min(g.W * 0.62, g.H * 0.36) / 124; // largura do símbolo enquanto sobe
  const k = lerp(K, lerp(lerp(K, big, rise), K, slide), m);
  const baseY = lerp(
    g.baseY,
    lerp(lerp(g.baseY, g.H * 0.42 + (BASE - 83) * big, rise), g.baseY, slide),
    m,
  );
  const X = lerp(
    lerp(g.W / 2, g.left + UC * K, rise0),
    lerp(g.W / 2, g.left + UC * K, slide),
    m,
  );
  const horizon = baseY - g.camK;
  const wave = (v: number) =>
    (1 - cut) *
    lerp(
      46 * Math.sin(((BASE - v + 430 * t) / 460) * 2 * Math.PI),
      30 * Math.sin(((v - 83) / 62) * Math.PI) * Math.exp(-(((v - 83) / 66) ** 2)),
      bend,
    );

  // Ponto do plano da logo (u,v) -> tela. Em pé (theta 0) a conta é identidade sobre o arquivo.
  const project = (u: number, v: number, depth: number) => {
    const s = BASE - v;
    const z = s * sin + depth * cos;
    const y = s * cos - depth * sin;
    const f = DEPTH / Math.max(DEPTH + z, DEPTH * 0.2);
    return `${(X + k * (u + wave(v) - UC) * f).toFixed(2)} ${(horizon + (g.camK - k * y) * f).toFixed(2)}`;
  };
  const path = (pts: [number, number][], depth: number) =>
    `M${pts.map((p) => project(p[0], p[1], depth)).join("L")}Z`;

  const shapes = OPENING_PIECES.map((p) => {
    const lane = LANE[p.lane];
    const a = p.half ? lane.joint : Math.min(vFar, lane.joint);
    const b = p.half ? Math.max(vNear, lane.joint) : lane.joint + 1.5 * (1 - cut);
    const c = (v: number) => lane.c - SLANT * (v - 83);
    // Nas pontas compridas os pontos se juntam perto do S, para a curva não ficar quebrada.
    const dense = lerp(1, p.half ? 1.7 : 2.3, m * (1 - cut));
    const along = (r: number) =>
      p.half ? lerp(a, b, r ** dense) : lerp(b, a, (1 - r) ** dense);
    const pts: [number, number][] = [];
    p.sides.forEach((side, sideIndex) => {
      side.forEach((target, i) => {
        const r = i / (side.length - 1);
        let u: number;
        let v: number;
        if (sideIndex === 0) {
          v = a;
          u = c(a) - HALF + 2 * HALF * r;
        } else if (sideIndex === 1) {
          v = along(r);
          u = c(v) + HALF;
        } else if (sideIndex === 2) {
          v = b;
          u = c(b) + HALF - 2 * HALF * r;
        } else {
          v = along(1 - r);
          u = c(v) - HALF;
        }
        pts.push([lerp(u, target[0], cut), lerp(v, target[1], cut)]);
      });
    });
    return { pts, orange: p.lane === "M" };
  });

  const bg = o.light ? "#F6F4ED" : "#000000";
  let out = "";

  // Chão preto: a estrada que, de pé, vira o fundo do próprio arquivo (e o cartão no tema claro).
  const wide = openingSmooth(1.7, 2.35, t);
  const extent = openingSmooth(1.15, 1.7, t);
  const matColor = o.light
    ? mix("#101013", "#000000", rise)
    : mix("#101013", "#000000", openingSmooth(0.8, 1.3, t));
  const hug = o.light ? openingSmooth(0.8, 1.15, t) : 0;
  const matL = lerp(lerp(UC - 82, 3, extent), 66, hug);
  const matR = lerp(lerp(UC + 82, 427, wide), 136, hug);
  const matT = lerp(vFar - 30, 0, extent);
  const matB = lerp(vNear + 40, 181, openingSmooth(1.4, 1.75, t));
  const imgX = g.left + 3 * K;
  const round = 14 * openingSmooth(1.95, 2.2, t);
  if (o.light ? t < 1.3 : t < 2.02) {
    const edge: [number, number][] = [];
    for (let i = 0; i <= EDGE_STEPS; i++) {
      const v = lerp(matT, matB, i / EDGE_STEPS);
      edge.push([matR - SLANT * (v - 90) * (o.light ? 1 : 1 - extent), v]);
    }
    for (let i = EDGE_STEPS; i >= 0; i--) {
      const v = lerp(matT, matB, i / EDGE_STEPS);
      edge.push([matL - SLANT * (v - 90) * (o.light ? 1 : 1 - extent), v]);
    }
    out += `<path d="${path(edge, 14 * (1 - rise))}" fill="${matColor}"/>`;
  } else if (!o.light) {
    out += `<rect x="${imgX}" y="${g.top}" width="${Math.max(0, (matR - 3) * K)}" height="${181 * K}" rx="${round}" fill="#000000"/>`;
  }

  // Claro: cartão arredondado que abre por trás do símbolo, do miolo até o tamanho do arquivo.
  let card: { x: number; y: number; w: number; h: number; u1: number } | null = null;
  if (o.light && t > 1.84) {
    // O cartão já nasce no tamanho final e só aparece: maior que o contorno, sem pontas sobrando.
    const u0 = 3;
    const u1 = lerp(178, 427, openingSmooth(2, 2.35, t));
    const v0 = 0;
    const v1 = 181;
    card = {
      x: X + k * (u0 - UC),
      y: baseY - k * (BASE - v0),
      w: k * (u1 - u0),
      h: k * (v1 - v0),
      u1,
    };
    out += `<rect x="${card.x}" y="${card.y}" width="${card.w}" height="${card.h}" rx="${14}" fill="#000000" opacity="${openingSmooth(1.84, 2.02, t)}"/>`;
  }

  // Sem a imagem pronta (rede lenta) não há troca: os contornos, já no formato final da
  // logo desde 1,74 s, seguem no lugar até a logo aprovada carregar.
  const swap = o.logoReady === false ? 0 : openingSmooth(2.02, 2.18, t);
  if (swap < 1) {
    const depth = 11 * (1 - openingSmooth(1.45, 1.75, t));
    // Claro: contorno preto justo, acompanha as faixas e nunca toma a tela nem faz corte reto.
    if (o.light && t > 0.8) {
      const edgeW = 16 * k * openingSmooth(0.8, 1.15, t);
      for (const s of shapes) {
        for (const d of depth > 0.05 ? [depth, 0] : [0]) {
          out += `<path d="${path(s.pts, d)}" fill="${matColor}" stroke="${matColor}" stroke-width="${edgeW}" stroke-linejoin="round"/>`;
        }
      }
    }
    if (depth > 0.05) {
      for (const s of shapes) {
        out += `<path d="${path(s.pts, depth)}" fill="${s.orange ? "#C94E05" : "#F6F4ED"}" fill-opacity="${s.orange ? 1 : 0.34}"/>`;
      }
    }
    for (const s of shapes) {
      out += `<path d="${path(s.pts, 0)}" fill="${s.orange ? mix("#ED6208", "#FB6901", rise) : mix("#F6F4ED", "#FCFCFC", rise)}"/>`;
    }
  }

  // Névoa do horizonte, some quando a pista se levanta.
  const haze = 1 - lerp(openingSmooth(0.85, 1.5, t), 1, m);
  if (haze > 0) {
    out += `<g opacity="${haze}"><rect width="${g.W}" height="${Math.max(0, horizon + 34)}" fill="${bg}"/><rect y="${horizon + 33}" width="${g.W}" height="90" fill="url(#haze)"/></g>`;
  }

  // Claro: a ponta de trás se dissolve no papel enquanto ainda está na tela, sem corte reto.
  if (o.light) {
    const on = openingSmooth(0.8, 0.95, t) * (1 - openingSmooth(1.36, 1.42, t));
    const tip = Number.parseFloat(project(UC, vFar, 0).split(" ")[1] ?? "0");
    if (on > 0 && tip > -110) {
      out += `<g opacity="${on}"><rect width="${g.W}" height="${Math.max(0, tip + 16)}" fill="${bg}"/><rect y="${tip + 15}" width="${g.W}" height="110" fill="url(#haze)"/></g>`;
    }
  }

  // Troca: o arquivo aprovado entra sobre os mesmos contornos, e o texto abre ao lado.
  if (swap > 0) {
    const shown = lerp(157, 427, openingSmooth(2.08, 2.5, t));
    const edgeU = card ? card.u1 : matR;
    out += `<clipPath id="reveal"><rect x="${imgX}" y="${g.top}" width="${Math.max(0, (Math.min(shown, edgeU) - 3) * K)}" height="${181 * K}" rx="${o.light ? 14 : round}"/></clipPath>`;
    out += `<g clip-path="url(#reveal)"><image href="${o.logoHref}" x="${g.left}" y="${g.top}" width="${427 * K}" height="${181 * K}" opacity="${swap}"/></g>`;
  }

  // Espera longa: uma linha de chão sob a logo, com um brilho laranja que atravessa devagar.
  const floor = openingSmooth(2.3, 2.8, t);
  if (floor > 0) {
    const y = g.top + 181 * K + (o.light ? 26 : 10);
    const x0 = g.left + 36 * K;
    const x1 = g.left + 391 * K;
    out += `<rect x="${x0}" y="${y}" width="${x1 - x0}" height="2" rx="1" fill="${o.light ? "#101013" : "#F6F4ED"}" opacity="${0.14 * floor}"/>`;
    if (!o.still) {
      const p = (t / 2.4) % 1;
      const cx = lerp(x0 + 22, x1 - 22, p);
      out += `<rect x="${cx - 22}" y="${y}" width="44" height="2" rx="1" fill="#FF7416" opacity="${floor * Math.sin(Math.PI * p)}"/>`;
    }
  }

  return `<defs><linearGradient id="haze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="${bg}" stop-opacity="0"/></linearGradient></defs><g opacity="${openingSmooth(0, 0.3, t)}">${out}</g>`;
}
