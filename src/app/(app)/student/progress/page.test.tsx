// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import StudentProgressPage from "./page";

const requireStudentAccess = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/student-access", () => ({ requireStudentAccess }));

afterEach(cleanup);

it("mostra Progresso ainda não disponível no tema claro do Aluno", async () => {
  requireStudentAccess.mockResolvedValue({
    userId: "student-1",
    name: "Ana Costa",
    email: "ana@example.test",
    studentProfileId: "0bbf3eae-6c01-4afd-a003-b6e481e68083",
  });

  const { container } = render(await StudentProgressPage());

  expect(requireStudentAccess).toHaveBeenCalledOnce();
  expect(container.querySelector(".student-theme")).not.toBeNull();
  expect(screen.getByRole("heading", { level: 1, name: "Progresso" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Progresso" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(screen.getByText("Métricas de progresso ainda não disponíveis")).toBeVisible();
  expect(
    screen.getByText("Esta função ainda não está disponível no aplicativo."),
  ).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Abrir menu da conta de Ana Costa" }),
  ).toBeVisible();
});
