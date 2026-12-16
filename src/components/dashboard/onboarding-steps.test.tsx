// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ONBOARDING_DISMISSED_STORAGE_KEY, OnboardingSteps } from "./onboarding-steps";

const fetchMock = vi.fn<typeof fetch>();
const clients: QueryClient[] = [];
let templateCount = 0;
let planCount = 0;

function renderSteps(props: { studentCount: number; exerciseCount?: number }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>
      <OnboardingSteps
        exerciseCount={props.exerciseCount}
        studentCount={props.studentCount}
      />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  templateCount = 0;
  planCount = 0;
  window.localStorage.clear();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input) => {
    const { pathname } = new URL(String(input), "http://localhost");
    if (pathname.endsWith("/v1/workout-templates")) {
      return Response.json({
        items: [],
        totalCount: templateCount,
        page: 1,
        pageSize: 20,
      });
    }
    if (pathname.endsWith("/v1/training-plans")) {
      return Response.json({
        items: [],
        totalCount: planCount,
        page: 1,
        pageSize: 20,
      });
    }
    throw new Error(`Unexpected request: ${pathname}`);
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  clients.splice(0).forEach((client) => {
    client.clear();
  });
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe("OnboardingSteps", () => {
  it("shows the full checklist when there is no data yet", async () => {
    renderSteps({ exerciseCount: 0, studentCount: 0 });

    expect(
      await screen.findByRole("heading", { name: "Primeiros passos" }),
    ).toBeInTheDocument();
    expect(screen.getByText("0 de 3 concluídos")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);

    expect(
      screen.getByRole("link", { name: /Cadastre seu primeiro aluno/ }),
    ).toHaveAttribute("href", "/alunos");
    expect(
      screen.getByRole("link", { name: /Monte seu catálogo de exercícios/ }),
    ).toHaveAttribute("href", "/exercicios/novo");
    expect(
      screen.getByRole("link", { name: /Crie seu primeiro treino ou modelo/ }),
    ).toHaveAttribute("href", "/treinos/novo");
    expect(screen.getByRole("link", { name: "Convide um aluno" })).toHaveAttribute(
      "href",
      "/alunos",
    );
    expect(screen.getByRole("button", { name: "Dispensar" })).toBeInTheDocument();
  });

  it("counts partial progress from existing data and marks completed steps", async () => {
    templateCount = 1;
    renderSteps({ exerciseCount: 0, studentCount: 3 });

    expect(await screen.findByText("2 de 3 concluídos")).toBeInTheDocument();
    expect(screen.getAllByText("Concluído")).toHaveLength(2);
    expect(
      screen.queryByRole("link", { name: /Cadastre seu primeiro aluno/ }),
    ).toBeNull();
    expect(
      screen.queryByRole("link", { name: /Crie seu primeiro treino ou modelo/ }),
    ).toBeNull();
    expect(
      screen.getByRole("link", { name: /Monte seu catálogo de exercícios/ }),
    ).toHaveAttribute("href", "/exercicios/novo");
  });

  it("does not render when every step is complete from data, without using storage", async () => {
    templateCount = 0;
    planCount = 1;
    renderSteps({ exerciseCount: 4, studentCount: 1 });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(
      screen.queryByRole("heading", { name: "Primeiros passos" }),
    ).not.toBeInTheDocument();
    expect(window.localStorage.getItem(ONBOARDING_DISMISSED_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.length).toBe(0);
  });

  it("hides and persists dismissal across remounts without fetching again", async () => {
    renderSteps({ exerciseCount: 0, studentCount: 0 });
    const heading = await screen.findByRole("heading", { name: "Primeiros passos" });

    fireEvent.click(screen.getByRole("button", { name: "Dispensar" }));

    expect(heading).not.toBeInTheDocument();
    expect(window.localStorage.getItem(ONBOARDING_DISMISSED_STORAGE_KEY)).toBe("true");

    const callsBeforeRemount = fetchMock.mock.calls.length;
    cleanup();
    renderSteps({ exerciseCount: 0, studentCount: 0 });

    expect(
      screen.queryByRole("heading", { name: "Primeiros passos" }),
    ).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.length).toBe(callsBeforeRemount);
  });
});
