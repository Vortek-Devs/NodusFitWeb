// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isUpdateNoticeSuppressed } from "@/components/pwa/update-notice-overlay";
import { PersonalInvitesClient } from "./personal-invites-client";

const pendingId = "21111111-1111-4111-8111-111111111111";
const fetchMock = vi.fn<typeof fetch>();
const clients: QueryClient[] = [];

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

function invitesPage(items = [invite()], totalCount = items.length) {
  return Response.json({ items, totalCount, page: 1, pageSize: 20 });
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>
      <PersonalInvitesClient />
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
  vi.unstubAllGlobals();
});

describe("PersonalInvitesClient", () => {
  it("combines the existing invites panel with a reusable invite form", async () => {
    const created = {
      id: "31111111-1111-4111-8111-111111111111",
      link: "https://app.example.test/cadastro?token=opaque-invite-token",
      expiresAt: "2026-12-30T12:00:00Z",
    };
    let createdInvite = false;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (
        url.startsWith("/api/backend/v1/invites?") &&
        (init?.method ?? "GET") === "GET"
      ) {
        return createdInvite
          ? invitesPage(
              [
                invite(),
                invite({
                  id: created.id,
                  email: "aluno@nodus.test",
                  expiresAt: created.expiresAt,
                }),
              ],
              2,
            )
          : invitesPage();
      }
      if (url === "/api/backend/v1/invites" && init?.method === "POST") {
        createdInvite = true;
        return Response.json(created, { status: 201 });
      }
      throw new Error(`Unexpected call: ${url}`);
    });

    renderPage();
    expect(await screen.findByText("ana@example.test")).toBeInTheDocument();
    expect(screen.getByText("Pendente")).toBeInTheDocument();
    expect(screen.getByText("Vence em 20/12/2026")).toBeInTheDocument();
    const heading = screen.getByRole("heading", { name: "Convites" });
    expect(heading.parentElement).toHaveClass("hidden", "lg:block");
    expect(screen.queryByRole("heading", { name: "Convites" })).toBe(heading);

    const openButton = screen.getByRole("button", { name: "Convidar aluno" });
    expect(openButton).toHaveClass("rounded-[14px]", "min-h-[52px]");
    fireEvent.click(openButton);
    expect(screen.getByRole("button", { name: "Fechar convite" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "E-mail do aluno" }), {
      target: { value: " Aluno@Nodus.test " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Gerar convite" }));

    expect(await screen.findByRole("link", { name: "Abrir convite" })).toHaveAttribute(
      "href",
      created.link,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Convite criado para aluno@nodus.test.",
    );
    const postCall = fetchMock.mock.calls.find(
      ([path, request]) =>
        path === "/api/backend/v1/invites" && request?.method === "POST",
    );
    expect(JSON.parse(String(postCall?.[1]?.body))).toMatchObject({
      email: "aluno@nodus.test",
      operationId: expect.stringMatching(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      ),
    });
  });

  it("keeps the existing revoke confirmation flow on the dedicated screen", async () => {
    let revoked = false;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (
        url.startsWith("/api/backend/v1/invites?") &&
        (init?.method ?? "GET") === "GET"
      ) {
        return revoked ? invitesPage([invite({ status: "REVOKED" })]) : invitesPage();
      }
      if (url.endsWith(`/v1/invites/${pendingId}/revoke`) && init?.method === "POST") {
        revoked = true;
        return Response.json({ id: pendingId, status: "REVOKED" });
      }
      throw new Error(`Unexpected call: ${url}`);
    });

    renderPage();
    await screen.findByText("ana@example.test");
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
    expect(screen.getByText("Revogado")).toHaveClass("bg-hover");
  });

  it("shows the App ready sheet, renews an expired invite from the list and confirms revoke in a sheet", async () => {
    const expiredId = "22222222-2222-4222-8222-222222222222";
    const created = {
      id: "31111111-1111-4111-8111-111111111111",
      link: "https://app.example.test/cadastro?token=renewed",
      expiresAt: "2026-12-30T12:00:00Z",
    };
    let revoked = false;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (
        url.startsWith("/api/backend/v1/invites?") &&
        (init?.method ?? "GET") === "GET"
      ) {
        return revoked
          ? invitesPage([
              invite(),
              invite({ id: expiredId, email: "bia@example.test", status: "REVOKED" }),
            ])
          : invitesPage([
              invite(),
              invite({ id: expiredId, email: "bia@example.test", status: "EXPIRED" }),
            ]);
      }
      if (url === "/api/backend/v1/invites" && init?.method === "POST") {
        return Response.json(created, { status: 201 });
      }
      if (url.endsWith(`/v1/invites/${pendingId}/revoke`) && init?.method === "POST") {
        revoked = true;
        return Response.json({ id: pendingId, status: "REVOKED" });
      }
      throw new Error(`Unexpected call: ${url}`);
    });

    const scrollIntoView = vi.fn();
    Object.defineProperty(Element.prototype, "scrollIntoView", {
      configurable: true,
      value: scrollIntoView,
    });

    renderPage();
    expect(await screen.findByText("bia@example.test")).toBeInTheDocument();

    const revokeTrigger = screen.getByRole("button", {
      name: "Revogar convite de ana@example.test",
    });
    revokeTrigger.focus();
    fireEvent.click(revokeTrigger);
    const revokeSheet = screen.getByRole("dialog", {
      name: "Revogar este convite?",
    });
    expect(revokeSheet).toHaveAttribute("aria-modal", "true");
    expect(revokeSheet).toHaveClass("fixed", "inset-x-0", "bottom-0", "z-50");
    expect(
      screen.getByText("O link enviado para ana@example.test deixa de funcionar."),
    ).toBeInTheDocument();
    expect(screen.getByTestId("revoke-confirm-overlay")).toHaveClass("lg:hidden");
    expect(document.body.style.overflow).toBe("hidden");
    expect(isUpdateNoticeSuppressed()).toBe(true);
    expect(screen.getByRole("button", { name: "Cancelar" })).toHaveFocus();
    expect(revokeSheet).toContainElement(document.activeElement as HTMLElement);

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Revogar este convite?" })).toBeNull(),
    );
    expect(
      screen.getByRole("button", { name: "Revogar convite de ana@example.test" }),
    ).toHaveFocus();
    expect(document.body.style.overflow).toBe("");
    expect(isUpdateNoticeSuppressed()).toBe(false);

    fireEvent.click(
      screen.getByRole("button", { name: "Revogar convite de ana@example.test" }),
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Confirmar revogação do convite de ana@example.test",
      }),
    );

    expect(
      await screen.findByRole("button", { name: "Novo link para bia@example.test" }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("revoke-confirm-sheet")).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: "Novo link para bia@example.test" }),
    );
    const emailInput = screen.getByRole("textbox", {
      name: "E-mail do aluno",
    }) as HTMLInputElement;
    expect(emailInput.value).toBe("bia@example.test");
    expect(emailInput).toHaveFocus();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" });
    expect(screen.getByRole("button", { name: "Fechar convite" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Gerar convite" }));

    const readySheet = await screen.findByRole("dialog", {
      name: "Convite pronto.",
    });
    expect(readySheet).toHaveAttribute("aria-modal", "true");
    expect(readySheet).toHaveClass("fixed", "inset-x-0", "bottom-0", "z-50");
    expect(screen.getByText(/^Para bia@example\.test\. Vale até/)).toHaveClass(
      "lg:hidden",
    );
    expect(screen.getByRole("status")).toHaveClass("hidden", "lg:block");
    expect(
      screen.getByText("O link só aparece agora. Se sair desta tela, gere outro."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copiar link" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Compartilhar" })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");
    expect(isUpdateNoticeSuppressed()).toBe(true);

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Convite pronto." })).toBeNull(),
    );
    expect(document.body.style.overflow).toBe("");
    expect(isUpdateNoticeSuppressed()).toBe(false);
  });
});
