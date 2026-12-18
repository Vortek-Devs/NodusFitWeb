const INVITE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const INTERNAL_ORIGIN = "https://nodus.internal";

export type OAuthFlow = "login" | "signup";

export function buildStudentLoginCallback(token?: string) {
  if (!token || !INVITE_TOKEN_PATTERN.test(token)) {
    return "/acesso?perfil=aluno&emailVerificado=1";
  }

  return buildVerificationCallback("aluno", token);
}

export function buildStudentGoogleLoginCallback(token?: string) {
  const params = new URLSearchParams({ perfil: "aluno" });
  if (token && INVITE_TOKEN_PATTERN.test(token)) params.set("token", token);
  return `/acesso?${params.toString()}`;
}

export function buildVerificationCallback(role: "personal" | "aluno", token?: string) {
  const params = new URLSearchParams({ perfil: role });
  if (role === "aluno") {
    if (!token || !INVITE_TOKEN_PATTERN.test(token))
      throw new Error("INVITE_TOKEN_INVALID");
    params.set("token", token);
  }
  params.set("emailVerificado", "1");
  return `/acesso?${params.toString()}`;
}

/**
 * Build a same-origin error callback derived only from a trusted internal access path.
 * Better Auth appends the machine-readable `error` query parameter on OAuth failures.
 */
export function buildOAuthErrorCallback(callbackURL: string, flow: OAuthFlow): string {
  if (!callbackURL.startsWith("/acesso")) throw new Error("OAUTH_CALLBACK_INVALID");

  let url: URL;
  try {
    url = new URL(callbackURL, INTERNAL_ORIGIN);
  } catch {
    throw new Error("OAUTH_CALLBACK_INVALID");
  }
  if (
    url.origin !== INTERNAL_ORIGIN ||
    url.pathname !== "/acesso" ||
    url.username ||
    url.password
  ) {
    throw new Error("OAUTH_CALLBACK_INVALID");
  }

  url.searchParams.set("oauthFluxo", flow);
  return `${url.pathname}${url.search}`;
}
