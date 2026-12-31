import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Contrato de CSS do F4b: o aviso de atualização (#42) só usa os tokens claros do
// Aluno quando a casca clara (.student-theme) está VISÍVEL — ou seja, em <lg (o shell
// leva lg:hidden e em ≥1024px quem aparece é o fallback desktop escuro). Também guarda
// os blocos do merge com a main (.ptopbar/.pdrawer-*, .acesso-pwa-*, aviso e .student-*).
const css = readFileSync("src/app/globals.css", "utf8").replace(/\r\n/g, "\n");
const NOTICE_LIGHT_SELECTOR = "html:has(.student-theme) .pwa-update-notice";

describe("globals.css — tema do aviso de atualização e blocos do merge", () => {
  it("aplica o aviso claro do Aluno somente dentro de @media (max-width: 1023px)", () => {
    const occurrences = css.split(NOTICE_LIGHT_SELECTOR).length - 1;
    expect(occurrences).toBe(1);
    expect(css).toContain(`@media (max-width: 1023px) {\n  ${NOTICE_LIGHT_SELECTOR} {`);

    const mediaStart = css.indexOf("@media (max-width: 1023px) {");
    const mediaEnd = css.indexOf("\n}", mediaStart);
    const mediaBlock = css.slice(mediaStart, mediaEnd);
    expect(mediaBlock).toContain("--color-bg-elevated: #ffffff;");
    expect(mediaBlock).toContain("--color-text-primary: #111111;");
    expect(mediaBlock).toContain("--color-focus-ring: #c94e05;");

    // Fora de <lg (desktop ≥1024px, fallback escuro) o aviso não recebe os tokens claros.
    const beforeMedia = css.slice(0, mediaStart);
    const afterMedia = css.slice(mediaEnd);
    expect(beforeMedia).not.toContain(NOTICE_LIGHT_SELECTOR);
    expect(afterMedia).not.toContain(NOTICE_LIGHT_SELECTOR);
  });

  it("mantém íntegros os blocos do merge (F2, F1, aviso de atualização e F4b)", () => {
    expect(css).not.toMatch(/^(<<<<<<<|=======|>>>>>>>)/m);
    expect(css).toContain(".ptopbar {");
    expect(css).toContain(".pdrawer-panel {");
    expect(css).toContain(".acesso-pwa-main {");
    expect(css).toContain(".pwa-update-notice {");
    expect(css).toContain(".pwa-update-notice-idle {");
    expect(css).toContain(".student-theme {");
    expect(css).toContain(".student-account-panel {");
    // O shell do Aluno continua restrito ao mobile; o fallback desktop fica fora do tema claro.
    expect(css).toContain(".student-page {");
  });
});
