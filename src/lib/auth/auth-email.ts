import { createHash } from "node:crypto";

export type AuthEmailErrorCode =
  | "EMAIL_DELIVERY_NOT_CONFIGURED"
  | "EMAIL_DELIVERY_FAILED";

export class AuthEmailError extends Error {
  constructor(
    readonly code: AuthEmailErrorCode,
    name = "AuthEmailError",
  ) {
    super(code);
    this.name = name;
  }
}

export type AuthEmailTemplate = {
  subject: string;
  heading: string;
  introduction: string;
  actionLabel: string;
  textLead: string;
  idempotencyKeyPrefix: string;
};

const RESEND_TIMEOUT_MS = 10_000;

type CreateAuthEmailError = (code: AuthEmailErrorCode) => AuthEmailError;

function defaultAuthEmailError(code: AuthEmailErrorCode): AuthEmailError {
  return new AuthEmailError(code);
}

export async function sendNodusAuthEmail({
  email,
  url,
  template,
  createError = defaultAuthEmailError,
}: {
  email: string;
  url: string;
  template: AuthEmailTemplate;
  createError?: CreateAuthEmailError;
}): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.AUTH_EMAIL_FROM;
  const authBaseUrl = process.env.BETTER_AUTH_URL;
  if (!apiKey || !from || !authBaseUrl) {
    throw createError("EMAIL_DELIVERY_NOT_CONFIGURED");
  }

  try {
    const actionUrl = new URL(url);
    const baseUrl = new URL(authBaseUrl);
    if (
      ![actionUrl, baseUrl].every(
        (value) =>
          ["http:", "https:"].includes(value.protocol) &&
          !value.username &&
          !value.password,
      ) ||
      actionUrl.origin !== baseUrl.origin
    ) {
      throw createError("EMAIL_DELIVERY_FAILED");
    }

    const digest = createHash("sha256").update(url, "utf8").digest("hex");
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
        "idempotency-key": `${template.idempotencyKeyPrefix}-${digest}`,
      },
      body: JSON.stringify({
        from,
        to: [email],
        subject: template.subject,
        text: `${template.textLead}: ${url}`,
        html: renderAuthEmail(url, template),
      }),
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    });
    if (!response.ok) throw createError("EMAIL_DELIVERY_FAILED");
  } catch {
    throw createError("EMAIL_DELIVERY_FAILED");
  }
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function renderAuthEmail(url: string, template: AuthEmailTemplate) {
  const safeUrl = escapeHtml(url);
  return `<!doctype html>
<html lang="pt-BR">
  <body style="margin:0;background:#000000;color:#FFFFFF;font-family:Arial,sans-serif">
    <main style="max-width:560px;margin:0 auto;padding:32px 20px">
      <section style="background:#101013;border:1px solid #2F2F33;border-radius:12px;padding:24px">
        <h1 style="margin:0 0 12px;font-size:24px;color:#FFFFFF">${escapeHtml(template.heading)}</h1>
        <p style="line-height:1.5;color:#D6D4D6">${escapeHtml(template.introduction)}</p>
        <p style="margin:24px 0">
          <a href="${safeUrl}" style="display:inline-block;border-radius:8px;background:#FF7416;color:#120C09;padding:12px 18px;line-height:20px;font-weight:700;text-decoration:none">${escapeHtml(template.actionLabel)}</a>
        </p>
        <p style="font-size:13px;line-height:1.5;word-break:break-all;color:#D6D4D6">${safeUrl}</p>
      </section>
    </main>
  </body>
</html>`;
}
