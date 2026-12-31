// @vitest-environment jsdom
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
import { afterEach, describe, expect, it, vi } from "vitest";
import { localCalendarDate } from "@/features/student/student-home-api";
import {
  createSessionQueue,
  enqueueAddSet,
} from "@/features/student/workout-session/workout-session-queue";
import {
  readScreenText,
  type TextStore,
  writeScreenText,
} from "@/features/student/workout-session/workout-session-screen-store";
import {
  readStoredQueue,
  studentSessionsKey,
  writeStoredQueue,
} from "@/features/student/workout-session/workout-session-storage";
import type { MyWorkoutAssignment } from "@/lib/contracts/training";
import {
  jsonResponse,
  makeAssignmentSummary,
  makeAssignmentsPage,
  makeBlock,
  makeExercise,
  makeHomeResponse,
  makeMyWorkoutAssignment,
  makePrescription,
  makeTuesdayWorkout,
  problemResponse,
  STUDENT_IDENTITY,
  uuidFor,
} from "@/test/student-fixtures";
import { StudentTodayClient } from "./student-today-client";

const routerPush = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush, replace: vi.fn(), refresh: vi.fn() }),
}));

const identity = { name: STUDENT_IDENTITY.name, email: STUDENT_IDENTITY.email };

function respond(value: unknown): Response {
  return value instanceof Response ? value : jsonResponse(value);
}

function stubStudentFetch(
  options: {
    home?: unknown | (() => unknown | Promise<unknown>);
    assignment?: MyWorkoutAssignment | null;
    assignments?: (url: string) => unknown | Promise<unknown>;
  } = {},
) {
  const fetcher = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/api/backend/v1/app/student/home")) {
      const home =
        options.home === undefined
          ? makeHomeResponse()
          : typeof options.home === "function"
            ? await options.home()
            : options.home;
      return respond(home);
    }
    if (url.includes("/api/backend/v1/me/workout-assignments")) {
      if (options.assignments) return respond(await options.assignments(url));
      const assignment =
        options.assignment === undefined ? makeMyWorkoutAssignment() : options.assignment;
      return jsonResponse(
        makeAssignmentsPage(
          assignment ? { items: [assignment] } : { items: [], total: 0 },
        ),
      );
    }
    throw new Error(`URL inesperada: ${url}`);
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

