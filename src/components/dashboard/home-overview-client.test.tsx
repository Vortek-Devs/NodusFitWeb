// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PersonalOverviewResponse } from "@/lib/contracts/personal-overview";
import { HomeOverviewClient } from "./home-overview-client";

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
}));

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

function renderDashboard(options: { strict?: boolean } = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  clients.push(client);
  const tree = (
    <QueryClientProvider client={client}>
      <HomeOverviewClient />
    </QueryClientProvider>
  );
  return {
    client,
    ...render(options.strict ? <StrictMode>{tree}</StrictMode> : tree),
  };
}

function metricValues() {
  return screen.getAllByRole("definition").map((definition) => definition.textContent);
}

function requestUrls() {
  return fetchMock.mock.calls.map(([input]) => String(input));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function studentFor(index: number) {
  return {
    id: `11111111-1111-4111-8111-${String(100000000000 + index)}`,
    name: `Aluno ${index + 1}`,
    email: `aluno${index + 1}@example.test`,
    status: index % 2 === 0 ? ("ACTIVE" as const) : ("INACTIVE" as const),
    linkedAt: "2026-09-23T11:30:00Z",
  };
}

function inviteFor(index: number) {
  return {
    id: `22222222-2222-4222-8222-${String(200000000000 + index)}`,
    email: `convite${index + 1}@example.test`,
    createdAt: "2026-09-21T12:00:00Z",
    expiresAt: "2026-09-28T12:00:00Z",
  };
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

beforeEach(() => {
  window.localStorage.clear();
  fetchMock.mockReset();
  replace.mockReset();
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
      `/personal/students/${marina.id}`,
    );
    expect(screen.getByRole("link", { name: /Caio Almeida/ })).toHaveAttribute(
      "href",
      `/personal/students/${caio.id}`,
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
    expect(screen.getByRole("list", { name: "Alunos recentes" })).toBeInTheDocument();
    expect(screen.getByText("com vínculo ativo")).toHaveClass("text-ink-secondary");

    expect(
      screen.getByRole("heading", { name: "Convites pendentes" }),
    ).toBeInTheDocument();
    const inviteLink = screen.getByRole("link", { name: /convite1@example\.test/ });
    expect(inviteLink).toHaveAttribute("href", "/personal/students");
    const expiresAt = within(inviteLink).getByText(/Expira em/);
    expect(expiresAt.tagName).toBe("TIME");
    expect(expiresAt).toHaveAttribute("dateTime", inviteOne.expiresAt);
    expect(expiresAt).toHaveClass("text-ink-secondary");
    expect(screen.getByRole("link", { name: /convite2@example\.test/ })).toHaveAttribute(
      "href",
      "/personal/students",
    );

    expect(screen.getByText("Agachamento", { exact: true })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Gerenciar alunos" })).toHaveAttribute(
      "href",
      "/personal/students",
    );
    expect(screen.getByRole("link", { name: "Ver convites" })).toHaveAttribute(
      "href",
      "/personal/students",
    );
    expect(screen.getByRole("link", { name: /Explorar exercícios/ })).toHaveAttribute(
      "href",
      "/personal/exercises",
    );
    expect(screen.getByRole("link", { name: /Cadastrar exercício/ })).toHaveAttribute(
      "href",
      "/personal/exercises/new",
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
    ).toHaveAttribute("href", "/personal/students");
    expect(screen.getByText("Nenhum convite pendente.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Convidar aluno" })).toHaveAttribute(
      "href",
      "/personal/students",
    );
    expect(
      await screen.findByRole("heading", { name: "Primeiros passos" }),
    ).toBeInTheDocument();
    expect(screen.getByText("0 de 3 concluídos")).toBeInTheDocument();
    expect(metricValues()).toEqual(["0", "0", "0", "0", "0", "0", "0", "0"]);
    expect(
      screen.getByRole("link", { name: "Cadastrar primeiro exercício" }),
    ).toHaveAttribute("href", "/personal/exercises/new");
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
    ).toHaveAttribute("href", "/personal/exercises/new");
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
    expect(screen.queryByText("Atualizando…")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Sua base em foco" })).toBeNull();
  });

  it("keeps data visible and announces Atualizando during a refresh", async () => {
    let calls = 0;
    const pending = deferred<Response>();
    const updated = makeOverview({
      students: {
        total: 8,
        active: 6,
        inactive: 2,
        withCurrentAssignment: 4,
        withoutCurrentAssignment: 2,
      },
    });
    fetchMock.mockImplementation(async (input) => {
      if (isOverviewRequest(input)) {
        calls += 1;
        return calls === 1 ? overviewResponse() : pending.promise;
      }
      if (isExerciseRequest(input)) return exercisePage();
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    const { client } = renderDashboard();
    expect(await screen.findByRole("link", { name: /Marina Lopes/ })).toBeInTheDocument();
    expect(metricValues()[0]).toBe("6");

    let refetch!: Promise<unknown>;
    act(() => {
      refetch = client.refetchQueries({ queryKey: ["personal-overview"] });
    });

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("Atualizando…");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(screen.getByRole("heading", { name: "Sua base em foco" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Marina Lopes/ })).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Carregando Início" })).toBeNull();
    expect(metricValues()[0]).toBe("6");

    pending.resolve(overviewResponse(updated));
    await act(async () => {
      await refetch;
    });
    await waitFor(() => expect(metricValues()[0]).toBe("8"));
    expect(screen.queryByText("Atualizando…")).toBeNull();
    expect(screen.getByRole("link", { name: /Marina Lopes/ })).toBeInTheDocument();
  });

  it("keeps last data and shows inline retry when a refresh fails", async () => {
    let calls = 0;
    let refreshFails = true;
    const updated = makeOverview({
      students: {
        total: 8,
        active: 6,
        inactive: 2,
        withCurrentAssignment: 4,
        withoutCurrentAssignment: 2,
      },
    });
    fetchMock.mockImplementation(async (input) => {
      if (isOverviewRequest(input)) {
        calls += 1;
        if (calls === 1) return overviewResponse();
        return refreshFails ? unavailable() : overviewResponse(updated);
      }
      if (isExerciseRequest(input)) return exercisePage();
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    const { client } = renderDashboard();
    expect(await screen.findByRole("link", { name: /Marina Lopes/ })).toBeInTheDocument();

    await act(async () => {
      await client.refetchQueries({ queryKey: ["personal-overview"] });
    });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível atualizar.");
    expect(
      within(alert).getByRole("button", { name: "Tentar novamente" }),
    ).toBeInTheDocument();
    expect(alert).not.toHaveTextContent("Não foi possível carregar o início");
    expect(screen.getByRole("heading", { name: "Sua base em foco" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Marina Lopes/ })).toBeInTheDocument();
    expect(metricValues()[0]).toBe("6");
    expect(screen.queryByRole("status", { name: "Carregando Início" })).toBeNull();

    refreshFails = false;
    fireEvent.click(within(alert).getByRole("button", { name: "Tentar novamente" }));
    await waitFor(() => expect(metricValues()[0]).toBe("8"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("link", { name: /Marina Lopes/ })).toBeInTheDocument();
  });

  it("redirects to access when a refresh fails with 401 without looping", async () => {
    let refreshFails = false;
    fetchMock.mockImplementation(async (input) => {
      if (isOverviewRequest(input)) {
        if (!refreshFails) return overviewResponse();
        return Response.json(
          {
            type: "about:blank",
            title: "Sessão expirada",
            status: 401,
            detail: "Entre novamente.",
            code: "SESSION_EXPIRED",
          },
          { status: 401 },
        );
      }
      if (isExerciseRequest(input)) return exercisePage();
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    const { client } = renderDashboard({ strict: true });
    expect(await screen.findByRole("link", { name: /Marina Lopes/ })).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();

    refreshFails = true;
    await act(async () => {
      await client.refetchQueries({ queryKey: ["personal-overview"] });
    });

    await waitFor(() =>
      expect(replace).toHaveBeenCalledExactlyOnceWith("/acesso?perfil=personal", {
        scroll: false,
      }),
    );
    expect(screen.getByText("Sessão encerrada. Voltando ao acesso.")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Não foi possível carregar o início" }),
    ).toBeNull();
    expect(screen.queryByText("Não foi possível atualizar.")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => {
      await Promise.resolve();
    });
    expect(replace).toHaveBeenCalledOnce();
  });

  it("keeps inline retry for a non-401 refresh failure", async () => {
    let calls = 0;
    fetchMock.mockImplementation(async (input) => {
      if (isOverviewRequest(input)) {
        calls += 1;
        if (calls === 1) return overviewResponse();
        return Response.json(
          {
            type: "about:blank",
            title: "Acesso negado",
            status: 403,
            detail: "Sem permissão.",
            code: "PERSONAL_ROLE_REQUIRED",
          },
          { status: 403 },
        );
      }
      if (isExerciseRequest(input)) return exercisePage();
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    const { client } = renderDashboard();
    expect(await screen.findByRole("link", { name: /Marina Lopes/ })).toBeInTheDocument();

    await act(async () => {
      await client.refetchQueries({ queryKey: ["personal-overview"] });
    });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível atualizar.");
    expect(
      within(alert).getByRole("button", { name: "Tentar novamente" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Marina Lopes/ })).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("preserves the initial 401 session-expired redirect", async () => {
    fetchMock.mockImplementation(async (input) => {
      if (isOverviewRequest(input)) {
        return Response.json(
          {
            type: "about:blank",
            title: "Sessão expirada",
            status: 401,
            detail: "Entre novamente.",
            code: "SESSION_EXPIRED",
          },
          { status: 401 },
        );
      }
      if (isExerciseRequest(input)) return exercisePage();
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    renderDashboard({ strict: true });

    expect(
      await screen.findByText("Sessão encerrada. Voltando ao acesso."),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(replace).toHaveBeenCalledExactlyOnceWith("/acesso?perfil=personal", {
        scroll: false,
      }),
    );
    expect(replace).toHaveBeenCalledOnce();
    expect(
      screen.queryByRole("heading", { name: "Não foi possível carregar o início" }),
    ).toBeNull();
  });

  it("preserves the initial 403 access-denied state without retry or redirect", async () => {
    fetchMock.mockImplementation(async (input) => {
      if (isOverviewRequest(input)) {
        return Response.json(
          {
            type: "about:blank",
            title: "Acesso negado",
            status: 403,
            detail: "Sem permissão.",
            code: "PERSONAL_ROLE_REQUIRED",
          },
          { status: 403 },
        );
      }
      if (isExerciseRequest(input)) return exercisePage();
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    renderDashboard();

    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByRole("heading", { name: "Acesso indisponível" }),
    ).toBeInTheDocument();
    expect(within(alert).queryByRole("button", { name: "Tentar novamente" })).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });

  it("shows onboarding remediation when a refresh fails with 409 ONBOARDING_REQUIRED and keeps data", async () => {
    let refreshFails = false;
    fetchMock.mockImplementation(async (input) => {
      if (isOverviewRequest(input)) {
        if (!refreshFails) return overviewResponse();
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
    const { client } = renderDashboard();
    expect(await screen.findByRole("link", { name: /Marina Lopes/ })).toBeInTheDocument();

    refreshFails = true;
    await act(async () => {
      await client.refetchQueries({ queryKey: ["personal-overview"] });
    });

    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByRole("heading", { name: "Complete seu perfil profissional" }),
    ).toBeInTheDocument();
    expect(within(alert).getByRole("link", { name: "Completar perfil" })).toHaveAttribute(
      "href",
      "/onboarding",
    );
    expect(within(alert).queryByRole("button", { name: "Tentar novamente" })).toBeNull();
    expect(alert).not.toHaveTextContent("Não foi possível atualizar.");
    expect(screen.getByRole("heading", { name: "Sua base em foco" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Marina Lopes/ })).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it.each([
    1, 5,
  ])("renders %i recent students and pending invites with labelled lists", async (count) => {
    const overview = makeOverview({
      students: {
        total: count,
        active: count,
        inactive: 0,
        withCurrentAssignment: 0,
        withoutCurrentAssignment: count,
      },
      invites: { pending: count, used: 0, expired: 0, revoked: 0 },
      recentStudents: Array.from({ length: count }, (_, index) => studentFor(index)),
      pendingInvites: Array.from({ length: count }, (_, index) => inviteFor(index)),
    });
    fetchMock.mockImplementation(async (input) => {
      if (isOverviewRequest(input)) return overviewResponse(overview);
      if (isExerciseRequest(input)) return exercisePage();
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    renderDashboard();

    const studentsList = await screen.findByRole("list", { name: "Alunos recentes" });
    expect(within(studentsList).getAllByRole("listitem")).toHaveLength(count);
    const studentLinks = within(studentsList).getAllByRole("link");
    expect(studentLinks).toHaveLength(count);
    for (const link of studentLinks) {
      expect(link).toHaveClass(
        "min-w-0",
        "focus-visible:outline-2",
        "focus-visible:outline-focus-ring",
      );
      expect(within(link).getByText(/Vinculado em/).tagName).toBe("TIME");
    }

    const invitesList = screen.getByRole("list", { name: "Convites pendentes" });
    expect(within(invitesList).getAllByRole("listitem")).toHaveLength(count);
    const inviteLinks = within(invitesList).getAllByRole("link");
    expect(inviteLinks).toHaveLength(count);
    for (const link of inviteLinks) {
      expect(link).toHaveClass(
        "min-w-0",
        "focus-visible:outline-2",
        "focus-visible:outline-focus-ring",
      );
      expect(link).toHaveAttribute("href", "/personal/students");
      expect(within(link).getByText(/Expira em/).tagName).toBe("TIME");
    }
  });

  it("contains long student and invite content while preserving accessible names", async () => {
    const longStudent = {
      ...studentFor(0),
      name: "Maria Fernanda de Albuquerque Santos",
      email: "maria.fernanda.de.albuquerque.santos+personal@example-long-domain.test",
    };
    const longInvite = {
      ...inviteFor(0),
      email: "convite.para.aluno.com.nome.muito.longo@example-long-domain.test",
    };
    const overview = makeOverview({
      students: {
        total: 1,
        active: 1,
        inactive: 0,
        withCurrentAssignment: 0,
        withoutCurrentAssignment: 1,
      },
      invites: { pending: 1, used: 0, expired: 0, revoked: 0 },
      recentStudents: [longStudent],
      pendingInvites: [longInvite],
    });
    fetchMock.mockImplementation(async (input) => {
      if (isOverviewRequest(input)) return overviewResponse(overview);
      if (isExerciseRequest(input)) return exercisePage();
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    renderDashboard();

    const studentName = await screen.findByText(longStudent.name);
    expect(studentName).toHaveClass("truncate");
    expect(studentName.parentElement).toHaveClass("min-w-0", "flex-1");
    const studentEmail = screen.getByText(longStudent.email);
    expect(studentEmail).toHaveClass("truncate");
    const studentLink = studentName.closest("a") as HTMLAnchorElement;
    expect(studentLink).not.toBeNull();
    expect(studentLink).toHaveAttribute("href", `/personal/students/${longStudent.id}`);
    expect(studentLink).toHaveClass(
      "min-w-0",
      "focus-visible:outline-2",
      "focus-visible:outline-focus-ring",
    );
    expect(studentLink).toHaveAccessibleName(new RegExp(escapeRegExp(longStudent.name)));
    expect(studentLink).toHaveAccessibleName(new RegExp(escapeRegExp(longStudent.email)));

    const inviteEmail = screen.getByText(longInvite.email);
    expect(inviteEmail).toHaveClass("break-words");
    expect(inviteEmail.parentElement).toHaveClass("min-w-0", "flex-1");
    const inviteLink = inviteEmail.closest("a") as HTMLAnchorElement;
    expect(inviteLink).not.toBeNull();
    expect(inviteLink).toHaveAttribute("href", "/personal/students");
    expect(inviteLink).toHaveClass(
      "min-w-0",
      "focus-visible:outline-2",
      "focus-visible:outline-focus-ring",
    );
    expect(inviteLink).toHaveAccessibleName(new RegExp(escapeRegExp(longInvite.email)));
    const expires = within(inviteLink).getByText(/Expira em/);
    expect(expires.tagName).toBe("TIME");
    expect(expires).toHaveAttribute("dateTime", longInvite.expiresAt);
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

  it("exposes App-style mobile quick access to all web Personal routes without dropping metrics", async () => {
    fetchMock.mockImplementation(async (input) => responseFor(input));
    renderDashboard();

    expect(
      await screen.findByRole("link", { name: "Alunos: Ver carteira e detalhes" }),
    ).toHaveAttribute("href", "/personal/students");
    expect(
      screen.getByRole("link", { name: "Convites: Criar, listar e revogar" }),
    ).toHaveAttribute("href", "/personal/invites");
    expect(
      screen.getByRole("link", { name: "Treinos: Modelos e planos semanais" }),
    ).toHaveAttribute("href", "/personal/workouts");
    expect(
      screen.getByRole("link", { name: "Exercícios: Catálogo, cadastro e edição" }),
    ).toHaveAttribute("href", "/personal/exercises");
    expect(screen.getByRole("heading", { name: "Acessos rápidos" })).toHaveClass(
      "font-mono",
      "text-ink-tertiary",
    );
    const quickInvite = screen.getByRole("link", { name: "Convidar aluno" });
    expect(quickInvite).toHaveAttribute("href", "/personal/students");
    expect(quickInvite).toHaveClass(
      "rounded-[14px]",
      "bg-brand-400",
      "text-on-brand",
      "font-extrabold",
    );
    expect(metricValues()).toEqual(["6", "4", "2", "12", "2", "3", "2", "3"]);
    const featured = screen.getByText("Sua carteira", { selector: "dt" }).parentElement
      ?.parentElement;
    expect(featured).toHaveClass("rounded-[20px]", "border-brand-400/30");
  });

  it("shows the mobile App summary cards with real overview numbers and details", async () => {
    fetchMock.mockImplementation(async (input) => responseFor(input));
    renderDashboard();

    const summary = await screen.findByRole("region", { name: "Resumo do painel" });
    expect(summary).toHaveClass("lg:hidden");
    for (const label of [
      "Alunos",
      "Convites pendentes",
      "Exercícios ativos",
      "Modelos de treino",
      "Planos",
      "Atribuições",
    ]) {
      expect(within(summary).getByText(label)).toHaveClass("font-mono");
    }
    expect(within(summary).getByText("4 ativos · 2 inativos")).toBeInTheDocument();
    expect(within(summary).getByText("10 do sistema · 2 próprios")).toBeInTheDocument();
    expect(within(summary).getByText("2 publicados · 1 rascunhos")).toBeInTheDocument();
    expect(within(summary).getByText("2 publicados · 0 rascunhos")).toBeInTheDocument();
    expect(
      within(summary).getByText("3 ativas · 1 agendadas · 4 concluídas"),
    ).toBeInTheDocument();
    expect(
      within(summary)
        .getAllByText(/^\d+$/)
        .map((node) => node.textContent),
    ).toEqual(["6", "2", "12", "3", "2", "8"]);
  });

  it("shows the B60 mobile loading skeleton and message", () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    renderDashboard();

    const loading = screen.getByRole("status", { name: "Carregando Início" });
    expect(within(loading).getByText("Carregando seu painel...")).toBeInTheDocument();
    const skeleton = loading.querySelector("[aria-hidden='true'].space-y-3");
    expect(skeleton).not.toBeNull();
    expect(skeleton?.children).toHaveLength(3);
  });

  it("shows the B60 mobile empty state when no student is linked yet", async () => {
    fetchMock.mockImplementation(async (input) => {
      if (isOverviewRequest(input)) return overviewResponse(emptyOverview);
      if (isExerciseRequest(input)) return exercisePage([], 0);
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    renderDashboard();

    const emptyHeading = await screen.findByRole("heading", {
      name: "Nenhum aluno ainda",
    });
    expect(emptyHeading).toHaveClass("font-display", "uppercase");
    expect(
      screen.getByText("Convide o primeiro aluno para montar sua carteira."),
    ).toBeInTheDocument();
    const cta = screen.getByRole("link", { name: "Convidar aluno pelo Início" });
    expect(cta).toHaveAttribute("href", "/personal/students");
    expect(cta).toHaveTextContent("Convidar aluno");
    expect(cta).toHaveClass("min-h-[52px]", "rounded-[14px]", "bg-brand-400");
    expect(screen.queryByRole("region", { name: "Resumo do painel" })).toBeNull();
  });

  it("styles the recovery error card for the mobile App visual", async () => {
    fetchMock.mockImplementation(async (input) => {
      if (isOverviewRequest(input)) return unavailable();
      if (isExerciseRequest(input)) return exercisePage();
      throw new Error(`Unexpected request: ${String(input)}`);
    });
    renderDashboard();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveClass("rounded-[20px]", "text-center");
    expect(
      within(alert).getByRole("heading", { name: "Não foi possível carregar o início" }),
    ).toHaveClass("font-display", "uppercase");
    expect(within(alert).getByRole("button", { name: "Tentar novamente" })).toHaveClass(
      "w-full",
      "bg-brand-400",
      "min-h-[52px]",
    );
  });

  it("only claims the next expiry day when every pending invite is in the overview sample", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-28T12:00:00Z"));
    try {
      const future = {
        id: "66666666-6666-4666-8666-666666666666",
        email: "futuro@example.test",
        createdAt: "2026-12-28T12:00:00Z",
        expiresAt: "2027-01-02T12:00:00Z",
      };
      const singlePending = makeOverview({
        invites: { pending: 1, used: 0, expired: 0, revoked: 0 },
        pendingInvites: [future],
      });
      fetchMock.mockImplementation(async (input) =>
        isOverviewRequest(input)
          ? overviewResponse(singlePending)
          : exercisePage([agachamento]),
      );
      const first = renderDashboard();
      const summary = await screen.findByRole("region", { name: "Resumo do painel" });
      expect(within(summary).getByText("próxima expira em 5 dias")).toBeInTheDocument();
      first.unmount();

      const truncatedPending = makeOverview({
        invites: { pending: 9, used: 1, expired: 1, revoked: 0 },
        pendingInvites: [future],
      });
      fetchMock.mockImplementation(async (input) =>
        isOverviewRequest(input)
          ? overviewResponse(truncatedPending)
          : exercisePage([agachamento]),
      );
      renderDashboard();
      const secondSummary = await screen.findByRole("region", {
        name: "Resumo do painel",
      });
      expect(within(secondSummary).queryByText(/próxima expira/)).toBeNull();
      expect(
        within(secondSummary).getByText("1 usados · 1 expirados · 0 revogados"),
      ).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
