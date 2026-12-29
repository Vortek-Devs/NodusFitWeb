// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import DashboardPage from "./page";

describe("analytics dashboard page", () => {
  it("explains that analytics wait for real source data", () => {
    render(<DashboardPage />);

    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Ainda não há dados analíticos" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir para Início" })).toHaveAttribute(
      "href",
      "/personal",
    );
    expect(screen.queryByText(/84%|R\$3\.360|dados ilustrativos/i)).toBeNull();
  });

  it("keeps the B61 empty state with a full-width 44 px action below lg", () => {
    const { container } = render(<DashboardPage />);

    const page = container.querySelector(".f3b1-page.f3b1-dashboard");
    expect(page).not.toBeNull();
    expect(screen.getByText("Análises do espaço")).toHaveClass(
      "max-lg:text-[12px]",
      "max-lg:normal-case",
    );
    expect(screen.getByRole("heading", { name: "Dashboard" })).toHaveClass(
      "max-lg:text-[24px]",
      "max-lg:leading-[28px]",
      "max-lg:uppercase",
    );
    const title = screen.getByRole("heading", {
      name: "Ainda não há dados analíticos",
    });
    expect(title).toHaveClass(
      "max-lg:text-[20px]",
      "max-lg:leading-[28px]",
      "max-lg:uppercase",
    );
    const card = title.closest("section");
    expect(card).toHaveClass("max-lg:rounded-xl", "max-lg:px-6", "max-lg:pb-3");
    expect(card?.querySelector(".f3b1-dashboard-icon")).toHaveClass(
      "max-lg:size-[70px]",
      "max-lg:rounded-full",
    );
    expect(screen.getByText(/Adesão, evolução e financeiro/)).toHaveClass(
      "max-lg:max-w-[270px]",
      "max-lg:leading-[17px]",
    );
    expect(screen.getByRole("link", { name: "Ir para Início" })).toHaveClass(
      "max-lg:-mb-5",
      "max-lg:flex",
      "max-lg:min-h-11",
      "max-lg:w-full",
      "max-lg:rounded-[10px]",
    );
  });
});
