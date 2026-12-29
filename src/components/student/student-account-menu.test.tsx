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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, makeMeResponse, problemResponse } from "@/test/student-fixtures";
import { StudentAccountMenu } from "./student-account-menu";

const { signOut, navigateToAccess } = vi.hoisted(() => ({
  signOut: vi.fn(),
  navigateToAccess: vi.fn(),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut } }));
vi.mock("@/features/student/student-navigation", () => ({ navigateToAccess }));

const identity = { name: "Ana Costa", email: "ana@example.test" };

beforeEach(() => {
  signOut.mockReset().mockResolvedValue({ error: null });
  navigateToAccess.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.body.style.overflow = "";
  document.documentElement.style.overflow = "";
  for (const child of Array.from(document.body.children)) child.removeAttribute("inert");
});

function openMenu() {
  fireEvent.click(
    screen.getByRole("button", { name: "Abrir menu da conta de Ana Costa" }),
  );
  return screen.getByRole("dialog", { name: "Menu da conta" });
}

describe("StudentAccountMenu", () => {
  it("abre a folha em portal com foco, prende o fundo e fecha com Escape devolvendo o foco", () => {
    const { container } = render(<StudentAccountMenu identity={identity} />);
    const dialog = openMenu();

    expect(within(dialog).getByText("Ana Costa")).toBeVisible();
    expect(within(dialog).getByText("ana@example.test")).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Perfil" })).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Sair" })).toBeVisible();
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.documentElement.style.overflow).toBe("hidden");
    expect(container).toHaveAttribute("inert");
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog", { name: "Menu da conta" })).toBeNull();
    expect(document.body.style.overflow).toBe("");
    expect(document.documentElement.style.overflow).toBe("");
    expect(container).not.toHaveAttribute("inert");
    expect(
      screen.getByRole("button", { name: "Abrir menu da conta de Ana Costa" }),
    ).toHaveFocus();
  });

  it("não fecha no pointerdown fora; fecha no click do véu e devolve o foco ao gatilho", () => {
    render(<StudentAccountMenu identity={identity} />);
    openMenu();
    const overlay = screen.getByTestId("student-account-overlay");

    fireEvent.pointerDown(overlay);
    expect(screen.getByRole("dialog", { name: "Menu da conta" })).toBeVisible();

    fireEvent.click(overlay);
    expect(screen.queryByRole("dialog", { name: "Menu da conta" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Abrir menu da conta de Ana Costa" }),
    ).toHaveFocus();
  });

  it("fechar ao cruzar para ≥1024px com a folha aberta: libera inert/scroll e não devolve foco ao gatilho oculto", () => {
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
    const { container } = render(<StudentAccountMenu identity={identity} />);
    openMenu();
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.documentElement.style.overflow).toBe("hidden");
    expect(container).toHaveAttribute("inert");

    // Gira o aparelho / alarga a janela até o breakpoint desktop (≥lg).
    desktopMatches = true;
    act(() => {
      onChange?.();
    });

    expect(screen.queryByRole("dialog", { name: "Menu da conta" })).toBeNull();
    expect(document.body.style.overflow).toBe("");
    expect(document.documentElement.style.overflow).toBe("");
    expect(container).not.toHaveAttribute("inert");
    // O gatilho está oculto pela casca lg:hidden: não deve receber o foco de volta.
    expect(
      screen.getByRole("button", { name: "Abrir menu da conta de Ana Costa" }),
    ).not.toHaveFocus();
    expect(document.activeElement).toBe(document.body);
  });

  it("refoca o primeiro controle ao trocar menu ↔ perfil dentro do diálogo", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(makeMeResponse())));
    render(<StudentAccountMenu identity={identity} />);
    const dialog = openMenu();
    expect(
      within(dialog).getByRole("button", { name: "Fechar menu da conta" }),
    ).toHaveFocus();

    fireEvent.click(within(dialog).getByRole("button", { name: "Perfil" }));
    const voltar = await within(dialog).findByRole("button", { name: "Voltar" });
    expect(voltar).toHaveFocus();
    expect(dialog.contains(document.activeElement)).toBe(true);
    await within(dialog).findByText("Situação do vínculo");
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.click(voltar);
    expect(
      within(dialog).getByRole("button", { name: "Fechar menu da conta" }),
    ).toHaveFocus();
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("Perfil busca /api/backend/me e mostra os dados reais somente leitura", async () => {
    const fetcher = vi.fn().mockResolvedValue(jsonResponse(makeMeResponse()));
    vi.stubGlobal("fetch", fetcher);
    render(<StudentAccountMenu identity={identity} />);
    const dialog = openMenu();

    fireEvent.click(within(dialog).getByRole("button", { name: "Perfil" }));

    expect(await within(dialog).findByText("Situação do vínculo")).toBeVisible();
    expect(fetcher).toHaveBeenCalledWith(
      "/api/backend/me",
      expect.objectContaining({ credentials: "include", cache: "no-store" }),
    );
    expect(within(dialog).getByText("Ana Costa")).toBeVisible();
    expect(within(dialog).getByText("ana@example.test")).toBeVisible();
    expect(within(dialog).getByText("Aluno")).toBeVisible();
    expect(within(dialog).getByText("Ativa")).toBeVisible();
    expect(within(dialog).getByText("Verificado")).toBeVisible();
    expect(within(dialog).getByText("Ativo")).toBeVisible();
    expect(within(dialog).getByText("(11) 99999-0000")).toBeVisible();
    expect(within(dialog).getByText("1994-05-20")).toBeVisible();
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    expect(within(dialog).queryByRole("spinbutton")).toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: "Voltar" }));
    expect(within(dialog).getByRole("button", { name: "Sair" })).toBeVisible();
  });

  it("Perfil com 401 mostra sessão expirada com link para o acesso", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(problemResponse(401, "SESSION_REQUIRED")),
    );
    render(<StudentAccountMenu identity={identity} />);
    const dialog = openMenu();

    fireEvent.click(within(dialog).getByRole("button", { name: "Perfil" }));

    expect(
      await within(dialog).findByText("Sua sessão expirou. Entre novamente."),
    ).toBeVisible();
    expect(
      within(dialog).getByRole("link", { name: "Entrar novamente" }),
    ).toHaveAttribute("href", "/acesso?perfil=aluno");
  });

  it("Perfil com falha genérica permite tentar novamente", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(problemResponse(500, "INTERNAL_ERROR"))
      .mockResolvedValueOnce(jsonResponse(makeMeResponse()));
    vi.stubGlobal("fetch", fetcher);
    render(<StudentAccountMenu identity={identity} />);
    const dialog = openMenu();

    fireEvent.click(within(dialog).getByRole("button", { name: "Perfil" }));
    expect(
      await within(dialog).findByText("Não foi possível carregar seu perfil."),
    ).toBeVisible();

    fireEvent.click(within(dialog).getByRole("button", { name: "Tentar novamente" }));

    expect(await within(dialog).findByText("Situação do vínculo")).toBeVisible();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("Sair chama o signOut existente e segue para /acesso", async () => {
    render(<StudentAccountMenu identity={identity} />);
    const dialog = openMenu();

    fireEvent.click(within(dialog).getByRole("button", { name: "Sair" }));

    await waitFor(() => expect(navigateToAccess).toHaveBeenCalledOnce());
    expect(signOut).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog", { name: "Menu da conta" })).toBeNull();
  });

  it("Sair com erro mostra alerta e não navega", async () => {
    signOut.mockResolvedValue({ error: { message: "falhou" } });
    render(<StudentAccountMenu identity={identity} />);
    const dialog = openMenu();

    fireEvent.click(within(dialog).getByRole("button", { name: "Sair" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Não foi possível sair. Tente novamente.",
    );
    expect(navigateToAccess).not.toHaveBeenCalled();
    expect(within(dialog).getByRole("button", { name: "Sair" })).toBeVisible();
  });
});
