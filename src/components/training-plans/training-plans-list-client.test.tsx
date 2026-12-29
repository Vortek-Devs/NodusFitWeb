// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TrainingPlansListClient } from "./training-plans-list-client";

vi.mock("next/navigation", () => ({
  usePathname: () => "/personal/workouts",
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const timestamp = "2026-09-29T12:00:00Z";

afterEach(() => vi.unstubAllGlobals());

describe("training hub", () => {
  it("shows separate canonical template and weekly-plan collections", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("workout-templates")) {
        return Response.json({
          items: [
            {
              id: "10000000-0000-4000-8000-000000000001",
              name: "Treino A",
              status: "PUBLISHED",
              version: 2,
              currentPublishedVersionId: "10000000-0000-4000-8000-000000000002",
              createdAt: timestamp,
              updatedAt: timestamp,
            },
          ],
          page: 1,
          pageSize: 20,
          totalCount: 1,
        });
      }
      if (url.includes("training-plans")) {
        return Response.json({
          items: [
            {
              id: "20000000-0000-4000-8000-000000000001",
              name: "Plano semanal",
              status: "DRAFT",
              version: 1,
              currentPublishedVersionId: null,
              createdAt: timestamp,
              updatedAt: timestamp,
            },
          ],
          page: 1,
          pageSize: 20,
          totalCount: 1,
        });
      }
      return Response.json({ items: [], page: 1, pageSize: 20, totalCount: 0 });
    });
    vi.stubGlobal("fetch", fetcher);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <TrainingPlansListClient />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("link", { name: "Novo treino" })).toHaveAttribute(
      "href",
      "/personal/workouts/new?tipo=modelo",
    );
    expect(await screen.findByRole("link", { name: "Novo plano" })).toHaveAttribute(
      "href",
      "/personal/workouts/new?tipo=plano",
    );
    expect(await screen.findByRole("link", { name: "Treino A" })).toBeInTheDocument();
    expect(
      await screen.findByRole("link", { name: "Plano semanal" }),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole("table")).toHaveLength(2));
    expect(fetcher).toHaveBeenCalledWith(
      expect.stringContaining("/api/backend/v1/workout-templates"),
      expect.any(Object),
    );
    expect(fetcher).toHaveBeenCalledWith(
      expect.stringContaining("/api/backend/v1/training-plans"),
      expect.any(Object),
    );
  });

  it("opens inline App-style detail from mobile cards and keeps the editor link", async () => {
    const templateId = "10000000-0000-4000-8000-000000000001";
    const versionId = "10000000-0000-4000-8000-000000000002";
    const planId = "20000000-0000-4000-8000-000000000001";
    const templateDetail = {
      id: templateId,
      name: "Treino A",
      status: "PUBLISHED",
      version: 2,
      currentPublishedVersionId: versionId,
      createdAt: timestamp,
      updatedAt: timestamp,
      notes: "Foco em força",
      blocks: [
        {
          id: "30000000-0000-4000-8000-000000000001",
          position: 1,
          label: "Bloco A",
          exercises: [
            {
              id: "40000000-0000-4000-8000-000000000001",
              position: 1,
              exerciseId: "50000000-0000-4000-8000-000000000001",
              notes: null,
              prescription: {
                id: "60000000-0000-4000-8000-000000000001",
                sets: 4,
                repsMin: 8,
                repsMax: 10,
                suggestedLoadKg: null,
                restSeconds: 60,
              },
            },
          ],
        },
      ],
    };
    const planDetail = {
      id: planId,
      name: "Plano semanal",
      status: "PUBLISHED",
      version: 1,
      currentPublishedVersionId: planId,
      createdAt: timestamp,
      updatedAt: timestamp,
      workouts: [
        {
          id: "70000000-0000-4000-8000-000000000001",
          position: 1,
          weekday: 1,
          label: "Peito",
          workoutTemplateVersionId: versionId,
        },
      ],
    };
    const templatesPage = {
      items: [
        {
          id: templateId,
          name: "Treino A",
          status: "PUBLISHED",
          version: 2,
          currentPublishedVersionId: versionId,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      ],
      page: 1,
      pageSize: 20,
      totalCount: 1,
    };
    const plansPage = {
      items: [
        {
          id: planId,
          name: "Plano semanal",
          status: "PUBLISHED",
          version: 1,
          currentPublishedVersionId: planId,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      ],
      page: 1,
      pageSize: 20,
      totalCount: 1,
    };
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes(`/v1/workout-templates/${templateId}`)) {
        return Response.json(templateDetail);
      }
      if (url.includes(`/v1/training-plans/${planId}`)) {
        return Response.json(planDetail);
      }
      if (url.includes("/v1/workout-templates?")) return Response.json(templatesPage);
      if (url.includes("/v1/training-plans?")) return Response.json(plansPage);
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetcher);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <TrainingPlansListClient />
      </QueryClientProvider>,
    );

    const templateButton = await screen.findByRole("button", { name: /Treino A/ });
    expect(templateButton).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(templateButton);

    expect(await screen.findByText("Foco em força")).toBeInTheDocument();
    expect(screen.getByText("1 bloco · 1 exercício")).toBeInTheDocument();
    expect(screen.getByText("Bloco A")).toBeInTheDocument();
    expect(screen.getByText("4 séries · 8–10 reps · 60s descanso")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Editar modelo" })).toHaveAttribute(
      "href",
      `/personal/workouts/${templateId}?tipo=modelo`,
    );
    expect(templateButton).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Fechar detalhes" }));
    expect(screen.queryByText("Foco em força")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Plano semanal/ }));
    expect(await screen.findByText("Segunda-feira")).toBeInTheDocument();
    expect(screen.getByText("Treino A · Peito")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Editar plano" })).toHaveAttribute(
      "href",
      `/personal/workouts/${planId}?tipo=plano`,
    );
  });

  it("shows loading, empty and recoverable error states for both collections", async () => {
    const fetcher = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetcher);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const renderHub = () =>
      render(
        <QueryClientProvider client={queryClient}>
          <TrainingPlansListClient />
        </QueryClientProvider>,
      );

    fetcher.mockImplementation(() => new Promise<Response>(() => {}));
    const loadingView = renderHub();
    expect(screen.getAllByText("Carregando…")).toHaveLength(2);
    expect(screen.getAllByRole("status")).toHaveLength(2);
    loadingView.unmount();
    queryClient.clear();

    fetcher.mockImplementation(async () =>
      Response.json(
        { title: "Falha", status: 503, code: "UNAVAILABLE", detail: "Indisponível." },
        { status: 503 },
      ),
    );
    const errorView = renderHub();
    expect(
      await screen.findAllByText("Não foi possível carregar esta lista"),
    ).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Tentar novamente" })).toHaveLength(2);
    errorView.unmount();
    queryClient.clear();

    fetcher.mockImplementation(async () =>
      Response.json({ items: [], page: 1, pageSize: 20, totalCount: 0 }),
    );
    renderHub();
    expect(await screen.findByText("Sua biblioteca está vazia")).toBeInTheDocument();
    expect(screen.getByText("Nenhum plano semanal ainda")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Criar primeiro treino" })).toHaveAttribute(
      "href",
      "/personal/workouts/new?tipo=modelo",
    );
    expect(screen.getByRole("link", { name: "Criar primeiro plano" })).toHaveAttribute(
      "href",
      "/personal/workouts/new?tipo=plano",
    );
  });
});
