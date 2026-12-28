// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PublicHeader } from "./public-header";
import { PublicPageShell } from "./public-page-shell";

describe("PublicHeader", () => {
  it("keeps the brand and primary action below the iOS status bar area", () => {
    render(<PublicHeader />);

    const header = screen.getByRole("banner");
    expect(header).toHaveClass("pt-[env(safe-area-inset-top)]");
    expect(screen.getByRole("link", { name: "Sulco FitApp" })).toBeInTheDocument();
  });

  it("applies the same safe-area header on public content pages", () => {
    render(
      <PublicPageShell eyebrow="Termos" title="Regras" description="Resumo">
        <p>Conteúdo</p>
      </PublicPageShell>,
    );

    expect(screen.getByRole("banner")).toHaveClass("pt-[env(safe-area-inset-top)]");
  });
});
