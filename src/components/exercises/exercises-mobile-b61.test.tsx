// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExercisesCatalogClient } from "./exercises-catalog-client";

const navigation = vi.hoisted(() => ({
  params: new URLSearchParams(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/personal/exercises",
  useRouter: () => ({ replace: navigation.replace }),
  useSearchParams: () => navigation.params,
}));

const ownId = "53dc1d29-040b-4d67-9f16-c908bdd65660";
const systemId = "68b8cd20-f648-4093-8918-d4eeb3970b7c";
const ownerId = "a28f355f-a284-47ba-b76e-1b58a970852c";
const equipmentId = "d6b2f7ae-4f77-4604-9901-d1c73c7a64a9";
const muscleId = "239a4a18-8cfe-4c0c-9bed-75a7d9990f54";
const timestamp = "2026-12-18T12:00:00.000Z";

const equipment = { id: equipmentId, name: "Halter" };
const muscle = { id: muscleId, name: "Peito" };
const mine = {
  id: ownId,
  ownerPersonalId: ownerId,
  name: "Supino reto",
  status: "ACTIVE",
  modality: "STRENGTH",
  version: 3,
  createdAt: timestamp,
  equipment: [equipment],
  primaryMuscleGroups: [muscle],
  secondaryMuscleGroups: [],
} as const;
const system = {
  ...mine,
  id: systemId,
  ownerPersonalId: null,
  name: "Agachamento livre",
  modality: "STRENGTH",
  equipment: [],
  primaryMuscleGroups: [],
} as const;
const options = { equipment: [equipment], muscleGroups: [muscle] };
const fetchMock = vi.fn<typeof fetch>();
const clients: QueryClient[] = [];

function page(items = [mine, system]) {
  return Response.json({ items, totalCount: items.length, page: 1, pageSize: 20 });
}

function problem(status: number) {
  return Response.json(
    {
      title: "Falha segura",
      detail: "Solicitação indisponível.",
      code: "EXERCISE_CATALOG_UNAVAILABLE",
      traceId: "trace-exercise",
      status,
    },
    { status },
  );
}

function installSuccessfulApi(listResponse: () => Response = () => page()) {
  fetchMock.mockImplementation((input, init) => {
    const url = String(input);
    if (url.endsWith("/v1/exercises/options"))
      return Promise.resolve(Response.json(options));
    if (url.endsWith(`/${ownId}/archive`) && init?.method === "POST") {
      return Promise.resolve(
        Response.json({
          id: ownId,
          ownerPersonalId: ownerId,
          name: mine.name,
          instructions: null,
          status: "ARCHIVED",
          modality: mine.modality,
          version: 4,
          equipmentIds: [equipmentId],
          primaryMuscleGroupIds: [muscleId],
          secondaryMuscleGroupIds: [],
          createdAt: timestamp,
          updatedAt: timestamp,
        }),
      );
    }
    if (url.includes("/v1/exercises?")) return Promise.resolve(listResponse());
    return Promise.reject(new Error(`Unexpected request: ${url}`));
  });
}

function renderCatalog(url = "") {
  navigation.params = new URLSearchParams(url);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  clients.push(client);
  const tree = () => (
    <QueryClientProvider client={client}>
      <ExercisesCatalogClient />
    </QueryClientProvider>
  );
  const view = render(tree());
  navigation.replace.mockImplementation((path: string) => {
    const destination = new URL(path, "http://localhost");
    if (destination.pathname !== "/personal/exercises") return;
    navigation.params = destination.searchParams;
    view.rerender(tree());
  });
  return view;
}

beforeEach(() => {
  navigation.replace.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("mobile B61 — exercícios", () => {
  it("lista: cards com ações de toque, filtros em pílula e paginação", async () => {
    installSuccessfulApi();
    const { container } = renderCatalog();
    const cards = await screen.findByRole("list", { name: "Catálogo de exercícios" });

    expect(container.querySelector(".f3b1-page.f3b1-catalog")).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Exercícios" })).toHaveClass(
      "max-lg:text-[24px]",
    );
    expect(screen.getByRole("link", { name: "Novo exercício" })).toHaveClass(
      "max-lg:min-h-11",
    );
    const search = screen.getByRole("textbox", { name: "Buscar exercício" });
    expect(search).toHaveAttribute("placeholder", "Buscar exercício por nome");
    expect(search).toHaveClass("max-lg:pl-3");
    expect(search.parentElement?.querySelector("svg")).toHaveClass("max-lg:hidden");
    for (const filter of [
      "Filtrar por status",
      "Filtrar por origem",
      "Filtrar por equipamento",
      "Filtrar por grupo muscular",
      "Ordenar exercícios",
    ]) {
      expect(screen.getByRole("combobox", { name: filter })).toHaveClass("f3b1-select");
    }

    expect(cards).toHaveClass("xl:hidden");
    const ownCard = within(cards).getByText(mine.name).closest("li");
    expect(ownCard).toHaveClass("f3b1-catalog-card", "max-lg:p-2.5");
    expect(within(ownCard as HTMLElement).getByText("Meu exercício")).toHaveClass(
      "max-lg:px-2.5",
    );
    expect(within(ownCard as HTMLElement).getByText("Modalidade")).toHaveClass(
      "f3b1-detail-label",
    );
    const edit = within(ownCard as HTMLElement).getByRole("link", {
      name: `Editar ${mine.name}`,
    });
    expect(edit).toHaveClass("max-lg:min-h-11", "max-lg:rounded-[10px]");
    expect(
      within(ownCard as HTMLElement).getByRole("button", {
        name: `Arquivar ${mine.name}`,
      }),
    ).toHaveClass("max-lg:min-h-11");
    const systemCard = within(cards).getByText(system.name).closest("li");
    expect(
      within(systemCard as HTMLElement).getByRole("link", {
        name: `Ver detalhes de ${system.name}`,
      }),
    ).toBeVisible();
    expect(
      within(systemCard as HTMLElement).queryByRole("button", {
        name: `Arquivar ${system.name}`,
      }),
    ).toBeNull();

    const pagination = screen.getByRole("navigation", {
      name: "Paginação dos exercícios",
    });
    expect(
      within(pagination).getByRole("button", { name: "Página anterior" }),
    ).toHaveClass("max-lg:min-h-11", "max-lg:px-6");
    expect(within(pagination).getByText("Página 1")).toBeVisible();
  });

  it("confirmar arquivamento: confirmação substitui o conteúdo do próprio card", async () => {
    installSuccessfulApi();
    renderCatalog();
    const cards = await screen.findByRole("list", { name: "Catálogo de exercícios" });
    const ownCard = within(cards).getByText(mine.name).closest("li") as HTMLElement;

    fireEvent.click(
      within(ownCard).getByRole("button", { name: `Arquivar ${mine.name}` }),
    );
    const dialog = within(ownCard).getByRole("alertdialog", {
      name: `Arquivar ${mine.name}?`,
    });
    expect(dialog).toHaveClass("max-lg:min-w-0", "max-lg:border-0");
    expect(
      within(dialog).getByText("O exercício deixa de aparecer no catálogo ativo."),
    ).toBeVisible();
    const cancel = within(dialog).getByRole("button", { name: "Cancelar" });
    const confirm = within(dialog).getByRole("button", {
      name: `Confirmar arquivamento de ${mine.name}`,
    });
    expect(cancel).toHaveClass("max-lg:min-h-11", "max-lg:rounded-[10px]");
    expect(confirm).toHaveClass("max-lg:min-h-11", "max-lg:bg-brand-400");

    fireEvent.click(confirm);
    expect(await screen.findByText(`${mine.name} foi arquivado.`)).toHaveAttribute(
      "role",
      "status",
    );
    const archiveCall = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith(`/${ownId}/archive`),
    );
    expect(archiveCall?.[1]?.method).toBe("POST");
    expect(JSON.parse(String(archiveCall?.[1]?.body))).toMatchObject({
      expectedVersion: 3,
      operationId: expect.any(String),
    });
  });

  it("confirmar arquivamento: cancelar e Escape devolvem o foco ao gatilho depois de fechar", async () => {
    installSuccessfulApi();
    renderCatalog();
    const cards = await screen.findByRole("list", { name: "Catálogo de exercícios" });
    const ownCard = within(cards).getByText(mine.name).closest("li") as HTMLElement;
    const trigger = within(ownCard).getByRole("button", {
      name: `Arquivar ${mine.name}`,
    });
    const originalFocus = trigger.focus.bind(trigger);
    let dialogOpenWhenFocused: boolean | null = null;
    const focusSpy = vi.spyOn(trigger, "focus").mockImplementation(() => {
      dialogOpenWhenFocused = ownCard.querySelector('[role="alertdialog"]') !== null;
      originalFocus();
    });

    const openDialog = () => {
      fireEvent.click(trigger);
      return within(ownCard).getByRole("alertdialog");
    };
    const expectFocusReturned = () => {
      expect(focusSpy).toHaveBeenCalledTimes(1);
      expect(dialogOpenWhenFocused).toBe(false);
      expect(ownCard.querySelector('[role="alertdialog"]')).toBeNull();
      expect(trigger).toHaveFocus();
    };

    let dialog = openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expectFocusReturned();

    focusSpy.mockClear();
    dialogOpenWhenFocused = null;
    dialog = openDialog();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expectFocusReturned();
  });

  it("vazio: estado sem dados com botão Criar exercício e sem filtros no celular", async () => {
    installSuccessfulApi(() => page([]));
    const { container } = renderCatalog();

    const title = await screen.findByRole("heading", {
      name: "Nenhum exercício disponível",
    });
    expect(title).toHaveClass("max-lg:font-display", "max-lg:text-[20px]");
    expect(
      screen.getByText("Crie seu primeiro exercício para começar o catálogo."),
    ).toBeVisible();
    const create = screen.getByRole("link", { name: "Criar exercício" });
    expect(create).toHaveAttribute("href", "/personal/exercises/new");
    expect(create).toHaveClass(
      "max-lg:-mb-5",
      "max-lg:flex",
      "max-lg:min-h-11",
      "max-lg:w-[310px]",
    );
    expect(title.closest("section")).toHaveClass("f3b1-state-card", "max-lg:px-4");
    expect(
      container.querySelector('section[aria-label="Filtros do catálogo"]')?.parentElement,
    ).toHaveClass("max-lg:hidden");
  });

  it("filtro sem resultado: estado com Limpar filtros que limpa a busca", async () => {
    installSuccessfulApi(() => page([]));
    renderCatalog("search=salto");

    const title = await screen.findByRole("heading", {
      name: "Nenhum exercício corresponde aos filtros",
    });
    expect(title).toHaveClass("max-lg:text-[17px]", "max-lg:leading-[22px]");
    expect(screen.getByText("Ajuste a busca ou limpe os filtros.")).toBeVisible();
    const clear = screen.getByRole("button", { name: "Limpar filtros" });
    expect(clear).toHaveClass("max-lg:min-h-11", "max-lg:bg-brand-400");
    fireEvent.click(clear);
    expect(navigation.replace).toHaveBeenCalled();
    expect(navigation.params.has("search")).toBe(false);
  });

  it("carregando: três blocos do esqueleto no celular", () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    renderCatalog();
    const loading = screen.getByRole("status", { name: "Carregando exercícios" });
    const blocks = loading.querySelectorAll('[aria-hidden="true"]');
    expect(blocks).toHaveLength(3);
    for (const block of blocks) {
      expect(block).toHaveClass("max-lg:h-[80px]", "max-lg:rounded-xl");
    }
  });

  it("erro de rede: mantém a dica de conexão só no celular e o texto genérico no desktop", async () => {
    fetchMock.mockImplementation((input) =>
      String(input).endsWith("/options")
        ? Promise.resolve(Response.json(options))
        : Promise.reject(new TypeError("Failed to fetch")),
    );
    renderCatalog();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível carregar os exercícios");
    expect(within(alert).getByText("Tente novamente.")).toHaveClass("max-lg:hidden");
    expect(
      within(alert).getByText("Verifique sua conexão e tente novamente."),
    ).toHaveClass("hidden", "max-lg:inline");
  });

  it("erro: mantém a mensagem da API, o código e a correlação visíveis no celular", async () => {
    fetchMock.mockImplementation((input) =>
      String(input).endsWith("/options")
        ? Promise.resolve(Response.json(options))
        : Promise.resolve(problem(500)),
    );
    renderCatalog();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveClass("max-lg:px-4", "max-lg:pb-2.5");
    expect(alert).toHaveTextContent("Não foi possível carregar os exercícios");
    expect(alert).toHaveTextContent("Solicitação indisponível.");
    expect(alert).toHaveTextContent("EXERCISE_CATALOG_UNAVAILABLE");
    const trace = within(alert).getByText(/Correlação: trace-exercise/);
    expect(trace).not.toHaveClass("max-lg:hidden");
    const retry = within(alert).getByRole("button", { name: "Tentar novamente" });
    expect(retry).toHaveClass(
      "max-lg:-mb-5",
      "max-lg:flex",
      "max-lg:min-h-11",
      "max-lg:w-[310px]",
    );
  });
});
