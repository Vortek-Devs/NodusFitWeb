// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TrainingContentEditorClient } from "./training-content-editor-client";

const mockReplace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mockReplace }) }));

const ids = {
  exercise: "10000000-0000-4000-8000-000000000001",
  exercise2: "10000000-0000-4000-8000-000000000009",
  muscleGroup: "10000000-0000-4000-8000-000000000002",
  muscleGroup2: "10000000-0000-4000-8000-000000000003",
  muscleGroup3: "10000000-0000-4000-8000-000000000004",
  template: "20000000-0000-4000-8000-000000000001",
  templateVersion: "20000000-0000-4000-8000-000000000002",
  publishedVersion: "20000000-0000-4000-8000-000000000004",
  errorTemplate: "20000000-0000-4000-8000-000000000005",
  loadingTemplate: "20000000-0000-4000-8000-000000000006",
  plan: "30000000-0000-4000-8000-000000000001",
  publishedPlan: "30000000-0000-4000-8000-000000000002",
  block: "40000000-0000-4000-8000-000000000001",
  workoutExercise: "50000000-0000-4000-8000-000000000001",
  prescription: "60000000-0000-4000-8000-000000000001",
  planWorkout: "70000000-0000-4000-8000-000000000001",
  planWorkoutPublished: "70000000-0000-4000-8000-000000000002",
  student: "80000000-0000-4000-8000-000000000001",
};
const timestamp = "2026-12-18T12:00:00.000Z";
const options = {
  equipment: [{ id: ids.muscleGroup, name: "Halter" }],
  muscleGroups: [
    { id: ids.muscleGroup, name: "Peito" },
    { id: ids.muscleGroup2, name: "Costas" },
    { id: ids.muscleGroup3, name: "Pernas" },
  ],
};
const exercise = {
  id: ids.exercise,
  ownerPersonalId: null,
  name: "Exercício de exemplo",
  status: "ACTIVE",
  modality: "STRENGTH",
  version: 1,
  createdAt: timestamp,
  equipment: [],
  primaryMuscleGroups: [{ id: ids.muscleGroup, name: "Peito" }],
  secondaryMuscleGroups: [],
};
const exercise2 = { ...exercise, id: ids.exercise2 };
const templateItem = {
  id: ids.template,
  name: "Treino de exemplo",
  status: "PUBLISHED",
  version: 1,
  currentPublishedVersionId: ids.templateVersion,
  createdAt: timestamp,
  updatedAt: timestamp,
};
const templateDraft = {
  ...templateItem,
  status: "DRAFT",
  version: 2,
  currentPublishedVersionId: null,
  notes: null,
  blocks: [
    {
      id: ids.block,
      position: 1,
      label: null,
      exercises: [
        {
          id: ids.workoutExercise,
          position: 1,
          exerciseId: ids.exercise,
          notes: null,
          prescription: {
            id: ids.prescription,
            sets: 3,
            repsMin: 8,
            repsMax: 12,
            suggestedLoadKg: null,
            restSeconds: 90,
          },
        },
      ],
    },
  ],
};
const planDraft = {
  id: ids.plan,
  name: "Plano de exemplo",
  status: "DRAFT",
  version: 1,
  currentPublishedVersionId: null,
  createdAt: timestamp,
  updatedAt: timestamp,
  workouts: [
    {
      id: ids.planWorkout,
      position: 1,
      weekday: 1,
      label: null,
      workoutTemplateVersionId: ids.templateVersion,
    },
  ],
};
const publishedPlan = {
  id: ids.publishedPlan,
  name: "Plano de exemplo",
  status: "PUBLISHED",
  version: 2,
  currentPublishedVersionId: ids.publishedVersion,
  createdAt: timestamp,
  updatedAt: timestamp,
  workouts: [
    {
      id: ids.planWorkoutPublished,
      position: 1,
      weekday: 1,
      label: null,
      workoutTemplateVersionId: ids.publishedVersion,
    },
  ],
};
const student = {
  id: ids.student,
  name: "Ana Souza",
  email: "ana@example.test",
  status: "ACTIVE",
  linkedAt: timestamp,
};
const problem = {
  title: "Falha segura",
  detail: "Resposta indisponível.",
  status: 500,
  code: "WORKOUT_TEMPLATE_UNAVAILABLE",
  traceId: "trace-editor",
};
const fetchMock = vi.fn<typeof fetch>();
const clients: QueryClient[] = [];

