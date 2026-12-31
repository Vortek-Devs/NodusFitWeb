// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { jsonResponse, makeHomeResponse } from "@/test/student-fixtures";
import StudentHomePage from "./page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const requireStudentAccess = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/student-access", () => ({ requireStudentAccess }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function stubViewport(viewport: "mobile" | "desktop") {
  const matches = (query: string) =>
    viewport === "desktop" && query.includes("min-width: 1024px");
  const mediaQueryList = (query: string) => ({
    matches: matches(query),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(() => false),
  });
  vi.stubGlobal("matchMedia", vi.fn(mediaQueryList));
}

function stubNoAssignmentFetch() {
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
  return fetcher;
}

function mockStudent() {
  requireStudentAccess.mockResolvedValue({
    userId: "student-1",
    name: "Ana Costa",
    email: "ana@example.test",
    studentProfileId: "0bbf3eae-6c01-4afd-a003-b6e481e68083",
  });
}

it("mobile (<lg): casca clara com a tela Hoje real, abas e o desktop anterior oculto", async () => {
  mockStudent();
  stubViewport("mobile");
  const fetcher = stubNoAssignmentFetch();

  const { container } = render(await StudentHomePage());

  expect(requireStudentAccess).toHaveBeenCalledOnce();
  const mobileShell = container.querySelector<HTMLElement>("[data-student-mobile]");
  expect(mobileShell).not.toBeNull();
  expect(mobileShell).toHaveClass("student-theme", "student-page", "lg:hidden");
  expect(document.documentElement).not.toHaveClass("student-theme");

  // Só a casca móvel fica dentro de .student-theme; o desktop preservado herda o tema global.
  const desktop = container.querySelector<HTMLElement>("[data-student-desktop='hoje']");
  expect(desktop).not.toBeNull();
  if (mobileShell && desktop) {
    expect(mobileShell.contains(desktop)).toBe(false);
    expect(desktop.closest(".student-theme")).toBeNull();
    expect(desktop).toHaveClass("hidden", "lg:block");
    expect(within(mobileShell).getByRole("link", { name: "Hoje" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(mobileShell).getByText("ALUNO")).toBeVisible();
    expect(
      within(mobileShell).getByRole("heading", { level: 1, name: "Meu treino" }),
    ).toBeVisible();
    // Tela desktop anterior à F4b preservada intacta (cartão central, tema escuro global).
    expect(desktop).toHaveClass(
      "min-h-screen",
      "bg-background",
      "px-4",
      "pb-12",
      "sm:px-6",
    );
    const desktopSection = desktop.querySelector("section");
    expect(desktopSection).toHaveClass(
      "mx-auto",
      "max-w-3xl",
      "rounded-2xl",
      "border",
      "border-border",
      "bg-elevated",
      "p-6",
      "shadow-card",
      "sm:p-8",
    );
    expect(within(desktop).getByText("NODUS FIT")).toBeVisible();
    expect(
      within(desktop).getByRole("heading", { level: 1, name: "Olá, Ana Costa" }),
    ).toBeVisible();
    expect(
      within(desktop).getByText(
        "Seu acesso de aluno está ativo. Seus treinos aparecerão aqui quando estiverem disponíveis.",
      ),
    ).toBeVisible();
  }

  expect(
    await within(mobileShell as HTMLElement).findByText("Nenhum treino atribuído"),
  ).toBeVisible();
  expect(
    within(mobileShell as HTMLElement).getByText(
      "Histórico e progresso ainda não disponíveis",
    ),
  ).toBeVisible();
  expect(fetcher).toHaveBeenCalled();
  expect(screen.queryByText(/Joao Paulo|Treino B/i)).toBeNull();
});

it("desktop (≥lg): preserva a tela anterior (Olá, {nome}) e não consulta a API do PWA", async () => {
  mockStudent();
  stubViewport("desktop");
  const fetcher = stubNoAssignmentFetch();

  const { container } = render(await StudentHomePage());

  const desktop = container.querySelector<HTMLElement>("[data-student-desktop='hoje']");
  expect(desktop).not.toBeNull();
  if (desktop) {
    expect(desktop).toHaveClass("hidden", "lg:block");
    expect(desktop.closest(".student-theme")).toBeNull();
    expect(
      within(desktop).getByRole("heading", { level: 1, name: "Olá, Ana Costa" }),
    ).toBeVisible();
    expect(
      within(desktop).getByText(
        "Seu acesso de aluno está ativo. Seus treinos aparecerão aqui quando estiverem disponíveis.",
      ),
    ).toBeVisible();
  }
  // A casca móvel fica oculta em ≥lg (lg:hidden) — inclusive abas e tema claro.
  const mobileShell = container.querySelector<HTMLElement>("[data-student-mobile]");
  expect(mobileShell).toHaveClass("lg:hidden");

  // No desktop o componente oculto não dispara as chamadas da tela Hoje.
  await Promise.resolve();
  expect(fetcher).not.toHaveBeenCalled();
});
