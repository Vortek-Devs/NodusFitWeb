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
  preview: string;
  heading: string;
  introduction: string;
  deadline: string;
  actionLabel: string;
  ignoreText: string;
  idempotencyKeyPrefix: string;
};

const RESEND_TIMEOUT_MS = 10_000;
const EMAIL_TOP_IMAGE_PATH = "/brand/sulco-email-topo.png";
const EMAIL_FOOTER = "Sulco FitApp. Mensagem automática sobre a sua conta.";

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

    const imageUrl = new URL(EMAIL_TOP_IMAGE_PATH, baseUrl).toString();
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
        text: renderAuthEmailText(url, template),
        html: renderAuthEmailHtml(url, imageUrl, template),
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

function renderAuthEmailText(url: string, template: AuthEmailTemplate) {
  return [
    template.heading,
    "",
    template.introduction,
    "",
    `${template.actionLabel}: ${url}`,
    "",
    template.deadline,
    "",
    `Não foi você? ${template.ignoreText}`,
    "",
    EMAIL_FOOTER,
  ].join("\n");
}

function renderAuthEmailHtml(url: string, imageUrl: string, template: AuthEmailTemplate) {
  const safeUrl = escapeHtml(url);
  const safeImageUrl = escapeHtml(imageUrl);
  const subject = escapeHtml(template.subject);
  const preview = escapeHtml(template.preview);
  const heading = escapeHtml(template.heading);
  const introduction = escapeHtml(template.introduction);
  const deadline = escapeHtml(template.deadline);
  const actionLabel = escapeHtml(template.actionLabel);
  const ignoreText = escapeHtml(template.ignoreText);
  return `<!doctype html>
<html lang="pt-BR" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>${subject}</title></head>
<body style="margin:0;padding:0;background:#000000"><div lang="pt-BR" dir="ltr" style="background:#000000;font-family:Arial,Helvetica,sans-serif">
<div style="display:none;max-height:0;overflow:hidden">${preview}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#000000"><tr><td align="center" style="padding:24px 14px 36px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;border-collapse:separate">
<tr><td colspan="3" style="border:1px solid #2f2f33;border-bottom:0;border-radius:18px 18px 0 0;background:#000000;font-size:0;line-height:0"><img src="${safeImageUrl}" width="558" alt="Sulco FitApp" style="display:block;width:100%;height:auto;border:0;border-radius:17px 17px 0 0;color:#ffffff;font-size:24px;line-height:60px;font-weight:bold"></td></tr>
<tr><td colspan="3" bgcolor="#101013" style="background:#101013;border-left:1px solid #2f2f33;border-right:1px solid #2f2f33;border-top:3px solid #ff7416;padding:30px 26px 28px">
<h1 style="margin:0 0 14px;color:#ffffff;font-size:30px;line-height:36px;font-weight:800;letter-spacing:-.4px">${heading}</h1>
<p style="margin:0 0 14px;color:#d6d4d6;font-size:16px;line-height:25px">${introduction}</p>
<p style="margin:0;color:#ffa45f;font-size:15px;line-height:22px;font-weight:bold">${deadline}</p></td></tr>
<tr><td width="26" height="27" bgcolor="#101013" style="width:26px;height:27px;background:#101013;border-left:1px solid #2f2f33;border-bottom:1px solid #2f2f33;border-radius:0 0 0 18px;font-size:0;line-height:0">&nbsp;</td>
<td rowspan="2" align="center" style="background:linear-gradient(#101013 50%,#000000 50%)"><a href="${safeUrl}" style="display:block;background:#ff7416;border-radius:14px;color:#120c09;font-size:17px;line-height:54px;font-weight:800;text-decoration:none">${actionLabel}</a></td>
<td width="26" height="27" bgcolor="#101013" style="width:26px;height:27px;background:#101013;border-right:1px solid #2f2f33;border-bottom:1px solid #2f2f33;border-radius:0 0 18px 0;font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td height="27" style="height:27px;font-size:0;line-height:0">&nbsp;</td><td height="27" style="height:27px;font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td colspan="3" style="padding:28px 26px 0">
<p style="margin:0 0 20px;color:#d6d4d6;font-size:14px;line-height:22px"><strong style="color:#ffffff">Não foi você?</strong> ${ignoreText}</p>
<p style="margin:0 0 6px;color:#a1a1a6;font-size:13px;line-height:20px">O botão não abriu? Copie este endereço no navegador:</p>
<p style="margin:0 0 24px;font-size:13px;line-height:20px;word-break:break-all"><a href="${safeUrl}" style="color:#ffa45f">${safeUrl}</a></p>
<p style="margin:0;padding-top:18px;border-top:1px solid #1f1f22;color:#a1a1a6;font-size:12px;line-height:18px">${EMAIL_FOOTER}</p>
</td></tr></table></td></tr></table></div></body></html>`;
}