function paged<T>(items: T[]) {
  return Response.json({ items, page: 1, pageSize: 20, totalCount: items.length });
}

function namedTemplateSelects(container: HTMLElement) {
  return [...container.querySelectorAll(".f3b2-plan-workout select")].filter(
    (select): select is HTMLSelectElement =>
      select.getAttribute("aria-label")?.startsWith("Treino de ") === true,
  );
}

function stubEditorViewport(isMobile: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query === "(max-width: 1023px)" ? isMobile : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

function mount(kind: "modelo" | "plano", resourceId?: string) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false },
    },
  });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>
      <TrainingContentEditorClient kind={kind} resourceId={resourceId} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("mobile B61 — editor de treino e plano", () => {
  it("novo treino vazio: configuração, estado vazio, biblioteca e ações do desenho", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/v1/exercises/options"))
        return Promise.resolve(Response.json(options));
      if (url.includes("/v1/exercises?"))
        return Promise.resolve(paged([exercise, exercise2]));
      return Promise.reject(new Error(`Unexpected request: ${url}`));
    });
    const { container } = mount("modelo");
    const preview = await screen.findByRole("button", {
      name: "Ver prévia preenchida",
    });

    const form = container.querySelector(".f3b2-workout-form");
    expect(form).toHaveClass("f3b2-page");
    expect(form).not.toHaveAttribute("data-editing");
    expect(screen.getByRole("link", { name: "Voltar aos treinos" })).toHaveAttribute(
      "href",
      "/personal/workouts",
    );
    expect(screen.getByText("Biblioteca de treinos")).toHaveClass("f3b2-editor-kicker");
    expect(container.querySelector(".f3b2-editor-title")).toHaveTextContent(
      "Novo treino",
    );
    const save = screen.getByRole("button", { name: "Salvar rascunho" });
    expect(save).toBeDisabled();
    expect(save).toHaveClass("f3b2-header-btn", "f3b2-header-btn-outline");
    const publish = screen.getByRole("button", { name: "Publicar" });
    expect(publish).toBeDisabled();
    expect(publish).toHaveClass("f3b2-header-btn-primary");

    expect(screen.getByText("Configuração · 01")).toHaveClass("f3b2-kicker");
    expect(screen.getByLabelText("Nome do treino")).toHaveClass("f3b2-input");
    expect(screen.getByLabelText("Orientações do treino")).toHaveClass("f3b2-textarea");
    expect(container.querySelectorAll(".f3b2-metric")).toHaveLength(3);
    expect(container.querySelector(".f3b2-metrics-3")).not.toBeNull();

    expect(container.querySelector(".f3b2-structure-title")).toHaveTextContent(
      "Novo treino",
    );
    const draft = screen.getByText("Rascunho");
    expect(draft).toHaveClass("f3b2-draft-badge", "rounded-full");
    expect(preview).toHaveClass("f3b2-preview-btn");
    expect(screen.getByText("Sua sequência começa aqui")).toHaveClass(
      "f3b2-empty-kicker",
    );
    expect(container.querySelectorAll(".f3b2-step")).toHaveLength(3);

    expect(screen.getByText("Movimentos disponíveis")).toHaveClass("f3b2-library-kicker");
    expect(container.querySelector(".f3b2-library-title")).toHaveTextContent(
      "Biblioteca",
    );
    const search = screen.getByLabelText("Buscar exercício");
    expect(search).toHaveClass("f3b2-library-search-input", "f3b2-input");
    const allChip = screen.getByRole("button", { name: "Todos" });
    expect(allChip).toHaveAttribute("aria-pressed", "true");
    expect(allChip).toHaveClass("f3b2-chip");
    expect(allChip.querySelector("span")).toHaveTextContent("Todos");
    expect(screen.getByRole("button", { name: "Peito" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("button", { name: "Costas" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Pernas" })).toBeVisible();
    expect(container.querySelectorAll(".f3b2-library-item")).toHaveLength(2);
    const addButtons = screen.getAllByRole("button", {
      name: "Adicionar Exercício de exemplo",
    });
    expect(addButtons).toHaveLength(2);
    for (const button of addButtons) expect(button).toHaveClass("f3b2-library-add");
  });

  it("editar treino com um exercício: bloco, prescrição e biblioteca", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith(`/v1/workout-templates/${ids.template}`))
        return Promise.resolve(Response.json(templateDraft));
      if (url.includes("/v1/exercises/options"))
        return Promise.resolve(Response.json(options));
      if (url.includes("/v1/exercises?")) return Promise.resolve(paged([exercise]));
      return Promise.reject(new Error(`Unexpected request: ${url}`));
    });
    const { container } = mount("modelo", ids.template);
    await screen.findByText("Prescrição do movimento");

    const form = container.querySelector(".f3b2-workout-form");
    expect(form).toHaveAttribute("data-editing", "true");
    expect(container.querySelectorAll(".f3b2-block")).toHaveLength(1);
    expect(container.querySelector(".f3b2-block-index")).toHaveTextContent("01");
    expect(container.querySelector(".f3b2-block-name")).toHaveTextContent(
      "Exercício de exemplo",
    );
    const meta = container.querySelector(".f3b2-block-meta");
    expect(meta?.children[0]).toHaveTextContent("1 exercício(s) · 3 séries");
    expect(meta?.children[0]).toHaveClass("max-lg:hidden");
    expect(meta?.children[1]).toHaveTextContent("1 exercício · 3 séries");
    expect(meta?.children[1]).toHaveClass("hidden", "max-lg:inline");
    const removeBlock = screen.getByRole("button", { name: "Remover bloco 1" });
    expect(removeBlock).toHaveClass("f3b2-icon-btn");

    const labels = [...container.querySelectorAll(".f3b2-label-short")].map(
      (node) => node.textContent,
    );
    expect(labels).toEqual([
      "Séries",
      "Repetições mínimas",
      "Repetições máximas",
      "Descanso em segundos",
    ]);
    for (const node of container.querySelectorAll(".f3b2-label-short"))
      expect(node).toHaveClass("max-lg:block");
    const sets = screen.getByLabelText("Séries Exercício de exemplo");
    expect(sets).toHaveValue(3);
    expect(sets).toHaveClass("f3b2-input");
    expect(screen.getByLabelText("Repetições mínimas Exercício de exemplo")).toHaveValue(
      8,
    );
    expect(screen.getByLabelText("Repetições máximas Exercício de exemplo")).toHaveValue(
      12,
    );
    expect(
      screen.getByLabelText("Descanso em segundos Exercício de exemplo"),
    ).toHaveValue(90);
    const load = screen.getByLabelText("Carga sugerida (kg)");
    expect(load).toHaveClass("f3b2-input");
    expect(load.closest(".f3b2-load-field")).not.toBeNull();
    expect(
      screen.getByLabelText("Observações do exercício Exercício de exemplo"),
    ).toHaveClass("f3b2-exercise-notes");
    expect(container.querySelector(".f3b2-exercise-name")).toHaveTextContent(
      "Exercício de exemplo",
    );
    expect(container.querySelector(".f3b2-exercise-remove")).toHaveClass(
      "f3b2-exercise-remove",
    );
    expect(container.querySelectorAll(".f3b2-library-item")).toHaveLength(1);
  });

  it("editar treino no celular: nome e orientações acessíveis pelo painel móvel", async () => {
    stubEditorViewport(true);
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith(`/v1/workout-templates/${ids.template}`))
        return Promise.resolve(Response.json(templateDraft));
      if (url.includes("/v1/exercises/options"))
        return Promise.resolve(Response.json(options));
      if (url.includes("/v1/exercises?")) return Promise.resolve(paged([exercise]));
      return Promise.reject(new Error(`Unexpected request: ${url}`));
    });
    const { container } = mount("modelo", ids.template);
    await screen.findByText("Prescrição do movimento");

    const form = container.querySelector(".f3b2-workout-form");
    const toggle = screen.getByRole("button", { name: "Nome e orientações" });
    expect(toggle).toHaveClass("f3b2-mobile-panel-toggle", "hidden", "max-lg:flex");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveAttribute("aria-controls", "f3b2-workout-config-panel");
    expect(form).not.toHaveAttribute("data-mobile-config-open");
    expect(container.querySelector("#f3b2-workout-config-panel")).not.toBeNull();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveTextContent("Ocultar nome e orientações");
    expect(form).toHaveAttribute("data-mobile-config-open", "true");
    const name = screen.getByLabelText("Nome do treino");
    const guidance = screen.getByLabelText("Orientações do treino");
    expect(name).toHaveValue("Treino de exemplo");
    expect(guidance).toHaveValue("");
    fireEvent.change(name, { target: { value: "Treino editado no celular" } });
    fireEvent.change(guidance, { target: { value: "Manter postura firme." } });
    expect(name).toHaveValue("Treino editado no celular");
    expect(guidance).toHaveValue("Manter postura firme.");

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveTextContent("Nome e orientações");
    expect(form).not.toHaveAttribute("data-mobile-config-open");
  });

  it("novo plano vazio: texto 'abaixo' no celular, vazio e biblioteca", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/v1/workout-templates?"))
        return Promise.resolve(paged([templateItem]));
      return Promise.reject(new Error(`Unexpected request: ${url}`));
    });
    const { container } = mount("plano");
    await screen.findByText("Treino de exemplo");

    const form = container.querySelector(".f3b2-plan-form");
    expect(form).toHaveAttribute("data-empty-plan", "true");
    expect(
      container.querySelector(".f3b2-plan-config .f3b2-section-title"),
    ).toHaveTextContent("Configurar");
    expect(container.querySelectorAll(".f3b2-plan-config .f3b2-metric")).toHaveLength(2);
    expect(container.querySelector(".f3b2-plan-copy")).toHaveTextContent(
      "Planos usam versões publicadas dos treinos",
    );
    expect(container.querySelector(".f3b2-week-title")).toHaveTextContent(
      "Semana de treino",
    );
    expect(container.querySelector(".f3b2-week-name")).toHaveTextContent(
      "Novo plano semanal",
    );
    const mobileEmpty = container.querySelector(".f3b2-plan-mobile-empty");
    expect(mobileEmpty).toHaveTextContent("Adicione o primeiro dia");
    expect(mobileEmpty).toHaveClass("max-lg:block");
    const below = screen.getByText("Escolha um treino publicado na biblioteca abaixo.");
    expect(below).toHaveClass("hidden", "max-lg:inline");
    const right = screen.getByText(
      "Escolha um treino publicado na biblioteca à direita.",
    );
    expect(right).toHaveClass("max-lg:hidden");
    expect(container.querySelector(".f3b2-plan-library-title")).toHaveTextContent(
      "Biblioteca",
    );
    expect(screen.getByLabelText("Buscar treino publicado")).toHaveClass("f3b2-input");
    const templateCard = container.querySelector(".f3b2-plan-template-item");
    expect(templateCard).toHaveTextContent("Treino de exemplo");
    expect(templateCard).toHaveTextContent("Versão 1");
    const addToWeek = screen.getByRole("button", { name: "Adicionar à semana" });
    expect(addToWeek).toHaveClass("f3b2-plan-template-add");
    fireEvent.click(addToWeek);
    expect(form).not.toHaveAttribute("data-empty-plan");
    // No desktop o dia em branco continua visível e o template é acrescentado no dia seguinte.
    expect(container.querySelectorAll(".f3b2-plan-workout")).toHaveLength(2);
  });

  it("novo plano no celular preenche o dia inicial oculto e permite chegar a 7 dias", async () => {
    stubEditorViewport(true);
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/v1/workout-templates?"))
        return Promise.resolve(paged([templateItem]));
      return Promise.reject(new Error(`Unexpected request: ${url}`));
    });
    const { container } = mount("plano");
    await screen.findByText("Treino de exemplo");
    const addToWeek = screen.getByRole("button", { name: "Adicionar à semana" });
    expect(addToWeek).toBeEnabled();

    fireEvent.click(addToWeek);
    expect(container.querySelectorAll(".f3b2-plan-workout")).toHaveLength(1);
    const firstCard = container.querySelector(".f3b2-plan-workout");
    expect(firstCard).toHaveTextContent("Treino 01");
    expect(screen.getByLabelText("Dia da semana")).toHaveValue("1");
    expect(screen.getByLabelText("Treino de segunda-feira")).toHaveValue(
      ids.templateVersion,
    );
    expect(container.querySelector(".f3b2-plan-form")).not.toHaveAttribute(
      "data-empty-plan",
    );

    for (let click = 0; click < 5; click += 1) fireEvent.click(addToWeek);
    expect(container.querySelectorAll(".f3b2-plan-workout")).toHaveLength(6);
    expect(addToWeek).toBeEnabled();
    fireEvent.click(addToWeek);
    expect(container.querySelectorAll(".f3b2-plan-workout")).toHaveLength(7);
    expect(
      screen
        .getAllByLabelText("Dia da semana")
        .map((select) => (select as HTMLSelectElement).value),
    ).toEqual(["1", "2", "3", "4", "5", "6", "7"]);
    const templateSelects = namedTemplateSelects(container);
    expect(templateSelects).toHaveLength(7);
    for (const select of templateSelects) {
      expect(select).toHaveValue(ids.templateVersion);
    }
    expect(addToWeek).toBeDisabled();
  });

  it("novo plano no celular sem dias mostra uma única seção vazia", async () => {
    stubEditorViewport(true);
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes("/v1/workout-templates?"))
        return Promise.resolve(paged([templateItem]));
      return Promise.reject(new Error(`Unexpected request: ${url}`));
    });
    const { container } = mount("plano");
    await screen.findByText("Treino de exemplo");

    fireEvent.click(screen.getByRole("button", { name: "Remover treino 1" }));
    expect(container.querySelectorAll(".f3b2-plan-workout")).toHaveLength(0);
    const mobileEmpty = container.querySelector(".f3b2-plan-mobile-empty");
    expect(mobileEmpty).toHaveTextContent("Adicione o primeiro dia");
    expect(mobileEmpty).toHaveClass("max-lg:block");
    const legacyEmpty = [...container.querySelectorAll(".f3b2-plan-empty")].find(
      (node) => node !== mobileEmpty,
    );
    expect(legacyEmpty).toHaveClass("f3b2-plan-empty", "max-lg:hidden");

    fireEvent.click(screen.getByRole("button", { name: "Adicionar à semana" }));
    expect(container.querySelectorAll(".f3b2-plan-workout")).toHaveLength(1);
    expect(container.querySelector(".f3b2-plan-empty")).toBeNull();
  });

  it("editar plano com um dia: cartão do treino, campos e adicionar treino", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith(`/v1/training-plans/${ids.plan}`))
        return Promise.resolve(Response.json(planDraft));
      if (url.includes("/v1/workout-templates?"))
        return Promise.resolve(paged([templateItem]));
      return Promise.reject(new Error(`Unexpected request: ${url}`));
    });
    const { container } = mount("plano", ids.plan);
    const note = await screen.findByLabelText("Observação opcional");

    const form = container.querySelector(".f3b2-plan-form");
    expect(form).toHaveAttribute("data-editing", "true");
    const card = container.querySelector(".f3b2-plan-workout");
    expect(card).toHaveClass("f3b2-plan-workout");
    expect(container.querySelector(".f3b2-plan-workout-title")).toHaveTextContent(
      "Treino 01",
    );
    expect(container.querySelector(".f3b2-plan-workout-weekday")).toHaveTextContent(
      "Segunda-feira",
    );
    expect(screen.getByRole("button", { name: "Mover treino 1 para cima" })).toHaveClass(
      "f3b2-icon-btn",
    );
    expect(screen.getByRole("button", { name: "Remover treino 1" })).toHaveClass(
      "f3b2-icon-btn",
    );
    const weekday = screen.getByLabelText("Dia da semana");
    expect(weekday).toHaveValue("1");
    expect(weekday).toHaveClass("f3b2-input", "f3b2-select");
    const templateSelect = screen.getByLabelText("Treino de segunda-feira");
    expect(templateSelect).toHaveValue(ids.templateVersion);
    expect(
      await screen.findByRole("option", { name: "Treino de exemplo · v1" }),
    ).toHaveProperty("value", ids.templateVersion);
    expect(note).toHaveClass("f3b2-input", "f3b2-input-note");
    expect(note).toHaveValue("");
    expect(screen.getByRole("button", { name: "Adicionar treino" })).toHaveClass(
      "f3b2-add-workout-btn",
    );
    expect(container.querySelector(".f3b2-plan-config")).not.toBeNull();
    expect(container.querySelector(".f3b2-plan-library")).not.toBeNull();
  });

  it("editar plano no celular: nome do plano e busca da biblioteca acessíveis", async () => {
    stubEditorViewport(true);
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith(`/v1/training-plans/${ids.plan}`))
        return Promise.resolve(Response.json(planDraft));
      if (url.includes("/v1/workout-templates?"))
        return Promise.resolve(Response.json(paged([templateItem])));
      return Promise.reject(new Error(`Unexpected request: ${url}`));
    });
    const { container } = mount("plano", ids.plan);
    await screen.findByLabelText("Observação opcional");

    const form = container.querySelector(".f3b2-plan-form");
    const configToggle = screen.getByRole("button", { name: "Nome do plano" });
    expect(configToggle).toHaveClass(
      "f3b2-mobile-panel-toggle",
      "f3b2-mobile-config-toggle",
      "hidden",
      "max-lg:flex",
    );
    expect(configToggle).toHaveAttribute("aria-expanded", "false");
    expect(configToggle).toHaveAttribute("aria-controls", "f3b2-plan-config-panel");
    expect(form).not.toHaveAttribute("data-mobile-config-open");
    expect(container.querySelector("#f3b2-plan-config-panel")).not.toBeNull();

    fireEvent.click(configToggle);
    expect(configToggle).toHaveAttribute("aria-expanded", "true");
    expect(configToggle).toHaveTextContent("Ocultar nome do plano");
    expect(form).toHaveAttribute("data-mobile-config-open", "true");
    const planName = screen.getByLabelText("Nome do plano");
    expect(planName).toHaveValue("Plano de exemplo");
    fireEvent.change(planName, { target: { value: "Plano editado no celular" } });
    expect(planName).toHaveValue("Plano editado no celular");

    const libraryToggle = screen.getByRole("button", { name: "Biblioteca de treinos" });
    expect(libraryToggle).toHaveClass(
      "f3b2-mobile-panel-toggle",
      "f3b2-mobile-library-toggle",
      "hidden",
      "max-lg:flex",
    );
    expect(libraryToggle).toHaveAttribute("aria-expanded", "false");
    expect(libraryToggle).toHaveAttribute("aria-controls", "f3b2-plan-library-panel");
    expect(form).not.toHaveAttribute("data-mobile-library-open");
    expect(container.querySelector("#f3b2-plan-library-panel")).not.toBeNull();

    fireEvent.click(libraryToggle);
    expect(libraryToggle).toHaveAttribute("aria-expanded", "true");
    expect(libraryToggle).toHaveTextContent("Ocultar biblioteca de treinos");
    expect(form).toHaveAttribute("data-mobile-library-open", "true");
    const search = screen.getByLabelText("Buscar treino publicado");
    expect(search).toHaveClass("f3b2-input");
    fireEvent.change(search, { target: { value: "Supino" } });
    expect(search).toHaveValue("Supino");
    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([url]) =>
            String(url).includes("/v1/workout-templates?") &&
            String(url).includes("search=Supino"),
        ),
      ).toBe(true);
    });

    fireEvent.click(libraryToggle);
    expect(libraryToggle).toHaveAttribute("aria-expanded", "false");
    expect(form).not.toHaveAttribute("data-mobile-library-open");
  });

  it("plano publicado: atribuição com campos, botões e aluno ativo", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes(`/v1/training-plans/${ids.publishedPlan}`))
        return Promise.resolve(Response.json(publishedPlan));
      if (url.includes("/v1/workout-templates/versions/"))
        return Promise.resolve(
          Response.json({
            id: ids.publishedVersion,
            name: "Treino de exemplo",
            versionNumber: 1,
          }),
        );
      if (url.includes("/v1/workout-templates?")) return Promise.resolve(paged([]));
      if (url.includes("/students?")) return Promise.resolve(paged([student]));
      return Promise.reject(new Error(`Unexpected request: ${url}`));
    });
    const { container } = mount("plano", ids.publishedPlan);
    const submit = await screen.findByRole("button", { name: "Atribuir plano" });

    expect(container.querySelector(".f3b2-published-title")).toHaveTextContent(
      "Plano de exemplo",
    );
    expect(screen.getByText("Conteúdo publicado")).toHaveClass("f3b2-published-kicker");
    const back = screen.getByRole("link", { name: "Voltar aos treinos" });
    expect(back).toHaveClass("f3b2-published-btn");
    expect(back).toHaveAttribute("href", "/personal/workouts");
    const createAnother = screen.getByRole("link", { name: "Criar outro plano" });
    expect(createAnother).toHaveClass("f3b2-published-btn-primary");
    expect(createAnother).toHaveAttribute("href", "/personal/workouts/new?tipo=plano");

    expect(screen.getByText("Carteira de alunos")).toHaveClass("f3b2-assignment-kicker");
    expect(container.querySelector(".f3b2-assignment-title")).toHaveTextContent(
      "Atribuir este plano",
    );
    expect(screen.getByLabelText("Buscar aluno ativo")).toHaveClass("f3b2-input");
    const studentSelect = screen.getByLabelText("Aluno");
    expect(studentSelect).toHaveClass("f3b2-input", "f3b2-select");
    expect(screen.getByRole("option", { name: "Ana Souza" })).toHaveProperty(
      "value",
      ids.student,
    );
    expect(screen.getByLabelText("Início")).toHaveClass("f3b2-input");
    expect(screen.getByLabelText("Término opcional")).toHaveClass("f3b2-input");
    expect(submit).toHaveClass("f3b2-assignment-submit");
    expect(submit).toBeDisabled();
  });

  it("plano publicado sem alunos ativos mostra o estado vazio da carteira", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes(`/v1/training-plans/${ids.publishedPlan}`))
        return Promise.resolve(Response.json(publishedPlan));
      if (url.includes("/v1/workout-templates/versions/"))
        return Promise.resolve(
          Response.json({
            id: ids.publishedVersion,
            name: "Treino de exemplo",
            versionNumber: 1,
          }),
        );
      if (url.includes("/v1/workout-templates?")) return Promise.resolve(paged([]));
      if (url.includes("/students?")) return Promise.resolve(paged([]));
      return Promise.reject(new Error(`Unexpected request: ${url}`));
    });
    mount("plano", ids.publishedPlan);
    expect(
      await screen.findByText("Nenhum aluno ativo para receber este plano."),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Gerenciar alunos" })).toHaveAttribute(
      "href",
      "/personal/students",
    );
  });

  it("erro ao abrir: link no topo, cartão de alerta, detalhe e tentar novamente", async () => {
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes(`/v1/workout-templates/${ids.errorTemplate}`))
        return Promise.resolve(Response.json(problem, { status: 500 }));
      if (url.includes("/v1/exercises/options"))
        return Promise.resolve(Response.json(options));
      if (url.includes("/v1/exercises?")) return Promise.resolve(paged([]));
      return Promise.reject(new Error(`Unexpected request: ${url}`));
    });
    const { container } = mount("modelo", ids.errorTemplate);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveClass("f3b2-error-card");
    expect(alert).toHaveTextContent("Não foi possível carregar este treino");
    expect(alert).toHaveTextContent("Resposta indisponível.");
    expect(alert).toHaveTextContent("WORKOUT_TEMPLATE_UNAVAILABLE");
    expect(alert.querySelector(".f3b2-error-title")).not.toBeNull();
    const retry = screen.getByRole("button", { name: "Tentar novamente" });
    expect(retry).toHaveClass("f3b2-error-retry");
    const top = container.querySelector(".f3b2-error-top");
    expect(top).toHaveAttribute("href", "/personal/workouts");
    expect(top).toHaveClass("hidden", "max-lg:flex");
    expect(top).toHaveTextContent("Voltar aos treinos");
    expect(top?.querySelector(".f3b2-error-back-icon")).not.toBeNull();
    expect(container.querySelector(".f3b2-error-back")).toHaveClass("f3b2-error-back");

    const callsBefore = fetchMock.mock.calls.filter(([url]) =>
      String(url).includes(ids.errorTemplate),
    ).length;
    fireEvent.click(retry);
    await waitFor(() => {
      const callsAfter = fetchMock.mock.calls.filter(([url]) =>
        String(url).includes(ids.errorTemplate),
      ).length;
      expect(callsAfter).toBeGreaterThan(callsBefore);
    });
  });

  it("carregando: estado do editor com a classe B61", async () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    const { container } = mount("modelo", ids.loadingTemplate);
    const loading = await screen.findByRole("status");
    expect(loading).toHaveTextContent("Carregando treino…");
    expect(loading).toHaveClass("f3b2-editor-loading", "f3b2-page");
    expect(container.querySelector(".f3b2-editor-title")).toBeNull();
  });
});
