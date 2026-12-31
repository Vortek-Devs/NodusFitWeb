import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// O botão/folha reaproveitam as cores do Acesso e precisam respeitar alvo de toque,
// área segura inferior, z-index abaixo da abertura e ficar ocultos enquanto a
// abertura cobre o conteúdo de /acesso.
const css = readFileSync("src/app/globals.css", "utf8").replace(/\r\n/g, "\n");

describe("estilos do convite de instalação", () => {
  it("usa alvo de toque de 48px no botão e na ação da folha", () => {
    expect(css).toMatch(/\.auth-install-trigger\s*\{[^}]*min-height:\s*48px;/);
    expect(css).toMatch(/\.auth-install-sheet-button\s*\{[^}]*min-height:\s*48px;/);
    expect(css).toMatch(
      /\.auth-install-sheet-x\s*\{[^}]*min-width:\s*44px;[^}]*min-height:\s*44px;/,
    );
  });

  it("respeita a área segura inferior e fica abaixo da abertura animada", () => {
    expect(css).toMatch(
      /\.auth-install-sheet-panel\s*\{[^}]*env\(safe-area-inset-bottom\)/,
    );
    const sheet = css.match(/\.auth-install-sheet\s*\{[^}]*\}/)?.[0] ?? "";
    const zIndex = Number(sheet.match(/z-index:\s*(\d+)/)?.[1]);
    expect(zIndex).toBeGreaterThan(0);
    expect(zIndex).toBeLessThan(9999);
  });

  it("tem tema escuro e claro e some com o conteúdo durante a abertura do PWA", () => {
    expect(css).toContain(".auth-install-sheet.dark");
    expect(css).toContain(".auth-install-sheet.light");
    expect(css).toContain(
      "html[data-pwa-opening] [data-pwa-access-content] {\n  visibility: hidden;\n}",
    );
  });
});