function planCard(container: HTMLElement): HTMLElement {
  const card = container.querySelector<HTMLElement>("[data-testid='student-plan-card']");
  if (!card) throw new Error("card do plano ausente");
  return card;
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("StudentTodayClient — Hoje (API decide o plano)", () => {
  it("mostra carregando com cabeçalho, ALUNO, nome e Atualizar", () => {
    stubStudentFetch({ home: () => new Promise(() => {}) });
    render(<StudentTodayClient identity={identity} />);

    expect(screen.getByText("ALUNO")).toBeVisible();
    expect(screen.getByText(STUDENT_IDENTITY.name)).toBeVisible();
    expect(screen.getByRole("button", { name: "Atualizar treinos" })).toHaveTextContent(
      "Atualizar",
    );
    expect(screen.getByRole("heading", { level: 1, name: "Meu treino" })).toBeVisible();
    expect(
      screen.getByRole("status", { name: "Carregando treino..." }),
    ).toBeInTheDocument();
    expect(screen.getByText("Carregando treino...")).toBeVisible();
  });

  it("WORKOUT_AVAILABLE com SCHEDULED na API: Ativo/Desde, treino de hoje, semana e prescrição", async () => {
    const fetcher = stubStudentFetch();
    const { container } = render(<StudentTodayClient identity={identity} />);

    await screen.findByRole("heading", { level: 1, name: "Hipertrofia ABC" });

    // A data local do aparelho vai explícita para student/home.
    expect(
      fetcher.mock.calls.some(
        ([url]) =>
          String(url) === `/api/backend/v1/app/student/home?date=${localCalendarDate()}`,
      ),
    ).toBe(true);
    expect(
      fetcher.mock.calls.some(([url]) =>
        String(url).startsWith("/api/backend/v1/me/workout-assignments?page=1"),
      ),
    ).toBe(true);

    const card = planCard(container);
    expect(
      within(card).getByRole("heading", { level: 2, name: "Hipertrofia ABC" }),
    ).toBeVisible();
    // Status persistido é SCHEDULED, mas dentro da vigência a etiqueta é Ativo/Desde.
    expect(within(card).getByText("Ativo")).toBeVisible();
    expect(within(card).getByText("Desde 29/12/2026")).toBeVisible();
    expect(within(card).queryByText("Agendado")).toBeNull();
    expect(within(card).getByText("Versão 2 · até 04/01/2027")).toBeVisible();

    const todayBox = container.querySelector<HTMLElement>(".student-today-box");
    expect(todayBox).not.toBeNull();
    if (todayBox) {
      expect(within(todayBox).getByText("Hoje · Terça")).toBeVisible();
      expect(
        within(todayBox).getByRole("heading", { level: 3, name: "Peito + Tríceps" }),
      ).toBeVisible();
      expect(within(todayBox).getByText("1 exercício · 1 bloco")).toBeVisible();
    }

    const weekCards = container.querySelectorAll<HTMLElement>(".student-workout-card");
    expect(weekCards).toHaveLength(2);
    expect(within(weekCards[0]).getByText("Hoje")).toBeVisible();
    expect(within(weekCards[0]).getByText("Principal")).toBeVisible();
    expect(within(weekCards[0]).getByText("Supino Reto")).toBeVisible();
    expect(
      within(weekCards[0]).getByText("Desça com controle e suba empurrando a barra."),
    ).toBeVisible();
    expect(
      within(weekCards[0]).getByText("4 séries · 10 reps · 80 kg · 60s descanso"),
    ).toBeVisible();
    expect(within(weekCards[1]).getByText("Sexta")).toBeVisible();
    expect(within(weekCards[1]).getByText("Costas + Bíceps")).toBeVisible();
    expect(within(weekCards[1]).getByText("Costas e bíceps")).toBeVisible();
    expect(
      within(weekCards[1]).getByText("Puxada com escápulas deprimidas."),
    ).toBeVisible();
    expect(
      within(weekCards[1]).getByText(
        "3 séries · 12–15 reps · carga livre · 45s descanso",
      ),
    ).toBeVisible();
    expect(within(weekCards[1]).getByText("Pegada pronada.")).toBeVisible();

    expect(screen.getByText("Semana do plano")).toBeVisible();
    expect(screen.getByText("Histórico e progresso ainda não disponíveis")).toBeVisible();
  });

  it("REST_DAY: plano Ativo/Desde e mensagem de dia sem sessão (sem caixa de treino de hoje)", async () => {
    stubStudentFetch({
      home: makeHomeResponse({
        state: "REST_DAY",
        todayWorkout: null,
      }),
    });
    const { container } = render(<StudentTodayClient identity={identity} />);

    await screen.findByText(
      "Hoje não há sessão neste plano. Confira os outros dias abaixo.",
    );

    const card = planCard(container);
    expect(within(card).getByText("Ativo")).toBeVisible();
    expect(within(card).getByText("Desde 29/12/2026")).toBeVisible();
    expect(container.querySelector(".student-today-box")).toBeNull();
    expect(container.querySelectorAll(".student-workout-card")).toHaveLength(2);
    expect(screen.getByText("4 séries · 10 reps · 80 kg · 60s descanso")).toBeVisible();
  });

  it("UPCOMING_ASSIGNMENT: plano futuro Agendado/Começa em (mesmo com SCHEDULED) e semana do detalhe", async () => {
    const futureAssignment = makeMyWorkoutAssignment({
      startsOn: "2027-01-05",
      endsOn: "2027-02-01",
    });
    const fetcher = stubStudentFetch({
      home: makeHomeResponse({
        referenceDate: "2026-12-28",
        weekday: 1,
        state: "UPCOMING_ASSIGNMENT",
        activeAssignment: null,
        todayWorkout: null,
        nextAssignment: makeAssignmentSummary({
          status: "SCHEDULED",
          startsOn: "2027-01-05",
          endsOn: "2027-02-01",
        }),
        weekSchedule: [],
      }),
      assignment: futureAssignment,
    });
    const { container } = render(<StudentTodayClient identity={identity} />);

    await screen.findByText("Agendado");

    const card = planCard(container);
    expect(within(card).getByText("Começa em 05/01/2027")).toBeVisible();
    expect(within(card).getByText("Versão 2 · até 01/02/2027")).toBeVisible();
    expect(within(card).queryByText("Ativo")).toBeNull();
    expect(container.querySelector(".student-today-box")).toBeNull();
    expect(container.querySelectorAll(".student-workout-card")).toHaveLength(2);
    expect(screen.queryByText("Hoje")).toBeNull();
    expect(
      fetcher.mock.calls.some(([url]) =>
        String(url).startsWith("/api/backend/v1/me/workout-assignments?"),
      ),
    ).toBe(true);
  });

  it("NO_ASSIGNMENT: mostra Nenhum treino atribuído sem consultar atribuições", async () => {
    const fetcher = stubStudentFetch({
      home: makeHomeResponse({
        state: "NO_ASSIGNMENT",
        activeAssignment: null,
        todayWorkout: null,
        nextAssignment: null,
        weekSchedule: [],
      }),
    });
    render(<StudentTodayClient identity={identity} />);

    expect(await screen.findByText("Nenhum treino atribuído")).toBeVisible();
    expect(
      screen.getByText(
        "Quando seu personal publicar e atribuir um plano, ele aparecerá aqui.",
      ),
    ).toBeVisible();
    expect(screen.getByText("Histórico e progresso ainda não disponíveis")).toBeVisible();
    expect(
      fetcher.mock.calls.some(([url]) => String(url).includes("workout-assignments")),
    ).toBe(false);
  });

  it("encontra a prescrição pelo assignmentId fora da primeira página", async () => {
    const page2Assignment = makeMyWorkoutAssignment({
      planVersion: {
        id: makeMyWorkoutAssignment().planVersion.id,
        versionNumber: 2,
        name: "Hipertrofia ABC",
        workouts: [
          makeTuesdayWorkout({
            workoutTemplateVersion: {
              id: makeTuesdayWorkout().workoutTemplateVersion.id,
              versionNumber: 4,
              name: "Peito + Tríceps",
              notes: null,
              blocks: [
                makeBlock({
                  exercises: [
                    makeExercise({
                      prescription: makePrescription({
                        sets: 5,
                        repsMin: 8,
                        repsMax: 8,
                        suggestedLoadKg: 90,
                        restSeconds: 90,
                      }),
                    }),
                  ],
                }),
              ],
            },
          }),
          makeMyWorkoutAssignment().planVersion.workouts[1],
        ],
      },
    });
    const page1Items = Array.from({ length: 20 }, (_, index) =>
      makeMyWorkoutAssignment({
        id: uuidFor(index + 1),
        planVersion: {
          ...makeMyWorkoutAssignment().planVersion,
          name: "Outro plano",
        },
      }),
    );
    const fetcher = stubStudentFetch({
      home: makeHomeResponse(),
      assignments: (url) =>
        url.includes("page=2")
          ? makeAssignmentsPage({ items: [page2Assignment], page: 2, total: 25 })
          : makeAssignmentsPage({ items: page1Items, page: 1, total: 25 }),
    });
    render(<StudentTodayClient identity={identity} />);

    expect(
      await screen.findByText("5 séries · 8 reps · 90 kg · 90s descanso"),
    ).toBeVisible();
    const assignmentUrls = fetcher.mock.calls
      .map(([url]) => String(url))
      .filter((url) => url.includes("workout-assignments"));
    expect(assignmentUrls).toHaveLength(2);
    expect(assignmentUrls[0]).toContain("page=1");
    expect(assignmentUrls[1]).toContain("page=2");
  });

  it.each([
    [
      "sessão expirada (401)",
      () => problemResponse(401, "SESSION_REQUIRED", "Autenticação necessária."),
      "Sessão expirada",
      "Sua sessão terminou. Entre novamente para ver seus treinos.",
      { role: "link", name: "Entrar novamente", href: "/acesso?perfil=aluno" },
    ],
    [
      "cadastro incompleto (409 ONBOARDING_REQUIRED)",
      () => problemResponse(409, "ONBOARDING_REQUIRED", "Conclua seu vínculo."),
      "Cadastro incompleto",
      "Conclua seu cadastro de aluno para acessar seus treinos.",
      {
        role: "link",
        name: "Concluir cadastro",
        href: "/acesso?perfil=aluno",
      },
    ],
    [
      "e-mail não verificado (403 EMAIL_NOT_VERIFIED)",
      () => problemResponse(403, "EMAIL_NOT_VERIFIED", "Confirme seu e-mail."),
      "Confirme seu e-mail",
      "Confirme seu e-mail para acessar seus treinos.",
      {
        role: "link",
        name: "Confirmar e-mail",
        href: "/acesso?perfil=aluno&verificacao=pendente",
      },
    ],
    [
      "conta bloqueada (403 ACCOUNT_BANNED)",
      () => problemResponse(403, "ACCOUNT_BANNED", "Conta bloqueada."),
      "Conta bloqueada",
      "Sua conta está bloqueada. Entre em contato com o suporte.",
      { role: "link", name: "Falar com o suporte", href: "/contato" },
    ],
    [
      "conta inativa (403 ACCOUNT_INACTIVE)",
      () => problemResponse(403, "ACCOUNT_INACTIVE", "Conta inativa."),
      "Conta inativa",
      "Sua conta está inativa. Entre em contato com o suporte.",
      { role: "link", name: "Falar com o suporte", href: "/contato" },
    ],
    [
      "acesso restrito (403)",
      () => problemResponse(403, "STUDENT_ROLE_REQUIRED", "Somente alunos."),
      "Acesso restrito",
      "Esta área é exclusiva para alunos.",
      { role: "link", name: "Voltar ao acesso", href: "/acesso?perfil=aluno" },
    ],
    [
      "erro genérico (500)",
      () => problemResponse(500, "INTERNAL_ERROR", "Falha."),
      "Não foi possível carregar",
      "Não foi possível carregar seu treino agora. Tente novamente.",
      { role: "button", name: "Tentar novamente" },
    ],
    [
      "sem conexão (fetch rejeitado)",
      () => Promise.reject(new TypeError("Failed to fetch")),
      "Sem conexão",
      "Verifique sua conexão com a internet e tente novamente.",
      { role: "button", name: "Tentar novamente" },
    ],
  ])("%s: estado próprio, nunca como Nenhum treino atribuído", async (_name, makeHome, title, message, action) => {
    stubStudentFetch({ home: makeHome });
    render(<StudentTodayClient identity={identity} />);

    expect(await screen.findByRole("heading", { level: 2, name: title })).toBeVisible();
    expect(screen.getByText(message)).toBeVisible();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText(/Nenhum treino atribuído/i)).toBeNull();
    expect(screen.queryByTestId("student-plan-card")).toBeNull();
    if (action) {
      const element =
        action.role === "link"
          ? screen.getByRole("link", { name: action.name })
          : screen.getByRole("button", { name: action.name });
      if ("href" in action && action.href) {
        expect(element).toHaveAttribute("href", action.href);
      }
    } else {
      expect(screen.queryByRole("button", { name: "Tentar novamente" })).toBeNull();
    }
  });

  it("Tentar novamente recarrega e mostra o treino quando a API volta", async () => {
    let homeCalls = 0;
    const fetcher = stubStudentFetch({
      home: () => {
        homeCalls += 1;
        return homeCalls === 1
          ? problemResponse(500, "INTERNAL_ERROR", "Falha.")
          : makeHomeResponse();
      },
    });
    render(<StudentTodayClient identity={identity} />);

    await screen.findByRole("heading", { level: 2, name: "Não foi possível carregar" });
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));

    await screen.findByRole("heading", { level: 1, name: "Hipertrofia ABC" });
    expect(
      fetcher.mock.calls.filter(([url]) => String(url).includes("/student/home")),
    ).toHaveLength(2);
  });

  it("detalhe ausente na lista vira erro com retry, não 'Nenhum treino atribuído'", async () => {
    stubStudentFetch({
      home: makeHomeResponse(),
      assignment: null,
      assignments: () => makeAssignmentsPage({ items: [], total: 0 }),
    });
    render(<StudentTodayClient identity={identity} />);

    expect(
      await screen.findByRole("heading", { level: 2, name: "Não foi possível carregar" }),
    ).toBeVisible();
    expect(screen.queryByText(/Nenhum treino atribuído/i)).toBeNull();
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeVisible();
  });

  it("WORKOUT_AVAILABLE incoerente (todayWorkout null) cai em erro com retry, não em cartão sem sessão", async () => {
    stubStudentFetch({
      home: makeHomeResponse({ state: "WORKOUT_AVAILABLE", todayWorkout: null }),
    });
    render(<StudentTodayClient identity={identity} />);

    expect(
      await screen.findByRole("heading", { level: 2, name: "Não foi possível carregar" }),
    ).toBeVisible();
    expect(
      screen.getByText("Não foi possível carregar seu treino agora. Tente novamente."),
    ).toBeVisible();
    expect(
      screen.queryByText(
        "Hoje não há sessão neste plano. Confira os outros dias abaixo.",
      ),
    ).toBeNull();
    expect(screen.queryByTestId("student-plan-card")).toBeNull();
    expect(screen.queryByText(/Nenhum treino atribuído/i)).toBeNull();
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeVisible();
  });

  it("recarrega ao voltar para o app quando a data local mudou (visibilitychange)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    vi.setSystemTime(new Date(2026, 11, 29, 23, 30, 0));
    let homeCalls = 0;
    const fetcher = stubStudentFetch({
      home: () => {
        homeCalls += 1;
        return homeCalls === 1
          ? makeHomeResponse({ referenceDate: "2026-12-29", weekday: 2 })
          : makeHomeResponse({
              referenceDate: "2026-12-30",
              weekday: 3,
              state: "REST_DAY",
              todayWorkout: null,
            });
      },
    });
    render(<StudentTodayClient identity={identity} />);

    await screen.findByRole("heading", { level: 1, name: "Hipertrofia ABC" });
    expect(screen.getByText("Terça, 29/12")).toBeVisible();

    // Mesmo dia ao voltar para o app: não recarrega.
    fireEvent(document, new Event("visibilitychange"));
    expect(homeCalls).toBe(1);

    // Dia seguinte (00:05 local): visibilitychange recarrega com a nova data local.
    vi.setSystemTime(new Date(2026, 11, 30, 0, 5, 0));
    fireEvent(document, new Event("visibilitychange"));

    await waitFor(() => expect(homeCalls).toBe(2));
    const homeUrls = fetcher.mock.calls
      .map(([url]) => String(url))
      .filter((url) => url.includes("/student/home"));
    expect(homeUrls[0]).toContain("date=2026-12-29");
    expect(homeUrls[1]).toContain("date=2026-12-30");
    expect(await screen.findByText("Quarta, 30/12")).toBeVisible();
    expect(
      screen.getByText("Hoje não há sessão neste plano. Confira os outros dias abaixo."),
    ).toBeVisible();
  });

  it("com o app visível na virada do dia (sem visibilitychange): recarrega sozinho com a nova data local", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 29, 23, 59, 0, 0));
    let homeCalls = 0;
    const fetcher = stubStudentFetch({
      home: () => {
        homeCalls += 1;
        return homeCalls === 1
          ? makeHomeResponse({ referenceDate: "2026-12-29", weekday: 2 })
          : makeHomeResponse({
              referenceDate: "2026-12-30",
              weekday: 3,
              state: "REST_DAY",
              todayWorkout: null,
            });
      },
    });
    render(<StudentTodayClient identity={identity} />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(screen.getByText("Terça, 29/12")).toBeVisible();
    expect(homeCalls).toBe(1);

    // 23:59 → 00:00:01 locais; nenhum evento de visibilidade é disparado.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(61_000);
    });

    expect(homeCalls).toBe(2);
    const homeUrls = fetcher.mock.calls
      .map(([url]) => String(url))
      .filter((url) => url.includes("/student/home"));
    expect(homeUrls[0]).toContain("date=2026-12-29");
    expect(homeUrls[1]).toContain("date=2026-12-30");
    expect(screen.getByText("Quarta, 30/12")).toBeVisible();
    expect(
      screen.getByText("Hoje não há sessão neste plano. Confira os outros dias abaixo."),
    ).toBeVisible();
  });

  it("StrictMode (monta, desmonta e remonta): carrega até ready e não fica preso em carregando", async () => {
    const fetcher = stubStudentFetch();
    render(
      <StrictMode>
        <StudentTodayClient identity={identity} />
      </StrictMode>,
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Hipertrofia ABC" }),
    ).toBeVisible();
    expect(screen.queryByText("Carregando treino...")).toBeNull();
    expect(
      fetcher.mock.calls.filter(([url]) => String(url).includes("/student/home")).length,
    ).toBeGreaterThanOrEqual(2);
  });

  it("alternar desktop ↔ móvel durante o carregamento não deixa a tela presa em carregando", async () => {
    let onChange: (() => void) | null = null;
    let desktopMatches = false;
    const mediaList = {
      get matches() {
        return desktopMatches;
      },
      media: "(min-width: 1024px)",
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn((_type: string, listener: () => void) => {
        onChange = listener;
      }),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    };
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => mediaList),
    );
    let homeCalls = 0;
    stubStudentFetch({
      home: () => {
        homeCalls += 1;
        // A primeira busca fica pendente e é abortada ao cruzar para o desktop.
        if (homeCalls === 1) return new Promise(() => {});
        return makeHomeResponse();
      },
    });
    render(<StudentTodayClient identity={identity} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(homeCalls).toBe(1);

    desktopMatches = true;
    act(() => {
      onChange?.();
    });
    desktopMatches = false;
    act(() => {
      onChange?.();
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "Hipertrofia ABC" }),
    ).toBeVisible();
    expect(homeCalls).toBe(2);
    expect(screen.queryByText("Carregando treino...")).toBeNull();
  });

  it("viewport desktop (≥lg): não busca dados; ao mudar para o móvel, carrega a tela Hoje", async () => {
    let onChange: (() => void) | null = null;
    let desktopMatches = true;
    const mediaList = {
      get matches() {
        return desktopMatches;
      },
      media: "(min-width: 1024px)",
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn((_type: string, listener: () => void) => {
        onChange = listener;
      }),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    };
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => mediaList),
    );
    const fetcher = stubStudentFetch();
    render(<StudentTodayClient identity={identity} />);

    await Promise.resolve();
    expect(fetcher).not.toHaveBeenCalled();

    desktopMatches = false;
    act(() => {
      onChange?.();
    });

    await screen.findByRole("heading", { level: 1, name: "Hipertrofia ABC" });
    expect(fetcher).toHaveBeenCalled();
  });

  it("Atualizar refaz a chamada e volta ao skeleton", async () => {
    const fetcher = stubStudentFetch();
    render(<StudentTodayClient identity={identity} />);
    await screen.findByRole("heading", { level: 1, name: "Hipertrofia ABC" });

    fireEvent.click(screen.getByRole("button", { name: "Atualizar treinos" }));

    await screen.findByRole("heading", { level: 1, name: "Hipertrofia ABC" });
    await vi.waitFor(() => {
      const homeCalls = fetcher.mock.calls.filter(([url]) =>
        String(url).includes("/student/home"),
      );
      expect(homeCalls).toHaveLength(2);
    });
    // Garante que a segunda resposta também foi aplicada e o card continua visível.
    expect(await screen.findByText("Ativo")).toBeVisible();
  });
});

