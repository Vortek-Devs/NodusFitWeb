"use client";

import { authClient } from "@/lib/auth-client";

export const PASSWORD_RESET_REQUEST_RECEIVED_MESSAGE =
  "Pedido recebido. Se este e-mail estiver cadastrado, você receberá um link para criar uma nova senha. O link vale por 1 hora.";
export const PASSWORD_RESET_REQUEST_ERROR_MESSAGE =
  "Não foi possível pedir o link agora. Tente novamente.";
export const PASSWORD_RESET_RATE_LIMIT_MESSAGE =
  "Muitas tentativas seguidas. Aguarde um minuto e tente novamente.";
export const PASSWORD_RESET_INVALID_LINK_MESSAGE =
  "Link vencido ou inválido. Peça um novo link para criar sua senha.";
export const PASSWORD_RESET_WEAK_PASSWORD_MESSAGE =
  "Use ao menos 8 caracteres, com números, símbolos ou letras maiúsculas e minúsculas.";
export const PASSWORD_RESET_TOO_LONG_MESSAGE =
  "A senha deve ter no máximo 128 caracteres.";
export const PASSWORD_RESET_SUCCESS_MESSAGE =
  "Senha trocada. Todas as sessões abertas foram encerradas; entre novamente com a nova senha.";
export const PASSWORD_RESET_CONFIRM_ERROR_MESSAGE =
  "Não foi possível criar a nova senha agora. Tente novamente.";

export type PasswordResetRequestResult =
  | { status: "received"; message: string }
  | { status: "rate-limited"; message: string }
  | { status: "error"; message: string };

export type PasswordResetConfirmResult =
  | { status: "reset"; message: string }
  | { status: "invalid-link"; message: string }
  | { status: "weak-password"; message: string }
  | { status: "error"; message: string };

export async function requestNodusPasswordReset(
  email: string,
): Promise<PasswordResetRequestResult> {
  try {
    // Sem redirectTo: o link e sempre montado no servidor a partir de BETTER_AUTH_URL.
    const result = await authClient.requestPasswordReset({ email });
    if (result.error) {
      const status = (result.error as { status?: number }).status;
      if (status === 429) {
        return { status: "rate-limited", message: PASSWORD_RESET_RATE_LIMIT_MESSAGE };
      }
      return { status: "error", message: PASSWORD_RESET_REQUEST_ERROR_MESSAGE };
    }
    return { status: "received", message: PASSWORD_RESET_REQUEST_RECEIVED_MESSAGE };
  } catch {
    return { status: "error", message: PASSWORD_RESET_REQUEST_ERROR_MESSAGE };
  }
}

export async function confirmNodusPasswordReset({
  token,
  newPassword,
}: {
  token: string;
  newPassword: string;
}): Promise<PasswordResetConfirmResult> {
  try {
    const result = await authClient.resetPassword({ token, newPassword });
    if (result.error) {
      const code = (result.error as { code?: string }).code;
      if (code === "INVALID_TOKEN") {
        return { status: "invalid-link", message: PASSWORD_RESET_INVALID_LINK_MESSAGE };
      }
      if (code === "PASSWORD_TOO_SHORT") {
        return { status: "weak-password", message: PASSWORD_RESET_WEAK_PASSWORD_MESSAGE };
      }
      if (code === "PASSWORD_TOO_LONG") {
        return { status: "weak-password", message: PASSWORD_RESET_TOO_LONG_MESSAGE };
      }
      return { status: "error", message: PASSWORD_RESET_CONFIRM_ERROR_MESSAGE };
    }
    if (!result.data?.status) {
      return { status: "error", message: PASSWORD_RESET_CONFIRM_ERROR_MESSAGE };
    }
    return { status: "reset", message: PASSWORD_RESET_SUCCESS_MESSAGE };
  } catch {
    return { status: "error", message: PASSWORD_RESET_CONFIRM_ERROR_MESSAGE };
  }
}
