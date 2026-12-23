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
  PASSWORD_RESET_RATE_LIMIT_MESSAGE,
  PASSWORD_RESET_REQUEST_ERROR_MESSAGE,
  PASSWORD_RESET_REQUEST_RECEIVED_MESSAGE,
} from "@/lib/auth/password-recovery-actions";
import { PasswordResetRequestClient } from "./password-reset-request-client";

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("PasswordResetRequestClient", () => {
  it("renders the access visual with the personal or aluno role", () => {
    const { container } = render(<PasswordResetRequestClient initialRole="personal" />);
    expect(container.querySelector(".auth-vor70")).toHaveAttribute(
      "data-role",
      "personal",
    );
    expect(container.querySelector(".auth-form-panel")).toHaveClass("dark");
    expect(screen.getByRole("heading", { name: "Recupere sua senha." })).toBeVisible();
    expect(screen.getByLabelText("Email")).toBeVisible();
    expect(screen.getByRole("link", { name: "Voltar ao login" })).toHaveAttribute(
      "href",
      "/acesso?perfil=personal",
    );
  });

  it("switches to the aluno theme and keeps login links same-origin", () => {
    const { container } = render(<PasswordResetRequestClient initialRole="personal" />);
    fireEvent.click(screen.getByRole("button", { name: "Aluno" }));
    expect(container.querySelector(".auth-vor70")).toHaveAttribute("data-role", "aluno");
    expect(container.querySelector(".auth-form-panel")).toHaveClass("light");
    expect(screen.getByRole("link", { name: "Voltar ao login" })).toHaveAttribute(
      "href",
      "/acesso?perfil=aluno",
    );
  });

  it("requires a valid email before calling the server", async () => {
    render(<PasswordResetRequestClient initialRole="personal" />);
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "sem-arroba" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar link de recuperação" }));
    expect(await screen.findByText("Informe um email válido.")).toBeVisible();
    expect(client.requestPasswordReset).not.toHaveBeenCalled();
  });

  it("shows the sending state and then the same received message for any account", async () => {
    let finish: (value: unknown) => void = () => {};
    client.requestPasswordReset.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { container } = render(<PasswordResetRequestClient initialRole="personal" />);
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "pessoa@exemplo.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar link de recuperação" }));

    const pendingButton = await screen.findByRole("button", { name: "Enviando..." });
    expect(pendingButton).toBeDisabled();
    expect(pendingButton).toHaveAttribute("aria-busy", "true");
    expect(screen.getByLabelText("Email")).toBeDisabled();
    expect(client.requestPasswordReset).toHaveBeenCalledWith({
      email: "pessoa@exemplo.com",
    });

    await act(async () => {
      finish({ data: { status: true, message: "If this email exists..." }, error: null });
    });

    const received = await screen.findByRole("status");
    expect(received).toHaveTextContent(PASSWORD_RESET_REQUEST_RECEIVED_MESSAGE);
    expect(received).toHaveTextContent("Se este e-mail estiver cadastrado");
    expect(screen.getByRole("heading", { name: "Confira seu e-mail." })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Recupere sua senha." })).toBeNull();
    const formPanel = container.querySelector<HTMLElement>(".auth-form-panel");
    expect(formPanel).not.toBeNull();
    expect(
      within(formPanel as HTMLElement).queryByText(/Informe o e-mail da sua conta/),
    ).toBeNull();
    expect(
      within(formPanel as HTMLElement).queryByText(/só pode ser usado uma vez/),
    ).toBeNull();
    expect(screen.getByText("Confira também a caixa de spam.")).toBeVisible();
    expect(screen.queryByLabelText("Email")).toBeNull();
    expect(screen.getByRole("link", { name: "Voltar ao login" })).toHaveAttribute(
      "href",
      "/acesso?perfil=personal",
    );
  });

  it("returns to the form through Usar outro e-mail keeping the same generic response", async () => {
    client.requestPasswordReset.mockResolvedValue({
      data: { status: true, message: "If this email exists..." },
      error: null,
    });
    render(<PasswordResetRequestClient initialRole="personal" />);
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "pessoa@exemplo.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar link de recuperação" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      PASSWORD_RESET_REQUEST_RECEIVED_MESSAGE,
    );

    fireEvent.click(screen.getByRole("button", { name: "Usar outro e-mail" }));
    expect(screen.getByRole("heading", { name: "Recupere sua senha." })).toBeVisible();
    expect(screen.getByLabelText("Email")).toHaveValue("pessoa@exemplo.com");
    expect(screen.queryByRole("status")).toBeNull();

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "outra@exemplo.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar link de recuperação" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      PASSWORD_RESET_REQUEST_RECEIVED_MESSAGE,
    );
    expect(client.requestPasswordReset).toHaveBeenLastCalledWith({
      email: "outra@exemplo.com",
    });
    expect(screen.getByRole("button", { name: "Usar outro e-mail" })).toBeVisible();
  });

  it("shows a retryable network error without leaking response details", async () => {
    const secret = "token=segredo-que-nao-pode-aparecer";
    client.requestPasswordReset.mockResolvedValue({
      data: null,
      error: { status: 500, message: secret },
    });
    render(<PasswordResetRequestClient initialRole="aluno" />);
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "aluno@exemplo.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar link de recuperação" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(PASSWORD_RESET_REQUEST_ERROR_MESSAGE);
    expect(alert).not.toHaveTextContent("segredo");
    expect(screen.getByLabelText("Email")).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Enviar link de recuperação" }),
    ).toBeEnabled();
  });

  it("recovers from a rejected request and reports rate limiting separately", async () => {
    client.requestPasswordReset
      .mockRejectedValueOnce(new Error("network down token=segredo"))
      .mockResolvedValueOnce({
        data: null,
        error: { status: 429, message: "Too many requests" },
      });
    render(<PasswordResetRequestClient initialRole="personal" />);
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "pessoa@exemplo.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar link de recuperação" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      PASSWORD_RESET_REQUEST_ERROR_MESSAGE,
    );
    expect(screen.queryByText(/segredo/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Enviar link de recuperação" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      PASSWORD_RESET_RATE_LIMIT_MESSAGE,
    );
    expect(client.requestPasswordReset).toHaveBeenCalledTimes(2);
  });
});
