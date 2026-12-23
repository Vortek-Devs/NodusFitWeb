import {
  buildNodusPasswordResetLink,
  PasswordResetEmailError,
  sendNodusPasswordResetEmail,
} from "./password-reset-email";

export const PASSWORD_RESET_EMAIL_NOT_CONFIGURED_LOG =
  "password-reset-email-not-configured";
export const PASSWORD_RESET_EMAIL_FAILED_LOG = "password-reset-email-failed";

export type PasswordResetRecipient = {
  email: string;
  isActive?: unknown;
  isBanned?: unknown;
  role?: unknown;
};

export type PasswordResetDeliveryResult = "sent" | "skipped-banned" | "failed";

/**
 * Entrega o e-mail de redefinicao depois da resposta HTTP (dentro de after()).
 * - Conta banida: nao envia.
 * - Conta inativa: envia (trocar a senha nao libera o acesso na web).
 * - Falha: registra somente um codigo fixo, sem e-mail, token, link ou provedor,
 *   diferenciando envio nao configurado de falha de entrega.
 */
export async function deliverPasswordResetEmail({
  logFailure = logPasswordResetFailure,
  token,
  user,
}: {
  logFailure?: (message: string) => void;
  token: string;
  user: PasswordResetRecipient;
}): Promise<PasswordResetDeliveryResult> {
  if (user.isBanned === true) return "skipped-banned";

  try {
    const url = buildNodusPasswordResetLink({ token, role: user.role });
    await sendNodusPasswordResetEmail({ email: user.email, url });
    return "sent";
  } catch (error) {
    logFailure(
      error instanceof PasswordResetEmailError &&
        error.code === "EMAIL_DELIVERY_NOT_CONFIGURED"
        ? PASSWORD_RESET_EMAIL_NOT_CONFIGURED_LOG
        : PASSWORD_RESET_EMAIL_FAILED_LOG,
    );
    return "failed";
  }
}

function logPasswordResetFailure(message: string) {
  // biome-ignore lint/suspicious/noConsole: log fixo e sem dados sensiveis
  console.error(message);
}
