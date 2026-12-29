import {
  AuthEmailError,
  type AuthEmailErrorCode,
  type AuthEmailTemplate,
  sendNodusAuthEmail,
} from "./auth-email";

export class VerificationEmailError extends AuthEmailError {
  constructor(code: AuthEmailErrorCode) {
    super(code, "VerificationEmailError");
  }
}

const VERIFICATION_EMAIL_TEMPLATE: AuthEmailTemplate = {
  subject: "Confirme seu e-mail no Sulco FitApp",
  preview: "Falta só um toque para liberar sua conta.",
  heading: "Falta só confirmar seu e-mail",
  introduction:
    "Que bom ter você no Sulco. Toque no botão para confirmar que este e-mail é seu e liberar a conta.",
  deadline: "O link vale por 1 hora.",
  actionLabel: "Confirmar meu e-mail",
  ignoreText: "Pode ignorar este e-mail. Nada será confirmado.",
  idempotencyKeyPrefix: "nodus-email-verification",
};

export async function sendNodusVerificationEmail({
  email,
  url,
}: {
  email: string;
  url: string;
}): Promise<void> {
  await sendNodusAuthEmail({
    email,
    url,
    template: VERIFICATION_EMAIL_TEMPLATE,
    createError: (code) => new VerificationEmailError(code),
  });
}
