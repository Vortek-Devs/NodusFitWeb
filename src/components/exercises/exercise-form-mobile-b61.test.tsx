// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExerciseForm } from "./exercise-form";

const navigation = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => navigation }));

const exerciseId = "11111111-1111-4111-8111-111111111111";
const equipmentId = "22222222-2222-4222-8222-222222222222";
const primaryId = "33333333-3333-4333-8333-333333333333";
const secondaryId = "44444444-4444-4444-8444-444444444444";
const ownerId = "55555555-5555-4555-8555-555555555555";
const options = {
  equipment: [{ id: equipmentId, name: "Halter" }],
  muscleGroups: [
    { id: primaryId, name: "Peito" },
    { id: secondaryId, name: "Costas" },
  ],
};
const detail = {
  id: exerciseId,
  ownerPersonalId: ownerId,
  name: "Supino reto",
  instructions: "Controle a descida.",
  status: "ACTIVE",
  modality: "STRENGTH",
  version: 3,
  createdAt: "2026-12-18T12:00:00.000Z",
  updatedAt: "2026-12-18T12:00:00.000Z",
  equipment: options.equipment,
  primaryMuscleGroups: [options.muscleGroups[0]],
  secondaryMuscleGroups: [options.muscleGroups[1]],
};

const fetchMock = vi.fn<typeof fetch>();
const clients: QueryClient[] = [];

function mount(props: Parameters<typeof ExerciseForm>[0] = {}) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false },
    },
  });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>
      <ExerciseForm {...props} />
    </QueryClientProvider>,
  );
}

function requestPath(input: RequestInfo | URL) {
  return typeof input === "string"
    ? input
    : input instanceof URL
      ? input.href
      : input.url;
}

