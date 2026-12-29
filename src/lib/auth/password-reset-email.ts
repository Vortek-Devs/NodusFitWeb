import {
  AuthEmailError,
  type AuthEmailErrorCode,
  type AuthEmailTemplate,
  sendNodusAuthEmail,
} from "./auth-email";
import { isPasswordResetToken } from "./password-recovery";

export class PasswordResetEmailError extends AuthEmailError {
  constructor(code: AuthEmailErrorCode) {
    super(code, "PasswordResetEmailError");
  }
}

const PASSWORD_RESET_EMAIL_TEMPLATE: AuthEmailTemplate = {
  subject: "Crie sua nova senha no Sulco FitApp",
  preview: "O link vale por 1 hora e só funciona uma vez.",
  heading: "Vamos criar sua nova senha",
  introduction:
    "Recebemos um pedido para trocar a senha da sua conta. Toque no botão, escolha a nova e volte para o treino.",
  deadline: "O link vale por 1 hora e só funciona uma vez.",
  actionLabel: "Criar nova senha",
  ignoreText: "Pode ignorar este e-mail. Sua senha continua a mesma.",
  idempotencyKeyPrefix: "nodus-password-reset",
};

export async function sendNodusPasswordResetEmail({
  email,
  url,
}: {
  email: string;
  url: string;
}): Promise<void> {
  await sendNodusAuthEmail({
    email,
    url,
    template: PASSWORD_RESET_EMAIL_TEMPLATE,
    createError: (code) => new PasswordResetEmailError(code),
  });
}

/**
 * Monta o link do e-mail sempre a partir de BETTER_AUTH_URL. O token fica no
 * fragmento da URL para nao ser enviado ao servidor em logs de acesso.
 */
export function buildNodusPasswordResetLink({
  token,
  role,
}: {
  token: string;
  role?: unknown;
}): string {
  const authBaseUrl = process.env.BETTER_AUTH_URL;
  if (!authBaseUrl) {
    throw new PasswordResetEmailError("EMAIL_DELIVERY_NOT_CONFIGURED");
  }
  if (!isPasswordResetToken(token)) {
    throw new PasswordResetEmailError("EMAIL_DELIVERY_FAILED");
  }

  let baseUrl: URL;
  try {
    baseUrl = new URL(authBaseUrl);
  } catch {
    throw new PasswordResetEmailError("EMAIL_DELIVERY_FAILED");
  }
  if (
    !["http:", "https:"].includes(baseUrl.protocol) ||
    baseUrl.username ||
    baseUrl.password
  ) {
    throw new PasswordResetEmailError("EMAIL_DELIVERY_FAILED");
  }

  const link = new URL("/redefinir-senha", baseUrl);
  link.searchParams.set("perfil", role === "ALUNO" ? "aluno" : "personal");
  link.hash = new URLSearchParams({ token }).toString();
  return link.toString();
}
