// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StudentInvitesPanel } from "./student-invites-panel";

const pendingId = "21111111-1111-4111-8111-111111111111";
const expiredId = "22222222-2222-4222-8222-222222222222";
const usedId = "23333333-3333-4333-8333-333333333333";
const revokedId = "24444444-4444-4444-8444-444444444444";

function invite(overrides: Record<string, unknown> = {}) {
  return {
    id: pendingId,
    email: "ana@example.test",
    role: "ALUNO",
    status: "PENDING",
    expiresAt: "2026-12-20T12:00:00Z",
    createdAt: "2026-12-10T12:00:00Z",
    usedAt: null,
    ...overrides,
  };
}

function invitesPage(items: ReturnType<typeof invite>[], totalCount = items.length) {
  return Response.json({ items, totalCount, page: 1, pageSize: 20 });
}

function problem(status: number, code: string, detail = "Solicitação indisponível.") {
  return Response.json({ title: "Falha segura", detail, code, status }, { status });
}

const fetchMock = vi.fn<typeof fetch>();
const clients: QueryClient[] = [];

function renderPanel() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>
      <StudentInvitesPanel />
    </QueryClientProvider>,
  );
}

function isListCall(input: RequestInfo | URL, init?: RequestInit) {
  return (
    String(input).startsWith("/api/backend/v1/invites?") &&
    (init?.method ?? "GET") === "GET"
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
  vi.unstubAllGlobals();
});

describe("StudentInvitesPanel", () => {
  it("lists invites with pt-BR status badges and only allows revoking PENDING", async () => {
    fetchMock.mockResolvedValue(
      invitesPage([
        invite(),
        invite({ id: expiredId, email: "bia@example.test", status: "EXPIRED" }),
        invite({
          id: usedId,
          email: "caio@example.test",
          status: "USED",
          usedAt: "2026-12-12T10:00:00Z",
        }),
        invite({ id: revokedId, email: "duda@example.test", status: "REVOKED" }),
      ]),
    );
    renderPanel();

    expect(await screen.findByRole("heading", { name: "Convites" })).toBeInTheDocument();
    expect(await screen.findByText("ana@example.test")).toBeInTheDocument();
    expect(screen.getByText("Pendente")).toBeInTheDocument();
    expect(screen.getByText("Expirado")).toBeInTheDocument();
    expect(screen.getByText("Utilizado")).toBeInTheDocument();
    expect(screen.getByText("Revogado")).toBeInTheDocument();
    expect(screen.getAllByText(/Expira em 20\/12\/2026/)).toHaveLength(4);
    expect(screen.getAllByRole("button", { name: /Revogar convite/ })).toHaveLength(1);
    expect(
      screen.getByRole("button", { name: "Revogar convite de ana@example.test" }),
    ).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/backend/v1/invites?page=1&pageSize=20");
    expect(fetchMock.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("shows loading, empty and recoverable error states", async () => {
    let mode: "pending" | "error" | "empty" = "pending";
    fetchMock.mockImplementation((input, init) => {
      if (!isListCall(input, init)) throw new Error("Unexpected call");
      if (mode === "pending") return new Promise<Response>(() => {});
      if (mode === "error") return Promise.resolve(problem(503, "INVITES_UNAVAILABLE"));
      return Promise.resolve(invitesPage([]));
    });
    renderPanel();
    expect(screen.getByRole("status")).toHaveTextContent("Carregando convites…");

    cleanup();
    mode = "error";
    renderPanel();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar os convites",
    );

    mode = "empty";
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("Nenhum convite enviado")).toBeInTheDocument();
  });

  it("confirms, revokes a PENDING invite and refreshes the list", async () => {
    let revoked = false;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (isListCall(input, init)) {
        return revoked
          ? invitesPage([invite({ status: "REVOKED" })])
          : invitesPage([invite()]);
      }
      if (url.endsWith(`/v1/invites/${pendingId}/revoke`) && init?.method === "POST") {
        revoked = true;
        return Response.json({ id: pendingId, status: "REVOKED" });
      }
      throw new Error(`Unexpected call: ${url}`);
    });
    renderPanel();
    await screen.findByText("Pendente");

    fireEvent.click(
      screen.getByRole("button", { name: "Revogar convite de ana@example.test" }),
    );
    expect(
      screen.getByText("Revogar este convite? O link deixa de funcionar."),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Confirmar revogação do convite de ana@example.test",
      }),
    );

    expect(await screen.findByText("Revogado")).toBeInTheDocument();
    expect(screen.queryByText("Pendente")).toBeNull();
    expect(screen.queryByRole("button", { name: /Revogar convite/ })).toBeNull();
    const revokeCall = fetchMock.mock.calls.find(([input]) =>
      String(input).endsWith(`/v1/invites/${pendingId}/revoke`),
    );
    expect(revokeCall?.[0]).toBe(`/api/backend/v1/invites/${pendingId}/revoke`);
    expect(revokeCall?.[1]?.method).toBe("POST");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
  });

  it("explains a 409 conflict and keeps the invite actionable", async () => {
    fetchMock.mockImplementation(async (input, init) => {
      if (isListCall(input, init)) return invitesPage([invite()]);
      if (String(input).endsWith(`/v1/invites/${pendingId}/revoke`)) {
        return problem(409, "INVITE_NOT_REVOCABLE", "Convite já utilizado.");
      }
      throw new Error(`Unexpected call: ${String(input)}`);
    });
    renderPanel();
    await screen.findByText("Pendente");

    fireEvent.click(
      screen.getByRole("button", { name: "Revogar convite de ana@example.test" }),
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Confirmar revogação do convite de ana@example.test",
      }),
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Este convite não pode mais ser revogado porque já foi utilizado ou expirou.",
    );
    expect(alert).toBeVisible();
    const confirmDialog = screen.getByRole("dialog", {
      name: "Revogar este convite?",
    });
    expect(confirmDialog).toContainElement(alert);
    expect(screen.getByText("Pendente")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Confirmar revogação do convite de ana@example.test",
      }),
    ).toBeEnabled();
  });

  it("blocks Escape and Cancelar while revoking and shows the failure inside the dialog", async () => {
    let resolveRevoke: (response: Response) => void = () => {};
    fetchMock.mockImplementation((input, init) => {
      if (isListCall(input, init)) return Promise.resolve(invitesPage([invite()]));
      if (String(input).endsWith(`/v1/invites/${pendingId}/revoke`)) {
        return new Promise<Response>((resolve) => {
          resolveRevoke = resolve;
        });
      }
      throw new Error(`Unexpected call: ${String(input)}`);
    });
    renderPanel();
    await screen.findByText("Pendente");

    fireEvent.click(
      screen.getByRole("button", { name: "Revogar convite de ana@example.test" }),
    );
    const dialog = screen.getByRole("dialog", { name: "Revogar este convite?" });
    const cancel = screen.getByRole("button", { name: "Cancelar" });
    expect(cancel).toHaveFocus();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Confirmar revogação do convite de ana@example.test",
      }),
    );
    expect(cancel).toBeDisabled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.getByRole("dialog", { name: "Revogar este convite?" }),
    ).toBeInTheDocument();

    resolveRevoke(problem(409, "INVITE_NOT_REVOCABLE", "Convite já utilizado."));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Este convite não pode mais ser revogado porque já foi utilizado ou expirou.",
    );
    expect(dialog).toContainElement(alert);
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeEnabled();

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Revogar este convite?" })).toBeNull(),
    );
  });
});
