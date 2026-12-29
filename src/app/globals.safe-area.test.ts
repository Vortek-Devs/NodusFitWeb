import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Regressão do viewportFit "cover" + status bar translúcida do PWA iOS: as superfícies
// ancoradas no topo que vivem em CSS (landing e painel visual do Acesso/recuperação)
// precisam reservar env(safe-area-inset-top) no padding/top.
const css = readFileSync("src/app/globals.css", "utf8");

describe("safe-area no topo das superfícies em CSS", () => {
  it("afasta header, palco e link de pular da landing atrás da barra de status", () => {
    expect(css).toContain("padding-top: calc(102px + env(safe-area-inset-top));");
    expect(css).toContain("padding-top: calc(82px + env(safe-area-inset-top));");
    expect(css).toContain("padding: calc(22px + env(safe-area-inset-top)) 0 22px;");
    expect(css).toContain("padding: calc(14px + env(safe-area-inset-top)) 0 14px;");
    expect(css).toContain("top: calc(12px + env(safe-area-inset-top));");
  });

  it("reserva a safe area no painel visual empilhado do Acesso e da recuperação de senha", () => {
    expect(css).toContain("padding: calc(32px + env(safe-area-inset-top)) 24px 32px;");
  });

  it("reserva a safe area no topo 56 do Personal mobile e desliga a animação da gaveta com reduced motion", () => {
    expect(css).toContain("height: calc(56px + env(safe-area-inset-top, 0px));");
    expect(css).toContain("padding: env(safe-area-inset-top, 0px) 8px 0;");
    expect(css).toContain("animation: pdrawer-slide-in 250ms");
    expect(css).toContain("animation: pdrawer-slide-out 250ms");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
  });
});
