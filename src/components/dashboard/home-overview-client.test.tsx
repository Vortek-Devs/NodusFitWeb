// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PersonalOverviewResponse } from "@/lib/contracts/personal-overview";
import { HomeOverviewClient } from "./home-overview-client";

const marina = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Marina Lopes",
  email: "marina@example.test",
  status: "ACTIVE" as const,
  linkedAt: "2026-09-23T11:30:00Z",
};
const caio = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "Caio Almeida",
  email: "caio@example.test",
  status: "INACTIVE" as const,
  linkedAt: "2026-09-22T14:15:00Z",
};
const inviteOne = {
  id: "44444444-4444-4444-8444-444444444444",
  email: "convite1@example.test",
  createdAt: "2026-09-21T12:00:00Z",
  expiresAt: "2026-09-28T12:00:00Z",
};
const inviteTwo = {
  id: "55555555-5555-4555-8555-555555555555",
  email: "convite2@example.test",
  createdAt: "2026-09-20T12:00:00Z",
  expiresAt: "2026-09-27T12:00:00Z",
};
const agachamento = {
  id: "33333333-3333-4333-8333-333333333333",
  ownerPersonalId: null,
  name: "Agachamento",
  status: "ACTIVE" as const,
  modality: "STRENGTH" as const,
  version: 1,
  createdAt: "2026-09-20T10:00:00Z",
  equipment: [],
  primaryMuscleGroups: [],
  secondaryMuscleGroups: [],
};

function makeOverview(
  overrides: Partial<PersonalOverviewResponse> = {},
): PersonalOverviewResponse {
  return {
    generatedAt: "2026-09-23T12:00:00Z",
    students: {
      total: 6,
      active: 4,
      inactive: 2,
      withCurrentAssignment: 3,
      withoutCurrentAssignment: 1,
    },
    invites: { pending: 2, used: 1, expired: 1, revoked: 0 },
    exercises: { activeTotal: 12, activeSystem: 10, activeCustom: 2, archivedCustom: 1 },
    workoutTemplates: { total: 3, draft: 1, published: 2, archived: 0 },
    trainingPlans: { total: 2, draft: 0, published: 2, archived: 0 },
    workoutAssignments: { active: 3, scheduled: 1, completed: 4 },
    recentStudents: [marina, caio],
    pendingInvites: [inviteOne, inviteTwo],
    ...overrides,
  };
}

const emptyOverview = makeOverview({
  students: {
    total: 0,
    active: 0,
    inactive: 0,
    withCurrentAssignment: 0,
    withoutCurrentAssignment: 0,
  },
  invites: { pending: 0, used: 0, expired: 0, revoked: 0 },
  exercises: { activeTotal: 0, activeSystem: 0, activeCustom: 0, archivedCustom: 0 },
  workoutTemplates: { total: 0, draft: 0, published: 0, archived: 0 },
  trainingPlans: { total: 0, draft: 0, published: 0, archived: 0 },
  workoutAssignments: { active: 0, scheduled: 0, completed: 0 },
  recentStudents: [],
  pendingInvites: [],
});

const fetchMock = vi.fn<typeof fetch>();
const clients: QueryClient[] = [];

function isOverviewRequest(input: RequestInfo | URL) {
  return new URL(String(input), "http://localhost").pathname.endsWith(
    "/v1/personal/overview",
  );
}

function isExerciseRequest(input: RequestInfo | URL) {
  return new URL(String(input), "http://localhost").pathname.endsWith("/v1/exercises");
}

function overviewResponse(overview = makeOverview()) {
  return Response.json(overview);
}

function exercisePage(
  items: (typeof agachamento)[] = [agachamento],
  totalCount = items.length,
) {
  return Response.json({ items, totalCount, page: 1, pageSize: 20 });
}

function unavailable(status = 503, code = "OVERVIEW_UNAVAILABLE") {
  return Response.json(
    {
      type: "about:blank",
      title: "Serviço indisponível",
      status,
      detail: "Tente novamente.",
      code,
    },
    { status },
  );
}

function responseFor(input: RequestInfo | URL) {
  if (isOverviewRequest(input)) return overviewResponse();
  if (isExerciseRequest(input)) return exercisePage();
  throw new Error(`Unexpected request: ${String(input)}`);
}

function renderDashboard() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>
      <HomeOverviewClient />
    </QueryClientProvider>,
  );
}

function metricValues() {
  return screen.getAllByRole("definition").map((definition) => definition.textContent);
}

function requestUrls() {
  return fetchMock.mock.calls.map(([input]) => String(input));
}

