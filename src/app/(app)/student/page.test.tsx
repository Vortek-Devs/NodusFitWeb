// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { jsonResponse, makeHomeResponse } from "@/test/student-fixtures";
import StudentHomePage from "./page";

const requireStudentAccess = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/student-access", () => ({ requireStudentAccess }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("renderiza a casca clara do Aluno com a tela Hoje real e sem dados fictícios", async () => {
  requireStudentAccess.mockResolvedValue({
    userId: "student-1",
    name: "Ana Costa",
    email: "ana@example.test",
    studentProfileId: "0bbf3eae-6c01-4afd-a003-b6e481e68083",
  });
  const fetcher = vi.fn().mockResolvedValue(
    jsonResponse(
      makeHomeResponse({
        state: "NO_ASSIGNMENT",
        activeAssignment: null,
        todayWorkout: null,
        nextAssignment: null,
        weekSchedule: [],
      }),
    ),
  );
  vi.stubGlobal("fetch", fetcher);

  const { container } = render(await StudentHomePage());

  expect(requireStudentAccess).toHaveBeenCalledOnce();
  const root = container.querySelector<HTMLElement>("[data-student-theme='light']");
  expect(root).not.toBeNull();
  expect(root).toHaveClass("student-theme", "student-page");
  expect(document.documentElement).not.toHaveClass("student-theme");

  expect(screen.getByRole("link", { name: "Hoje" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(screen.getByText("ALUNO")).toBeVisible();
  expect(screen.getByRole("heading", { level: 1, name: "Meu treino" })).toBeVisible();
  expect(await screen.findByText("Nenhum treino atribuído")).toBeVisible();
  expect(screen.getByText("Histórico e progresso ainda não disponíveis")).toBeVisible();
  expect(screen.queryByText(/Joao Paulo|Treino B/i)).toBeNull();
});
