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
  subject: "Confirme seu e-mail no Nodus Fit",
  heading: "Confirme seu e-mail",
  introduction: "Use o botão para concluir seu acesso ao Nodus Fit.",
  actionLabel: "Confirmar e-mail",
  textLead: "Confirme seu e-mail no Nodus Fit",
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
