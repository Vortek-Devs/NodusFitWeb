// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ONBOARDING_DISMISSED_STORAGE_KEY, OnboardingSteps } from "./onboarding-steps";

const fetchMock = vi.fn<typeof fetch>();

function renderSteps(props: {
  studentCount: number;
  exerciseCount?: number;
  trainingCount: number;
}) {
  return render(
    <OnboardingSteps
      exerciseCount={props.exerciseCount}
      studentCount={props.studentCount}
      trainingCount={props.trainingCount}
    />,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe("OnboardingSteps", () => {
  it("shows the full checklist when there is no data yet", () => {
    renderSteps({ exerciseCount: 0, studentCount: 0, trainingCount: 0 });

    expect(screen.getByRole("heading", { name: "Primeiros passos" })).toBeInTheDocument();
    expect(screen.getByText("0 de 3 concluídos")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);

    expect(
      screen.getByRole("link", { name: /Cadastre seu primeiro aluno/ }),
    ).toHaveAttribute("href", "/personal/students");
    expect(
      screen.getByRole("link", { name: /Monte seu catálogo de exercícios/ }),
    ).toHaveAttribute("href", "/personal/exercises/new");
    expect(
      screen.getByRole("link", { name: /Crie seu primeiro treino ou modelo/ }),
    ).toHaveAttribute("href", "/personal/workouts/new");
    expect(screen.getByRole("link", { name: "Convide um aluno" })).toHaveAttribute(
      "href",
      "/personal/students",
    );
    expect(screen.getByRole("button", { name: "Dispensar" })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("counts partial progress from overview counts and marks completed steps", () => {
    renderSteps({ exerciseCount: 0, studentCount: 3, trainingCount: 1 });

    expect(screen.getByText("2 de 3 concluídos")).toBeInTheDocument();
    expect(screen.getAllByText("Concluído")).toHaveLength(2);
    expect(
      screen.queryByRole("link", { name: /Cadastre seu primeiro aluno/ }),
    ).toBeNull();
    expect(
      screen.queryByRole("link", { name: /Crie seu primeiro treino ou modelo/ }),
    ).toBeNull();
    expect(
      screen.getByRole("link", { name: /Monte seu catálogo de exercícios/ }),
    ).toHaveAttribute("href", "/personal/exercises/new");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not render when every step is complete from counts, without using storage", () => {
    renderSteps({ exerciseCount: 4, studentCount: 1, trainingCount: 1 });

    expect(
      screen.queryByRole("heading", { name: "Primeiros passos" }),
    ).not.toBeInTheDocument();
    expect(window.localStorage.getItem(ONBOARDING_DISMISSED_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.length).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("hides and persists dismissal across remounts without fetching", () => {
    renderSteps({ exerciseCount: 0, studentCount: 0, trainingCount: 0 });
    const heading = screen.getByRole("heading", { name: "Primeiros passos" });

    fireEvent.click(screen.getByRole("button", { name: "Dispensar" }));

    expect(heading).not.toBeInTheDocument();
    expect(window.localStorage.getItem(ONBOARDING_DISMISSED_STORAGE_KEY)).toBe("true");

    cleanup();
    renderSteps({ exerciseCount: 0, studentCount: 0, trainingCount: 0 });

    expect(
      screen.queryByRole("heading", { name: "Primeiros passos" }),
    ).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
