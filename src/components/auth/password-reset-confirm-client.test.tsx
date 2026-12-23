// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: client }));

import {
  PASSWORD_RESET_CONFIRM_ERROR_MESSAGE,
  PASSWORD_RESET_WEAK_PASSWORD_MESSAGE,
} from "@/lib/auth/password-recovery-actions";
import { PasswordResetConfirmClient } from "./password-reset-confirm-client";

const token = "Abcdefghijklmnopqrstuvwx";

function setUrl(url: string) {
  window.history.replaceState({}, "", url);
}

beforeEach(() => {
  vi.clearAllMocks();
  setUrl(`/redefinir-senha?perfil=personal#token=${token}`);
});

afterEach(() => {
  cleanup();
  setUrl("/");
});

describe("PasswordResetConfirmClient", () => {
  it("shows the expired link state with its own title and centered login link", async () => {
    setUrl("/redefinir-senha?perfil=aluno");
    const { container } = render(<PasswordResetConfirmClient initialRole="aluno" />);
    expect(
      await screen.findByRole("heading", { name: "Este link não vale mais." }),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: /Crie uma nova senha/ })).toBeNull();
    expect(screen.queryByText(/A nova senha precisa/)).toBeNull();
    const formPanel = container.querySelector<HTMLElement>(".auth-form-panel");
    expect(formPanel).not.toBeNull();
    expect(
      within(formPanel as HTMLElement).queryByText(/Link vencido ou inválido/),
    ).toBeNull();
    expect(
      within(formPanel as HTMLElement).queryByText(/O link vale por 1 hora/),
    ).toBeNull();
    expect(screen.queryByLabelText("Nova senha")).toBeNull();
    expect(screen.getByRole("link", { name: "Pedir novo link" })).toHaveAttribute(
      "href",
      "/recuperar-senha?perfil=aluno",
    );
    expect(screen.getByRole("link", { name: "Voltar ao login" })).toHaveAttribute(
      "href",
      "/acesso?perfil=aluno",
    );
    expect(client.resetPassword).not.toHaveBeenCalled();
    expect(container.querySelector(".auth-form-panel")).toHaveClass("light");
  });

  it("reads the token from the fragment, hides the empty meter and keeps the token out of the DOM", async () => {
    const { container } = render(<PasswordResetConfirmClient initialRole="personal" />);
    await screen.findByLabelText("Nova senha");
    expect(screen.getByRole("heading", { name: "Crie uma nova senha." })).toBeVisible();
    expect(
      screen.getByText(/A nova senha precisa de ao menos 8 caracteres/),
    ).toBeVisible();
    expect(screen.getByLabelText("Nova senha")).toHaveAttribute(
      "placeholder",
      "Mínimo 8 caracteres",
    );
    expect(screen.getByLabelText("Confirmar nova senha")).toHaveAttribute(
      "placeholder",
      "Mínimo 8 caracteres",
    );
    expect(container.querySelector(".password-strength")).toBeNull();
    expect(screen.queryByText("Fraca")).toBeNull();
    expect(container.innerHTML).not.toContain(token);
    expect(window.location.search).not.toContain(token);
    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/redefinir-senha");
    expect(window.location.search).toBe("?perfil=personal");
    expect(screen.getByRole("link", { name: "Voltar ao login" })).toHaveAttribute(
      "href",
      "/acesso?perfil=personal",
    );
  });

  it("removes the token fragment on mount so a reload only shows the expired-link orientation", async () => {
    setUrl(`/redefinir-senha?perfil=aluno#token=${token}`);
    const view = render(<PasswordResetConfirmClient initialRole="aluno" />);
    await screen.findByLabelText("Nova senha");
    expect(window.location.hash).toBe("");
    expect(window.location.search).toBe("?perfil=aluno");
    view.unmount();

    render(<PasswordResetConfirmClient initialRole="aluno" />);
    expect(
      await screen.findByRole("heading", { name: "Este link não vale mais." }),
    ).toBeVisible();
    expect(screen.queryByLabelText("Nova senha")).toBeNull();
    expect(screen.getByRole("link", { name: "Pedir novo link" })).toHaveAttribute(
      "href",
      "/recuperar-senha?perfil=aluno",
    );
    expect(window.location.hash).toBe("");
    expect(window.location.search).toBe("?perfil=aluno");
  });

  it("rejects weak and mismatched passwords without calling the server", async () => {
    const { container } = render(<PasswordResetConfirmClient initialRole="personal" />);
    const password = await screen.findByLabelText("Nova senha");
    const confirmation = screen.getByLabelText("Confirmar nova senha");

    fireEvent.change(password, { target: { value: "1234567" } });
    fireEvent.change(confirmation, { target: { value: "1234567" } });
    expect(container.querySelector(".password-strength")).not.toBeNull();
    expect(screen.getByText("Fraca")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Criar nova senha" }));
    expect(await screen.findByText(PASSWORD_RESET_WEAK_PASSWORD_MESSAGE)).toBeVisible();
    expect(client.resetPassword).not.toHaveBeenCalled();

    fireEvent.change(password, { target: { value: "SenhaForte123" } });
    fireEvent.change(confirmation, { target: { value: "SenhaForte124" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar nova senha" }));
    expect(await screen.findByText("As senhas não conferem.")).toBeVisible();
    expect(client.resetPassword).not.toHaveBeenCalled();
  });

  it("shows the creating state and then the password changed state", async () => {
    let finish: (value: unknown) => void = () => {};
    client.resetPassword.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(<PasswordResetConfirmClient initialRole="personal" />);
    fireEvent.change(await screen.findByLabelText("Nova senha"), {
      target: { value: "SenhaForte123" },
    });
    fireEvent.change(screen.getByLabelText("Confirmar nova senha"), {
      target: { value: "SenhaForte123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar nova senha" }));

    const pendingButton = await screen.findByRole("button", { name: "Criando senha..." });
    expect(pendingButton).toBeDisabled();
    expect(pendingButton).toHaveAttribute("aria-busy", "true");
    expect(client.resetPassword).toHaveBeenCalledWith({
      token,
      newPassword: "SenhaForte123",
    });

    await act(async () => {
      finish({ data: { status: true }, error: null });
    });

    expect(await screen.findByRole("heading", { name: "Senha trocada." })).toBeVisible();
    const success = screen.getByRole("status");
    expect(success).toHaveTextContent(
      "Todas as sessões abertas foram encerradas. Entre novamente com a nova senha.",
    );
    expect(success).not.toHaveTextContent("Senha trocada.");
    expect(screen.queryByText(/A nova senha precisa/)).toBeNull();
    expect(screen.queryByLabelText("Nova senha")).toBeNull();
    expect(screen.getByRole("link", { name: "Entrar com a nova senha" })).toHaveAttribute(
      "href",
      "/acesso?perfil=personal",
    );
  });

  it("shows the password changed state in the light theme for aluno", async () => {
    client.resetPassword.mockResolvedValue({ data: { status: true }, error: null });
    const { container } = render(<PasswordResetConfirmClient initialRole="aluno" />);
    fireEvent.change(await screen.findByLabelText("Nova senha"), {
      target: { value: "SenhaForte123" },
    });
    fireEvent.change(screen.getByLabelText("Confirmar nova senha"), {
      target: { value: "SenhaForte123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar nova senha" }));

    expect(await screen.findByRole("heading", { name: "Senha trocada." })).toBeVisible();
    expect(container.querySelector(".auth-form-panel")).toHaveClass("light");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Entre novamente com a nova senha.",
    );
    expect(screen.getByRole("link", { name: "Entrar com a nova senha" })).toHaveAttribute(
      "href",
      "/acesso?perfil=aluno",
    );
  });

  it("shows the expired link state when the server rejects a consumed or expired token", async () => {
    client.resetPassword.mockResolvedValue({
      data: null,
      error: { code: "INVALID_TOKEN", message: `Invalid token ${token}` },
    });
    const { container } = render(<PasswordResetConfirmClient initialRole="personal" />);
    fireEvent.change(await screen.findByLabelText("Nova senha"), {
      target: { value: "SenhaForte123" },
    });
    fireEvent.change(screen.getByLabelText("Confirmar nova senha"), {
      target: { value: "SenhaForte123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar nova senha" }));

    expect(
      await screen.findByRole("heading", { name: "Este link não vale mais." }),
    ).toBeVisible();
    const formPanel = container.querySelector<HTMLElement>(".auth-form-panel");
    expect(formPanel).not.toBeNull();
    expect(
      within(formPanel as HTMLElement).queryByText(/A nova senha precisa/),
    ).toBeNull();
    expect(
      within(formPanel as HTMLElement).queryByText(/Link vencido ou inválido/),
    ).toBeNull();
    expect(
      within(formPanel as HTMLElement).queryByText(/O link vale por 1 hora/),
    ).toBeNull();
    expect(screen.queryByLabelText("Nova senha")).toBeNull();
    expect(screen.getByRole("link", { name: "Pedir novo link" })).toHaveAttribute(
      "href",
      "/recuperar-senha?perfil=personal",
    );
    expect(container.innerHTML).not.toContain(token);
  });

  it("maps a server password rule error to the password field", async () => {
    client.resetPassword.mockResolvedValue({
      data: null,
      error: { code: "PASSWORD_TOO_LONG", message: "Password too long" },
    });
    render(<PasswordResetConfirmClient initialRole="personal" />);
    fireEvent.change(await screen.findByLabelText("Nova senha"), {
      target: { value: "SenhaForte123" },
    });
    fireEvent.change(screen.getByLabelText("Confirmar nova senha"), {
      target: { value: "SenhaForte123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar nova senha" }));

    expect(
      await screen.findByText("A senha deve ter no máximo 128 caracteres."),
    ).toBeVisible();
    expect(screen.getByLabelText(/^Nova senha/)).toBeEnabled();
  });

  it("shows a retryable network error in the light theme without leaking the token or exception", async () => {
    client.resetPassword.mockRejectedValue(new Error(`network token=${token}`));
    const { container } = render(<PasswordResetConfirmClient initialRole="aluno" />);
    fireEvent.change(await screen.findByLabelText("Nova senha"), {
      target: { value: "SenhaForte123" },
    });
    fireEvent.change(screen.getByLabelText("Confirmar nova senha"), {
      target: { value: "SenhaForte123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Criar nova senha" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(PASSWORD_RESET_CONFIRM_ERROR_MESSAGE);
    expect(alert).not.toHaveTextContent(token);
    expect(container.querySelector(".auth-form-panel")).toHaveClass("light");
    expect(screen.getByRole("heading", { name: "Crie uma nova senha." })).toBeVisible();
    expect(screen.getByRole("button", { name: "Criar nova senha" })).toBeEnabled();
    expect(screen.getByLabelText("Nova senha")).toBeEnabled();
  });
});
