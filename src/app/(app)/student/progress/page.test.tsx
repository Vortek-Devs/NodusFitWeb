// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import StudentProgressPage from "./page";

const requireStudentAccess = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/student-access", () => ({ requireStudentAccess }));

afterEach(cleanup);

it("mobile (<lg): Progresso ainda não disponível no tema claro do Aluno; desktop mantém container anterior", async () => {
  requireStudentAccess.mockResolvedValue({
    userId: "student-1",
    name: "Ana Costa",
    email: "ana@example.test",
    studentProfileId: "0bbf3eae-6c01-4afd-a003-b6e481e68083",
  });

  const { container } = render(await StudentProgressPage());

  expect(requireStudentAccess).toHaveBeenCalledOnce();
  const mobile = container.querySelector<HTMLElement>("[data-student-mobile]");
  const desktop = container.querySelector<HTMLElement>(
    "[data-student-desktop='unavailable']",
  );
  expect(mobile).toHaveClass("student-theme", "student-page", "lg:hidden");
  expect(desktop).not.toBeNull();
  if (mobile && desktop) {
    expect(desktop.closest(".student-theme")).toBeNull();
    expect(desktop).toHaveClass("hidden", "bg-background", "sm:px-6", "lg:block");
    expect(within(desktop).getByRole("heading", { level: 1 })).toHaveTextContent(
      "Métricas de progresso ainda não disponíveis",
    );
    expect(
      within(desktop).getByText("Esta função ainda não está disponível no aplicativo."),
    ).toBeVisible();

    expect(
      within(mobile).getByRole("heading", { level: 1, name: "Progresso" }),
    ).toBeVisible();
    expect(within(mobile).getByRole("link", { name: "Progresso" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      within(mobile).getByText("Métricas de progresso ainda não disponíveis"),
    ).toBeVisible();
    expect(
      within(mobile).getByText("Esta função ainda não está disponível no aplicativo."),
    ).toBeVisible();
    expect(
      within(mobile).getByRole("button", { name: "Abrir menu da conta de Ana Costa" }),
    ).toBeVisible();
  }
  expect(screen.getAllByText("Métricas de progresso ainda não disponíveis")).toHaveLength(
    2,
  );
});