beforeEach(() => {
  window.localStorage.clear();
  fetchMock.mockReset();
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

describe("HomeOverviewClient", () => {
  it("renders overview metrics, recent students, pending invites and actions from the real contract", async () => {
    fetchMock.mockImplementation(async (input) => responseFor(input));
    renderDashboard();

    expect(
      await screen.findByRole("heading", { name: "Sua base em foco" }),
    ).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /Marina Lopes/ })).toHaveAttribute(
      "href",
      `/alunos/${marina.id}`,
    );
    expect(screen.getByRole("link", { name: /Caio Almeida/ })).toHaveAttribute(
      "href",
      `/alunos/${caio.id}`,
    );
    expect(metricValues()).toEqual(["6", "4", "2", "12", "2", "3", "2", "3"]);
    expect(
      screen.getByText("Convites pendentes", { selector: "dt" }),
    ).toBeInTheDocument();
    for (const label of [
      "Sua carteira",
      "Alunos ativos",
      "Alunos inativos",
      "Biblioteca de exercícios",
      "Modelos de treino",
      "Planos semanais",
      "Atribuições ativas",
    ]) {
      expect(screen.getByText(label, { selector: "dt" })).toBeInTheDocument();
    }
    expect(
      screen.getByRole("img", { name: "4 alunos ativos de 6, 67% da carteira" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "2 alunos inativos de 6, 33% da carteira" }),
    ).toBeInTheDocument();

    const linkedDates = screen.getAllByText(/Vinculado em/);
    expect(linkedDates).toHaveLength(2);
    for (const linkedAt of linkedDates) {
      expect(linkedAt.tagName).toBe("TIME");
      expect(linkedAt).toHaveClass("text-ink-secondary");
    }
    expect(linkedDates[0]).toHaveAttribute("dateTime", marina.linkedAt);
    expect(screen.getByText("com vínculo ativo")).toHaveClass("text-ink-secondary");

    expect(
      screen.getByRole("heading", { name: "Convites pendentes" }),
    ).toBeInTheDocument();
    const inviteLink = screen.getByRole("link", { name: /convite1@example\.test/ });
    expect(inviteLink).toHaveAttribute("href", "/alunos");
    const expiresAt = within(inviteLink).getByText(/Expira em/);
    expect(expiresAt.tagName).toBe("TIME");
    expect(expiresAt).toHaveAttribute("dateTime", inviteOne.expiresAt);
    expect(expiresAt).toHaveClass("text-ink-secondary");
    expect(screen.getByRole("link", { name: /convite2@example\.test/ })).toHaveAttribute(
      "href",
      "/alunos",
    );

    expect(screen.getByText("Agachamento", { exact: true })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Gerenciar alunos" })).toHaveAttribute(
      "href",
      "/alunos",
    );
    expect(screen.getByRole("link", { name: "Ver convites" })).toHaveAttribute(
      "href",
      "/alunos",
    );
    expect(screen.getByRole("link", { name: /Explorar exercícios/ })).toHaveAttribute(
      "href",
      "/exercicios",
    );
    expect(screen.getByRole("link", { name: /Cadastrar exercício/ })).toHaveAttribute(
      "href",
      "/exercicios/novo",
    );

    const urls = requestUrls();
    expect(urls).toContain(
      "/api/backend/v1/personal/overview?recentStudentsLimit=5&pendingInvitesLimit=5",
    );
    expect(urls.filter((url) => url.includes("/v1/personal/overview"))).toHaveLength(1);
    expect(urls.some((url) => url.includes("/v1/exercises"))).toBe(true);
    expect(
      urls.some((url) =>
        /\/v1\/(students|workout-templates|training-plans)(\?|$)/.test(url),
      ),
    ).toBe(false);
    expect(screen.queryByRole("heading", { name: "Primeiros passos" })).toBeNull();
    expect(
      screen.queryByText(/aderência|receita do mês|pagamentos em atraso/i),
    ).toBeNull();
  });

  it("explains empty roster and pending invites without inventing metrics", async () => {
    fetchMock.mockImplementation(async (input) => {
      if (isOverviewRequest(input)) return overviewResponse(emptyOverview);
      if (isExerciseRequest(input)) return exercisePage([], 0);
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    renderDashboard();

    expect(await screen.findByText("Sua base ainda está vazia.")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Cadastrar ou convidar seu primeiro aluno" }),
    ).toHaveAttribute("href", "/alunos");
    expect(screen.getByText("Nenhum convite pendente.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Convidar aluno" })).toHaveAttribute(
      "href",
      "/alunos",
    );
    expect(
      await screen.findByRole("heading", { name: "Primeiros passos" }),
    ).toBeInTheDocument();
    expect(screen.getByText("0 de 3 concluídos")).toBeInTheDocument();
    expect(metricValues()).toEqual(["0", "0", "0", "0", "0", "0", "0", "0"]);
    expect(
      screen.getByRole("link", { name: "Cadastrar primeiro exercício" }),
    ).toHaveAttribute("href", "/exercicios/novo");
  });

  it("feeds OnboardingSteps progress from overview counts without extra training requests", async () => {
    const partial = makeOverview({
      students: {
        total: 3,
        active: 3,
        inactive: 0,
        withCurrentAssignment: 0,
        withoutCurrentAssignment: 3,
      },
      exercises: { activeTotal: 0, activeSystem: 0, activeCustom: 0, archivedCustom: 0 },
      workoutTemplates: { total: 1, draft: 1, published: 0, archived: 0 },
      trainingPlans: { total: 0, draft: 0, published: 0, archived: 0 },
      recentStudents: [marina],
      pendingInvites: [],
    });
    fetchMock.mockImplementation(async (input) => {
      if (isOverviewRequest(input)) return overviewResponse(partial);
      if (isExerciseRequest(input)) return exercisePage([], 0);
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    renderDashboard();

    expect(await screen.findByText("2 de 3 concluídos")).toBeInTheDocument();
    expect(screen.getAllByText("Concluído")).toHaveLength(2);
    expect(
      screen.getByRole("link", { name: /Monte seu catálogo de exercícios/ }),
    ).toHaveAttribute("href", "/exercicios/novo");
    expect(
      screen.queryByRole("link", { name: /Cadastre seu primeiro aluno/ }),
    ).toBeNull();
    expect(
      screen.queryByRole("link", { name: /Crie seu primeiro treino ou modelo/ }),
    ).toBeNull();
    const urls = requestUrls();
    expect(
      urls.some((url) => /\/v1\/(workout-templates|training-plans)(\?|$)/.test(url)),
    ).toBe(false);
  });

  it("shows a loading state while the overview is unresolved", () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    renderDashboard();

    expect(screen.getByRole("status", { name: "Carregando Início" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Sua base em foco" })).toBeNull();
  });

  it("shows a recoverable overview error and refetches on retry", async () => {
    let overviewUnavailable = true;
    fetchMock.mockImplementation(async (input) => {
      if (isOverviewRequest(input)) {
        return overviewUnavailable ? unavailable() : overviewResponse();
      }
      if (isExerciseRequest(input)) return exercisePage();
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    renderDashboard();

    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByRole("heading", { name: "Não foi possível carregar o início" }),
    ).toBeInTheDocument();
    expect(within(alert).getByText(/OVERVIEW_UNAVAILABLE/)).toBeInTheDocument();
    const retry = within(alert).getByRole("button", { name: "Tentar novamente" });
    expect(screen.queryByRole("heading", { name: "Sua base em foco" })).toBeNull();

    overviewUnavailable = false;
    fireEvent.click(retry);

    expect(await screen.findByRole("link", { name: /Marina Lopes/ })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(
      requestUrls().filter((url) => url.includes("/v1/personal/overview")),
    ).toHaveLength(2);
  });

  it("shows onboarding remediation when the overview requires onboarding", async () => {
    fetchMock.mockImplementation(async (input) => {
      if (isOverviewRequest(input)) {
        return Response.json(
          {
            type: "about:blank",
            title: "Onboarding obrigatório",
            status: 409,
            detail: "Complete o perfil personal.",
            code: "ONBOARDING_REQUIRED",
          },
          { status: 409 },
        );
      }
      if (isExerciseRequest(input)) return exercisePage();
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    renderDashboard();

    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByRole("heading", { name: "Complete seu perfil profissional" }),
    ).toBeInTheDocument();
    expect(within(alert).getByRole("link", { name: "Completar perfil" })).toHaveAttribute(
      "href",
      "/onboarding",
    );
    expect(within(alert).queryByRole("button", { name: "Tentar novamente" })).toBeNull();
  });

  it("keeps catalog examples recoverable without overriding overview metrics", async () => {
    let catalogUnavailable = true;
    fetchMock.mockImplementation(async (input) => {
      if (isOverviewRequest(input)) return overviewResponse();
      if (isExerciseRequest(input)) {
        return catalogUnavailable
          ? unavailable(503, "CATALOG_UNAVAILABLE")
          : exercisePage([agachamento], 99);
      }
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    renderDashboard();

    expect(await screen.findByRole("link", { name: /Marina Lopes/ })).toBeInTheDocument();
    expect(
      screen.getByText("Não foi possível consultar o catálogo."),
    ).toBeInTheDocument();
    expect(metricValues()[3]).toBe("12");

    catalogUnavailable = false;
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));

    expect(await screen.findByText("Agachamento", { exact: true })).toBeInTheDocument();
    expect(screen.queryByText("Não foi possível consultar o catálogo.")).toBeNull();
    expect(metricValues()[3]).toBe("12");
  });
});
