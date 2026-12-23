// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
}));
vi.mock("@/lib/auth-client", () => ({ authClient: client }));

import {
  PASSWORD_RESET_CONFIRM_ERROR_MESSAGE,
  PASSWORD_RESET_INVALID_LINK_MESSAGE,
  PASSWORD_RESET_SUCCESS_MESSAGE,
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
  it("shows the expired or invalid link state when the fragment has no token", async () => {
    setUrl("/redefinir-senha?perfil=aluno");
    const { container } = render(<PasswordResetConfirmClient initialRole="aluno" />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(PASSWORD_RESET_INVALID_LINK_MESSAGE);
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

  it("reads the token from the fragment, never renders it and keeps it out of the query", async () => {
    const { container } = render(<PasswordResetConfirmClient initialRole="personal" />);
    await screen.findByLabelText("Nova senha");
    expect(container.innerHTML).not.toContain(token);
    expect(window.location.search).not.toContain(token);
    expect(screen.getByRole("link", { name: "Voltar ao login" })).toHaveAttribute(
      "href",
      "/acesso?perfil=personal",
    );
  });

  it("rejects weak and mismatched passwords without calling the server", async () => {
    render(<PasswordResetConfirmClient initialRole="personal" />);
    const password = await screen.findByLabelText("Nova senha");
    const confirmation = screen.getByLabelText("Confirmar nova senha");

    fireEvent.change(password, { target: { value: "1234567" } });
    fireEvent.change(confirmation, { target: { value: "1234567" } });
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

    const success = await screen.findByRole("status");
    expect(success).toHaveTextContent(PASSWORD_RESET_SUCCESS_MESSAGE);
    expect(success).toHaveTextContent("sessões abertas foram encerradas");
    expect(screen.queryByLabelText("Nova senha")).toBeNull();
    expect(screen.getByRole("link", { name: "Entrar com a nova senha" })).toHaveAttribute(
      "href",
      "/acesso?perfil=personal",
    );
  });

  it("shows the invalid link state when the server rejects a consumed or expired token", async () => {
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

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(PASSWORD_RESET_INVALID_LINK_MESSAGE);
    expect(alert).not.toHaveTextContent(token);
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

  it("shows a retryable network error without leaking the token or exception", async () => {
    client.resetPassword.mockRejectedValue(new Error(`network token=${token}`));
    render(<PasswordResetConfirmClient initialRole="aluno" />);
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
    expect(screen.getByRole("button", { name: "Criar nova senha" })).toBeEnabled();
    expect(screen.getByLabelText("Nova senha")).toBeEnabled();
  });
});