beforeEach(() => {
  navigation.replace.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("mobile B61 — exercício (novo, editar, leitura, arquivamento)", () => {
  it("novo: campos, cards de seleção, placeholder de instruções e ações do desenho", async () => {
    fetchMock.mockImplementation(async (input) => {
      const path = requestPath(input);
      if (path.endsWith("/options")) return Response.json(options);
      throw new Error(`Unexpected request: ${path}`);
    });
    const { container } = mount();

    const name = await screen.findByLabelText("Nome do exercício");
    expect(container.querySelector(".f3b1-page.f3b1-form-root")).not.toBeNull();
    const back = screen.getByRole("link", { name: "Voltar para exercícios" });
    expect(back).toHaveAttribute("href", "/personal/exercises");
    expect(back).toHaveClass("f3b1-back");
    expect(back.querySelector("svg")).toHaveClass("hidden", "max-lg:block");
    expect(screen.getByRole("heading", { name: "Novo exercício" })).toHaveClass(
      "max-lg:text-[24px]",
    );
    expect(screen.getByText("Catálogo personalizado")).toHaveClass("max-lg:text-[12px]");
    expect(name).toHaveClass("max-lg:rounded-lg");
    expect(name.tagName).toBe("INPUT");
    expect(screen.getByText("Nome do exercício")).toHaveClass("block");
    expect(screen.getByLabelText("Modalidade")).toHaveClass("f3b1-select");
    const instructions = screen.getByLabelText("Instruções");
    expect(instructions).toHaveAttribute("placeholder", " ");
    expect(instructions).toHaveClass("max-lg:h-[96px]");
    const placeholder = container.querySelector(".f3b1-instructions-placeholder");
    expect(placeholder).toHaveTextContent("Opcional. Até 2.000 caracteres.");
    expect(placeholder).toHaveClass("max-lg:block");
    expect(container.querySelector("#exercise-instructions-help")).toHaveClass(
      "max-lg:sr-only",
    );
    const equipmentSet = screen.getByText("Equipamentos").closest("fieldset");
    expect(equipmentSet).toHaveClass("f3b1-checklist", "max-lg:rounded-xl", "max-lg:p-3");
    const musclesSet = screen.getByText("Grupos musculares").closest("fieldset");
    expect(musclesSet).toHaveClass("f3b1-muscles", "max-lg:rounded-xl", "max-lg:p-3");
    const muscleLabel = screen.getByRole("checkbox", {
      name: "Peito como grupo principal",
    });
    expect(muscleLabel).toHaveClass("f3b1-checkbox", "max-lg:appearance-none");
    expect(muscleLabel.closest("li")).toHaveClass("max-lg:grid-cols-2");
    const actions = screen.getByRole("button", { name: "Criar exercício" })
      .parentElement as HTMLElement;
    expect(actions).toHaveClass("f3b1-actions", "grid-cols-[3fr_4fr]");
    expect(screen.getByRole("link", { name: "Cancelar" })).toHaveClass("max-lg:min-h-11");
    expect(screen.getByRole("button", { name: "Criar exercício" })).toHaveClass(
      "max-lg:min-h-11",
    );
  });

  it("editar: dados preenchidos, cartão de arquivamento e confirmação acessível", async () => {
    fetchMock.mockImplementation(async (input) => {
      const path = requestPath(input);
      if (path.endsWith("/options")) return Response.json(options);
      if (path.endsWith(`/v1/exercises/${exerciseId}`)) return Response.json(detail);
      throw new Error(`Unexpected request: ${path}`);
    });
    mount({ exerciseId });

    const name = await screen.findByLabelText("Nome do exercício");
    expect(name).toHaveValue("Supino reto");
    expect(screen.getByRole("heading", { name: "Editar exercício" })).toHaveClass(
      "max-lg:text-[24px]",
    );
    expect(screen.getByText("Meu exercício")).toBeVisible();
    expect(screen.getByLabelText("Instruções")).toHaveValue("Controle a descida.");
    expect(screen.getByRole("checkbox", { name: "Selecionar Halter" })).toBeChecked();
    expect(screen.getByRole("button", { name: "Salvar alterações" })).toHaveClass(
      "max-lg:min-h-11",
    );

    const archive = screen.getByRole("button", { name: "Arquivar exercício" });
    expect(archive).toHaveClass(
      "max-lg:-mb-5",
      "max-lg:flex",
      "max-lg:min-h-11",
      "max-lg:w-[190px]",
    );
    expect(archive.closest("section")).toHaveClass("f3b1-archive", "max-lg:p-3");
    fireEvent.click(archive);
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("Confirmar arquivamento?");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(archive).toHaveFocus();
  });

  it("somente leitura: selos, título e detalhes sem editor nem link de voltar no celular", async () => {
    fetchMock.mockImplementation(async (input) => {
      const path = requestPath(input);
      if (path.endsWith("/options")) {
        return Response.json(
          { title: "Falha", detail: "Opções indisponíveis.", status: 500, code: "X" },
          { status: 500 },
        );
      }
      if (path.endsWith(`/v1/exercises/${exerciseId}`)) {
        return Response.json({ ...detail, ownerPersonalId: null });
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    mount({ exerciseId });

    expect(await screen.findByRole("heading", { name: "Supino reto" })).toHaveClass(
      "max-lg:text-[24px]",
    );
    expect(screen.getByRole("link", { name: "Voltar para exercícios" })).toHaveClass(
      "max-lg:hidden",
    );
    expect(screen.getByText("Exercício do sistema")).toHaveClass("max-lg:px-2.5");
    expect(screen.getByText("Ativo")).toHaveClass("max-lg:px-2.5");
    expect(
      screen.getByText(
        "Este item é mantido pelo sistema e está disponível somente para visualização.",
      ),
    ).toHaveClass("max-lg:max-w-[255px]");
    expect(screen.queryByLabelText("Nome do exercício")).toBeNull();
    expect(screen.queryByRole("button", { name: "Salvar alterações" })).toBeNull();
    const details = screen.getByText("Modalidade").closest("dl");
    expect(details).toHaveClass("max-lg:rounded-xl", "max-lg:p-3");
    expect(screen.getByText("Modalidade")).toHaveClass("max-lg:normal-case");
    expect(screen.getByText("Grupos principais")).toBeVisible();
  });

  it("carregando: esqueleto do editor com status acessível", async () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    mount({ exerciseId });
    const loading = await screen.findByRole("status", {
      name: "Carregando exercício",
    });
    expect(loading).toHaveClass("f3b1-loading");
    expect(loading.querySelectorAll('[aria-hidden="true"]')).toHaveLength(3);
  });

  it("erro ao carregar: alerta com tentar novamente", async () => {
    fetchMock.mockImplementation(async (input) => {
      const path = requestPath(input);
      if (path.endsWith("/options")) return Response.json(options);
      return Response.json(
        {
          title: "Falha segura",
          detail: "Solicitação indisponível.",
          code: "EXERCISE_CATALOG_UNAVAILABLE",
          traceId: "trace-exercise",
          status: 500,
        },
        { status: 500 },
      );
    });
    mount({ exerciseId });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível carregar o exercício");
    expect(alert).toHaveTextContent("Solicitação indisponível.");
    expect(alert).toHaveTextContent("Correlação: trace-exercise");
    expect(within(alert).getByRole("button", { name: "Tentar novamente" })).toBeVisible();
  });
});