describe("B2 — botão principal da aba Hoje (Web)", () => {
  function storedQueue(closing = false) {
    const queue = createSessionQueue({
      studentId: STUDENT_IDENTITY.userId,
      sessionId: "sess-1",
      opId: "op-create",
      assignmentId: "assign-1",
      planItemId: "item-1",
      scheduledDate: "2026-12-30",
    });
    return closing ? { ...queue, closing: true } : queue;
  }

  function localStore() {
    return {
      getItem: (key: string) => window.localStorage.getItem(key),
      setItem: (key: string, value: string) => window.localStorage.setItem(key, value),
      removeItem: (key: string) => window.localStorage.removeItem(key),
    };
  }

  it("WORKOUT_AVAILABLE com treino do dia: Começar treino leva para /student/workout", async () => {
    routerPush.mockClear();
    window.localStorage.clear();
    stubStudentFetch();
    render(
      <StudentTodayClient identity={identity} studentId={STUDENT_IDENTITY.userId} />,
    );
    const button = await screen.findByRole("button", { name: "Começar treino" });
    fireEvent.click(button);
    expect(routerPush).toHaveBeenCalledWith("/student/workout");
    expect(screen.queryByRole("button", { name: "Continuar treino" })).toBeNull();
  });

  it("com fila aberta guardada no aparelho: mostra Continuar treino, mesmo sem internet", async () => {
    window.localStorage.clear();
    await writeStoredQueue(localStore(), storedQueue());
    stubStudentFetch({ home: problemResponse(503, "indisponivel") });
    render(
      <StudentTodayClient identity={identity} studentId={STUDENT_IDENTITY.userId} />,
    );
    expect(await screen.findByRole("button", { name: "Continuar treino" })).toBeVisible();
    // fila encerrada (closing) não é "Continuar treino"
    window.localStorage.clear();
    await writeStoredQueue(localStore(), storedQueue(true));
    cleanup();
    stubStudentFetch();
    render(
      <StudentTodayClient identity={identity} studentId={STUDENT_IDENTITY.userId} />,
    );
    expect(await screen.findByRole("button", { name: "Começar treino" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Continuar treino" })).toBeNull();
  });

  it("REST_DAY não mostra botão de treino", async () => {
    window.localStorage.clear();
    stubStudentFetch({
      home: makeHomeResponse({
        state: "REST_DAY",
        todayWorkout: null,
      }),
    });
    render(
      <StudentTodayClient identity={identity} studentId={STUDENT_IDENTITY.userId} />,
    );
    expect(
      (await screen.findAllByRole("heading", { name: "Hipertrofia ABC" })).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Começar treino" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Continuar treino" })).toBeNull();
  });

  it("série recusada: Tentar de novo sem rede mantém stuck com o code ORIGINAL", async () => {
    window.localStorage.clear();
    const queue = enqueueAddSet(storedQueue(), {
      opId: "op-set-1",
      setLogId: "set-1",
      setNumber: 1,
      workoutSessionExerciseId: "ex-1",
      repsCompleted: 10,
      loadKg: 20,
      recordedAt: "2026-12-30T10:00:00.000Z",
    });
    // aviso de série recusada só aparece para treino encerrado (closing)
    const refused = {
      ...queue,
      closing: true,
      ops: queue.ops.map((op) =>
        op.kind === "ADD_SET" ? { ...op, state: "stuck" as const, code: "E_TESTE" } : op,
      ),
    };
    await writeStoredQueue(localStore(), refused);
    // sem rede: todo envio falha; o servidor nunca recusou a série nesta tentativa
    const fetcher = stubStudentFetch({ home: problemResponse(503, "indisponivel") });
    render(
      <StudentTodayClient identity={identity} studentId={STUDENT_IDENTITY.userId} />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    // espera o envio acontecer: só depois o estado final conta (senão lê o stuck inicial)
    await waitFor(() =>
      expect(
        fetcher.mock.calls.some(([input]) =>
          String(input).includes("/v1/sync/operations"),
        ),
      ).toBe(true),
    );
    await waitFor(async () => {
      const read = await readStoredQueue(localStore(), STUDENT_IDENTITY.userId, "sess-1");
      expect(read.status).toBe("ok");
      if (read.status !== "ok") return;
      expect(read.queue.ops.find((op) => op.kind === "ADD_SET")).toMatchObject({
        state: "stuck",
        code: "E_TESTE",
      });
    });
  });

  it("Adendo 16 (Sai 1): troca de aluno no meio do Tentar de novo não envia a fila do aluno anterior", async () => {
    window.localStorage.clear();
    const queue = enqueueAddSet(storedQueue(), {
      opId: "op-set-1",
      setLogId: "set-1",
      setNumber: 1,
      workoutSessionExerciseId: "ex-1",
      repsCompleted: 10,
      loadKg: 20,
      recordedAt: "2026-12-30T10:00:00.000Z",
    });
    const refused = {
      ...queue,
      closing: true,
      ops: queue.ops.map((op) =>
        op.kind === "ADD_SET" ? { ...op, state: "stuck" as const, code: "E_TESTE" } : op,
      ),
    };
    await writeStoredQueue(localStore(), refused);
    const fetcher = stubStudentFetch({ home: problemResponse(503, "indisponivel") });
    const { rerender } = render(
      <StudentTodayClient identity={identity} studentId={STUDENT_IDENTITY.userId} />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    // o aluno ativo troca antes de a leitura da fila do aluno anterior terminar
    rerender(<StudentTodayClient identity={identity} studentId="outro-aluno" />);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(
      fetcher.mock.calls.some(([input]) => String(input).includes("/v1/sync/operations")),
    ).toBe(false);
  });
  it("Adendo 17 (17.1): sair da tela Hoje no meio do Tentar de novo não envia a fila do aluno", async () => {
    window.localStorage.clear();
    const queue = enqueueAddSet(storedQueue(), {
      opId: "op-set-1",
      setLogId: "set-1",
      setNumber: 1,
      workoutSessionExerciseId: "ex-1",
      repsCompleted: 10,
      loadKg: 20,
      recordedAt: "2026-12-30T10:00:00.000Z",
    });
    const refused = {
      ...queue,
      closing: true,
      ops: queue.ops.map((op) =>
        op.kind === "ADD_SET" ? { ...op, state: "stuck" as const, code: "E_TESTE" } : op,
      ),
    };
    await writeStoredQueue(localStore(), refused);
    const fetcher = stubStudentFetch({ home: problemResponse(503, "indisponivel") });
    const { unmount } = render(
      <StudentTodayClient identity={identity} studentId={STUDENT_IDENTITY.userId} />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    // saída da conta: a tela Hoje é desmontada sem novo render, com a leitura ainda em curso
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(
      fetcher.mock.calls.some(([input]) => String(input).includes("/v1/sync/operations")),
    ).toBe(false);
  });

  it("Adendo 17 (17.2): envio falho com rede fora devolve a série recusada a stuck com o code ORIGINAL", async () => {
    window.localStorage.clear();
    const queue = enqueueAddSet(storedQueue(), {
      opId: "op-set-1",
      setLogId: "set-1",
      setNumber: 1,
      workoutSessionExerciseId: "ex-1",
      repsCompleted: 10,
      loadKg: 20,
      recordedAt: "2026-12-30T10:00:00.000Z",
    });
    const refused = {
      ...queue,
      closing: true,
      ops: queue.ops.map((op) =>
        op.kind === "ADD_SET" ? { ...op, state: "stuck" as const, code: "E_TESTE" } : op,
      ),
    };
    await writeStoredQueue(localStore(), refused);
    // a gravação do pending funciona; só o envio falha (rede fora)
    const fetcher = stubStudentFetch({ home: problemResponse(503, "indisponivel") });
    render(
      <StudentTodayClient identity={identity} studentId={STUDENT_IDENTITY.userId} />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    await waitFor(() =>
      expect(
        fetcher.mock.calls.some(([input]) =>
          String(input).includes("/v1/sync/operations"),
        ),
      ).toBe(true),
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    const read = await readStoredQueue(localStore(), STUDENT_IDENTITY.userId, "sess-1");
    expect(read.status).toBe("ok");
    if (read.status !== "ok") return;
    expect(read.queue.ops.find((op) => op.kind === "ADD_SET")).toMatchObject({
      state: "stuck",
      code: "E_TESTE",
    });
  });

  it("Adendo 17 (17.2): troca de aluno com a gravação presa devolve a série recusada a stuck com o code ORIGINAL", async () => {
    window.localStorage.clear();
    const queue = enqueueAddSet(storedQueue(), {
      opId: "op-set-1",
      setLogId: "set-1",
      setNumber: 1,
      workoutSessionExerciseId: "ex-1",
      repsCompleted: 10,
      loadKg: 20,
      recordedAt: "2026-12-30T10:00:00.000Z",
    });
    const refused = {
      ...queue,
      closing: true,
      ops: queue.ops.map((op) =>
        op.kind === "ADD_SET" ? { ...op, state: "stuck" as const, code: "E_TESTE" } : op,
      ),
    };
    await writeStoredQueue(localStore(), refused);
    const fetcher = stubStudentFetch({ home: problemResponse(503, "indisponivel") });
    const { rerender } = render(
      <StudentTodayClient identity={identity} studentId={STUDENT_IDENTITY.userId} />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    // o aluno ativo troca enquanto o Tentar de novo ainda está em curso
    rerender(<StudentTodayClient identity={identity} studentId="outro-aluno" />);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(
      fetcher.mock.calls.some(([input]) => String(input).includes("/v1/sync/operations")),
    ).toBe(false);
    const read = await readStoredQueue(localStore(), STUDENT_IDENTITY.userId, "sess-1");
    expect(read.status).toBe("ok");
    if (read.status !== "ok") return;
    expect(read.queue.ops.find((op) => op.kind === "ADD_SET")).toMatchObject({
      state: "stuck",
      code: "E_TESTE",
    });
  });

  function refusedQueue() {
    const queue = enqueueAddSet(storedQueue(), {
      opId: "op-set-1",
      setLogId: "set-1",
      setNumber: 1,
      workoutSessionExerciseId: "ex-1",
      repsCompleted: 10,
      loadKg: 20,
      recordedAt: "2026-12-30T10:00:00.000Z",
    });
    return {
      ...queue,
      closing: true,
      ops: queue.ops.map((op) =>
        op.kind === "ADD_SET" ? { ...op, state: "stuck" as const, code: "E_TESTE" } : op,
      ),
    };
  }

  it("pós-Luna2 (GitHub a): adoção na Hoje move o texto da tela e a restauração usa o id adotado", async () => {
    window.localStorage.clear();
    await writeStoredQueue(localStore(), refusedQueue());
    const textStore: TextStore = {
      get: async (key) => window.localStorage.getItem(key),
      set: async (key, value) => window.localStorage.setItem(key, value),
      remove: async (key) => window.localStorage.removeItem(key),
    };
    await writeScreenText(
      textStore,
      STUDENT_IDENTITY.userId,
      "sess-1",
      JSON.stringify({ texto: "tela-de-A" }),
    );
    let syncCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/v1/app/student/home")) {
          return problemResponse(503, "indisponivel");
        }
        if (url.includes("/me/workout-assignments")) {
          return jsonResponse(makeAssignmentsPage({ items: [], total: 0 }));
        }
        if (url.includes("/v1/sync/operations")) {
          syncCalls += 1;
          if (syncCalls === 1) {
            return jsonResponse({
              results: [
                {
                  operationId: "op-create",
                  status: "conflict",
                  code: "OPEN_SESSION_ALREADY_EXISTS",
                },
                {
                  operationId: "op-set-1",
                  status: "blocked",
                  code: "DEPENDENCY_FAILED",
                },
              ],
            });
          }
          return new Response("x", { status: 503 });
        }
        if (url.includes("/v1/app/sessions/active")) {
          return jsonResponse({
            hasActiveSession: true,
            session: {
              sessionId: "sess-servidor",
              workoutAssignmentId: "assign-1",
              trainingPlanVersionItemId: "item-1",
              version: 1,
              status: "IN_PROGRESS",
              exercises: [],
            },
          });
        }
        throw new Error(`URL inesperada: ${url}`);
      }),
    );
    render(
      <StudentTodayClient identity={identity} studentId={STUDENT_IDENTITY.userId} />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(syncCalls).toBeGreaterThanOrEqual(2));
    await waitFor(async () => {
      const adopted = await readStoredQueue(
        localStore(),
        STUDENT_IDENTITY.userId,
        "sess-servidor",
      );
      expect(adopted.status).toBe("ok");
      if (adopted.status === "ok") {
        expect(adopted.queue.ops.find((op) => op.kind === "ADD_SET")).toMatchObject({
          state: "stuck",
          code: "E_TESTE",
        });
      }
    });
    const old = await readStoredQueue(localStore(), STUDENT_IDENTITY.userId, "sess-1");
    expect(old.status).toBe("empty");
    const newText = await readScreenText(
      textStore,
      STUDENT_IDENTITY.userId,
      "sess-servidor",
    );
    expect(newText.status).toBe("ok");
    if (newText.status === "ok") expect(newText.text).toContain("tela-de-A");
    expect(
      (await readScreenText(textStore, STUDENT_IDENTITY.userId, "sess-1")).status,
    ).toBe("empty");
  });

  it.each([
    "leitura inválida",
    "gravação notSaved",
  ])("Luna delta4 (3): adoção com falha no texto (%s) não avança em silêncio; fila antiga fica e retry visível", async (mode) => {
    window.localStorage.clear();
    await writeStoredQueue(localStore(), refusedQueue());
    const textStore: TextStore = {
      get: async (key) => window.localStorage.getItem(key),
      set: async (key, value) => window.localStorage.setItem(key, value),
      remove: async (key) => window.localStorage.removeItem(key),
    };
    if (mode === "leitura inválida") {
      window.localStorage.setItem(
        `nodusfit.treino.tela.v1.${STUDENT_IDENTITY.userId}.sess-1.meta`,
        "{meta quebrada",
      );
    } else {
      await writeScreenText(
        textStore,
        STUDENT_IDENTITY.userId,
        "sess-1",
        JSON.stringify({ texto: "tela-de-A" }),
      );
    }
    const realSetItem = Storage.prototype.setItem;
    const setItemSpy =
      mode === "gravação notSaved"
        ? vi.spyOn(Storage.prototype, "setItem").mockImplementation(function setItem(
            this: Storage,
            key: string,
            value: string,
          ) {
            if (key.includes(".tela.v1.") && key.includes(".sess-servidor.")) {
              throw new Error("sem espaço");
            }
            realSetItem.call(this, key, value);
          })
        : null;
    let syncCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/v1/app/student/home")) {
          return problemResponse(503, "indisponivel");
        }
        if (url.includes("/me/workout-assignments")) {
          return jsonResponse(makeAssignmentsPage({ items: [], total: 0 }));
        }
        if (url.includes("/v1/sync/operations")) {
          syncCalls += 1;
          if (syncCalls === 1) {
            return jsonResponse({
              results: [
                {
                  operationId: "op-create",
                  status: "conflict",
                  code: "OPEN_SESSION_ALREADY_EXISTS",
                },
                {
                  operationId: "op-set-1",
                  status: "blocked",
                  code: "DEPENDENCY_FAILED",
                },
              ],
            });
          }
          return new Response("x", { status: 503 });
        }
        if (url.includes("/v1/app/sessions/active")) {
          return jsonResponse({
            hasActiveSession: true,
            session: {
              sessionId: "sess-servidor",
              workoutAssignmentId: "assign-1",
              trainingPlanVersionItemId: "item-1",
              version: 1,
              status: "IN_PROGRESS",
              exercises: [],
            },
          });
        }
        throw new Error(`URL inesperada: ${url}`);
      }),
    );
    render(
      <StudentTodayClient identity={identity} studentId={STUDENT_IDENTITY.userId} />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(syncCalls).toBeGreaterThanOrEqual(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    const old = await readStoredQueue(localStore(), STUDENT_IDENTITY.userId, "sess-1");
    expect(old.status).toBe("ok");
    if (old.status === "ok") {
      expect(old.queue.ops.find((op) => op.kind === "ADD_SET")).toMatchObject({
        state: "stuck",
        code: "E_TESTE",
      });
    }
    expect(
      (await readStoredQueue(localStore(), STUDENT_IDENTITY.userId, "sess-servidor"))
        .status,
    ).toBe("empty");
    expect(await screen.findByRole("button", { name: "Tentar de novo" })).toBeVisible();
    setItemSpy?.mockRestore();
  });

  it("Adendo 19 (17.3/17.4): lista de sessões ilegível não envia no Tentar de novo e não sobrescreve a lista", async () => {
    window.localStorage.clear();
    await writeStoredQueue(localStore(), refusedQueue());
    window.localStorage.setItem(studentSessionsKey(STUDENT_IDENTITY.userId), "{ilegivel");
    const fetcher = stubStudentFetch({ home: problemResponse(503, "indisponivel") });
    render(
      <StudentTodayClient identity={identity} studentId={STUDENT_IDENTITY.userId} />,
    );
    // a tela carregou (erro da API com retry): só então conta a ausência do aviso
    await screen.findByRole("button", { name: "Tentar novamente" });
    // lista ilegível: a tela não oferece o Tentar de novo da série recusada
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(
      fetcher.mock.calls.some(([input]) => String(input).includes("/v1/sync/operations")),
    ).toBe(false);
    expect(window.localStorage.getItem(studentSessionsKey(STUDENT_IDENTITY.userId))).toBe(
      "{ilegivel",
    );
  });

  it("Adendo 19 (17.4): falha ao gravar o Tentar de novo não envia; na nova tentativa o MESMO opId sai", async () => {
    window.localStorage.clear();
    await writeStoredQueue(localStore(), refusedQueue());
    let failWrites = true;
    const realSetItem = Storage.prototype.setItem;
    const setItemSpy = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(function setItem(this: Storage, key: string, value: string) {
        if (failWrites) throw new Error("gravação recusada");
        realSetItem.call(this, key, value);
      });
    const fetcher = stubStudentFetch({ home: problemResponse(503, "indisponivel") });
    render(
      <StudentTodayClient identity={identity} studentId={STUDENT_IDENTITY.userId} />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(
      fetcher.mock.calls.some(([input]) => String(input).includes("/v1/sync/operations")),
    ).toBe(false);
    failWrites = false;
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() =>
      expect(
        fetcher.mock.calls.some(([input]) =>
          String(input).includes("/v1/sync/operations"),
        ),
      ).toBe(true),
    );
    setItemSpy.mockRestore();
    const bodies = fetcher.mock.calls
      .filter(([input]) => String(input).includes("/v1/sync/operations"))
      .map((call) => String((call as unknown as [unknown, RequestInit?])[1]?.body ?? ""));
    expect(bodies.join("")).toContain("op-set-1");
  });

  // Adendo 21 (20.3): o envio do Tentar de novo fica preso de verdade até a liberação
  function holdSyncSends(answer: () => Response | Promise<Response>) {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const syncBodies: { operations: { operationId: string; operationKind: string }[] }[] =
      [];
    const base = stubStudentFetch({ home: problemResponse(503, "indisponivel") });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (!String(input).includes("/v1/sync/operations")) return base(input);
        syncBodies.push(JSON.parse(String(init?.body ?? "{}")));
        await gate;
        return answer();
      }),
    );
    return { release, syncBodies };
  }

  it("Adendo 21 (20.3a): troca de aluno com o envio preso no Tentar de novo não envia nem regrava a fila do aluno anterior", async () => {
    window.localStorage.clear();
    await writeStoredQueue(localStore(), refusedQueue());
    const held = holdSyncSends(() => problemResponse(503, "indisponivel"));
    const { rerender } = render(
      <StudentTodayClient identity={identity} studentId={STUDENT_IDENTITY.userId} />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(held.syncBodies.length).toBe(1));
    // com o envio preso, a fila já está gravada como pending (a gravação não ficou para trás)
    const during = await readStoredQueue(localStore(), STUDENT_IDENTITY.userId, "sess-1");
    expect(
      during.status === "ok" && during.queue.ops.find((op) => op.kind === "ADD_SET"),
    ).toMatchObject({ state: "pending" });
    rerender(<StudentTodayClient identity={identity} studentId="outro-aluno" />);
    held.release();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(held.syncBodies.length).toBe(1);
    const read = await readStoredQueue(localStore(), STUDENT_IDENTITY.userId, "sess-1");
    expect(read.status).toBe("ok");
    if (read.status !== "ok") return;
    expect(read.queue.ops.find((op) => op.kind === "ADD_SET")).toMatchObject({
      state: "stuck",
      code: "E_TESTE",
    });
  });

  it("Adendo 21 (20.1a): sair da tela no meio do reenvio não manda mais nada e devolve a recusada a stuck com o code original", async () => {
    window.localStorage.clear();
    await writeStoredQueue(localStore(), refusedQueue());
    const held = holdSyncSends(() => problemResponse(503, "indisponivel"));
    const { unmount } = render(
      <StudentTodayClient identity={identity} studentId={STUDENT_IDENTITY.userId} />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(held.syncBodies.length).toBe(1));
    // saída da conta com o envio preso
    unmount();
    held.release();
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(held.syncBodies.length).toBe(1);
    const read = await readStoredQueue(localStore(), STUDENT_IDENTITY.userId, "sess-1");
    expect(read.status).toBe("ok");
    if (read.status !== "ok") return;
    expect(read.queue.ops.find((op) => op.kind === "ADD_SET")).toMatchObject({
      state: "stuck",
      code: "E_TESTE",
    });
  });

  it("Adendo 21 (20.3b): troca de aluno logo após o primeiro lote aplicado não envia o segundo lote", async () => {
    window.localStorage.clear();
    let queue = storedQueue();
    for (let i = 1; i <= 101; i += 1) {
      queue = enqueueAddSet(queue, {
        opId: `op-set-${i}`,
        setLogId: `set-${i}`,
        setNumber: i,
        workoutSessionExerciseId: "ex-1",
        repsCompleted: 10,
        loadKg: 20,
        recordedAt: "2026-12-30T10:00:00.000Z",
      });
    }
    queue = {
      ...queue,
      closing: true,
      ops: queue.ops.map((op) =>
        op.kind === "ADD_SET" && op.opId === "op-set-1"
          ? { ...op, state: "stuck" as const, code: "E_TESTE" }
          : op,
      ),
    };
    await writeStoredQueue(localStore(), queue);
    // o servidor aplica o primeiro lote; o aluno troca antes de o segundo sair
    let rerenderAs: ((studentId: string) => void) | undefined;
    const held = holdSyncSends(() => {
      rerenderAs?.("outro-aluno");
      return jsonResponse({
        results: held.syncBodies[0].operations.map((op) => ({
          operationId: op.operationId,
          status: "applied",
          canonicalVersion: 1,
        })),
      });
    });
    const { rerender } = render(
      <StudentTodayClient identity={identity} studentId={STUDENT_IDENTITY.userId} />,
    );
    rerenderAs = (studentId) =>
      rerender(<StudentTodayClient identity={identity} studentId={studentId} />);
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(held.syncBodies.length).toBe(1));
    expect(held.syncBodies[0].operations.length).toBe(100);
    held.release();
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(held.syncBodies.length).toBe(1);
  });
});
