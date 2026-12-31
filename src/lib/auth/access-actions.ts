"use client";

import {
  type InviteValidation,
  isInviteServiceUnavailableStatus,
} from "@/lib/auth/invite-validation";
import { authClient } from "@/lib/auth-client";
import { isMeResponse, type MeResponse } from "@/lib/contracts/nodus-api";
import {
  type AuthActionResult,
  type AuthErrorResult,
  type AuthResult,
  type InviteCompletionResult,
  type InvitePreparationResult,
  mapBetterAuthFailure,
  verificationRequired,
} from "./auth-result";
import { buildOAuthSignupState, INVITE_HEADER_NAME } from "./invite-context";
import {
  buildOAuthErrorCallback,
  buildStudentGoogleLoginCallback,
  buildStudentLoginCallback,
  buildVerificationCallback,
} from "./verification-callback";

export type { InviteValidation } from "@/lib/auth/invite-validation";
export type { AuthActionResult, AuthResult } from "./auth-result";
export type AuthRole = "personal" | "aluno";
export type AuthUser = {
  id: string;
  email: string;
  name: string;
  image?: string;
  role: AuthRole;
  personalId: string | null;
  emailVerified: boolean;
};
export type PersonalEmailRegisterPayload = {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
};

const INVITE_UNAVAILABLE_MESSAGE =
  "Serviço de convite indisponível. Tente novamente em instantes.";
const unavailable: AuthErrorResult = {
  status: "error",
  message: "Não foi possível confirmar seu acesso. Tente novamente.",
};

function inviteInvalid(): AuthErrorResult {
  return {
    status: "error",
    code: "INVITE_INVALID",
    message: "Convite inválido ou expirado.",
  };
}

function inviteUnavailable(code = "INVITE_SERVICE_UNAVAILABLE"): AuthErrorResult {
  return {
    status: "error",
    code,
    message: INVITE_UNAVAILABLE_MESSAGE,
  };
}

export async function personalEmailLogin(
  email: string,
  password: string,
): Promise<AuthResult> {
  return emailLogin(email, password, buildVerificationCallback("personal"));
}
export async function personalEmailRegister(
  payload: PersonalEmailRegisterPayload,
): Promise<AuthResult> {
  const callbackURL = buildVerificationCallback("personal");
  try {
    const result = await authClient.signUp.email({
      email: payload.email,
      name: [payload.firstName.trim(), payload.lastName.trim()].join(" ").trim(),
      password: payload.password,
      callbackURL,
    });
    if (result.error)
      return mapBetterAuthFailure(result.error, payload.email, callbackURL);
    return verificationRequired(
      payload.email,
      callbackURL,
      "Conta criada. Confirme seu e-mail para continuar.",
    );
  } catch {
    return unavailable;
  }
}
export async function studentLogin(
  email: string,
  password: string,
  token?: string,
): Promise<AuthResult> {
  const result = await emailLogin(email, password, buildStudentLoginCallback(token));
  if (result.status !== "authenticated" || !token) return result;
  if (result.user.role !== "aluno")
    return {
      status: "error",
      code: "INVITE_ROLE_MISMATCH",
      message: "Este convite só pode ser aceito por uma conta de aluno.",
    };

  const acceptance = await completeVerifiedStudentInvite(token);
  return acceptance.status === "accepted"
    ? { ...result, redirectTo: acceptance.redirectTo }
    : acceptance.status === "error"
      ? acceptance
      : unavailable;
}
async function emailLogin(
  email: string,
  password: string,
  callbackURL: string,
): Promise<AuthResult> {
  try {
    const result = await authClient.signIn.email({ email, password, callbackURL });
    if (result.error) {
      const failure = mapBetterAuthFailure(result.error, email, callbackURL);
      if (failure.status === "verification-required") {
        // Preserva o envio automático anterior ao login sem verificação, agora
        // com o callback deste cliente (o servidor não envia mais no sign-in;
        // sendOnSignIn:false), uma vez por tentativa e sem e-mail duplicado.
        await requestVerificationEmail(email, callbackURL);
      }
      return failure;
    }
    if (!result.data?.user) return unavailable;
    return resolveAuthenticatedAccess(result.data.user.id, "email");
  } catch {
    return unavailable;
  }
}
export async function studentRegister(
  invite: InviteValidation,
  email: string,
  name: string,
  password: string,
  token?: string,
): Promise<AuthResult> {
  if (!token) return inviteInvalid();
  if (invite.status === "unavailable") return inviteUnavailable();
  if (invite.status !== "valid") return inviteInvalid();
  try {
    const callbackURL = buildVerificationCallback("aluno", token);
    const prepared = await prepareInvite(token);
    if (prepared.status === "error") return prepared;
    const result = await authClient.signUp.email(
      { email, name, password, callbackURL },
      { headers: { [INVITE_HEADER_NAME]: token } },
    );
    if (result.error) return mapBetterAuthFailure(result.error, email, callbackURL);
    return verificationRequired(
      email,
      callbackURL,
      "Conta criada. Confirme seu e-mail para aceitar o convite.",
    );
  } catch {
    return unavailable;
  }
}
export async function requestVerificationEmail(
  email: string,
  callbackURL: string,
): Promise<AuthResult> {
  try {
    const result = await authClient.sendVerificationEmail({ email, callbackURL });
    if (result.error)
      return {
        status: "error",
        message: "Não foi possível solicitar um novo e-mail. Tente novamente.",
      };
    return verificationRequired(
      email,
      callbackURL,
      "Solicitação recebida. Verifique sua caixa de entrada.",
    );
  } catch {
    return {
      status: "error",
      message: "Não foi possível solicitar um novo e-mail. Tente novamente.",
    };
  }
}
export async function personalGoogleLogin(): Promise<AuthActionResult> {
  return startGoogle("/acesso?perfil=personal");
}
export async function personalGoogleStart(): Promise<AuthActionResult> {
  return startGoogle("/acesso?perfil=personal", { role: "personal" });
}
export async function studentGoogleLogin(token?: string): Promise<AuthActionResult> {
  return startGoogle(buildStudentGoogleLoginCallback(token));
}
export async function studentGoogleRegister(
  invite: InviteValidation,
  token?: string,
): Promise<AuthActionResult> {
  if (!token) return inviteInvalid();
  if (invite.status === "unavailable") return inviteUnavailable();
  if (invite.status !== "valid") return inviteInvalid();
  const prepared = await prepareInvite(token);
  if (prepared.status === "error") return prepared;
  return startGoogle(`/acesso?perfil=aluno&token=${encodeURIComponent(token)}`, {
    role: "student",
    token,
  });
}
async function startGoogle(
  callbackURL: string,
  signup?: { role: "personal" } | { role: "student"; token: string },
): Promise<AuthActionResult> {
  try {
    const additionalData = signup
      ? buildOAuthSignupState(signup.role, "token" in signup ? signup.token : undefined)
      : undefined;
    const errorCallbackURL = buildOAuthErrorCallback(
      callbackURL,
      signup ? "signup" : "login",
    );
    const result = await authClient.signIn.social({
      provider: "google",
      callbackURL,
      errorCallbackURL,
      requestSignUp: Boolean(signup),
      ...(additionalData ? { additionalData } : {}),
    });
    if (result.error)
      return {
        status: "error",
        code: result.error.code,
        message: "Não foi possível iniciar o Google. Tente novamente.",
      };
    // BetterAuth owns provider navigation; the client must not navigate to callbackURL here.
    return { status: "redirecting", message: "Redirecionando para o Google." };
  } catch {
    return unavailable;
  }
}
export async function prepareInvite(token: string): Promise<InvitePreparationResult> {
  try {
    buildVerificationCallback("aluno", token);
  } catch {
    return inviteInvalid();
  }
  try {
    const response = await fetch("/api/registration-invites/prepare", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ token }),
    });
    if (response.ok) return { status: "prepared" };
    if (isInviteServiceUnavailableStatus(response.status)) return inviteUnavailable();
    return readResponseError(response, "Convite inválido ou expirado.");
  } catch {
    return inviteUnavailable();
  }
}
export async function completeVerifiedStudentInvite(
  token: string,
  isCurrent = () => true,
): Promise<InviteCompletionResult> {
  try {
    if (!isCurrent()) return { status: "cancelled" };
    // Public preparation rejects used tokens; authenticated acceptance is idempotent
    // for the same student and must remain retryable after a lost response.
    const response = await fetch("/api/registration-invites/accept", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ token }),
    });
    if (response.ok) return { status: "accepted", redirectTo: "/student" };
    if (isInviteServiceUnavailableStatus(response.status)) return inviteUnavailable();
    return readResponseError(response, "Não foi possível aceitar o convite.");
  } catch {
    return {
      status: "error",
      code: "INVITE_SERVICE_UNAVAILABLE",
      message: "Não foi possível aceitar o convite. Tente novamente.",
    };
  }
}
export type CanonicalMeRead =
  | { status: "ok"; me: MeResponse }
  | { status: "unavailable" };

/** Lê /api/backend/me (canônico) e confere que a sessão é do mesmo usuário. */
export async function readCanonicalMe(
  sessionUserId: string,
  signal?: AbortSignal,
): Promise<CanonicalMeRead> {
  try {
    const response = await fetch("/api/backend/me", {
      credentials: "include",
      cache: "no-store",
      signal,
    });
    if (!response.ok) return { status: "unavailable" };
    const payload: unknown = await response.json();
    if (!isMeResponse(payload) || payload.user.userId !== sessionUserId) {
      return { status: "unavailable" };
    }
    return { status: "ok", me: payload };
  } catch {
    return { status: "unavailable" };
  }
}

export async function resolveAuthenticatedAccess(
  sessionUserId: string,
  authMethod: "email" | "google",
  signal?: AbortSignal,
): Promise<AuthResult> {
  try {
    const read = await readCanonicalMe(sessionUserId, signal);
    if (read.status !== "ok") return unavailable;
    const me = read.me;
    const user = me.user;
    if (
      !user ||
      user.userId !== sessionUserId ||
      user.emailVerified !== true ||
      user.isActive !== true ||
      user.isBanned !== false ||
      (user.role !== "PERSONAL" && user.role !== "ALUNO") ||
      typeof me.onboarding?.required !== "boolean" ||
      (user.role === "ALUNO" && me.onboarding.required)
    )
      return unavailable;
    return {
      status: "authenticated",
      user: {
        id: user.userId,
        email: user.email,
        name: user.name,
        role: user.role === "ALUNO" ? "aluno" : "personal",
        personalId: user.personalProfileId,
        emailVerified: true,
      },
      redirectTo:
        user.role === "ALUNO"
          ? "/student"
          : me.onboarding.required
            ? "/onboarding"
            : "/personal",
      message: "Login confirmado.",
      authMethod,
    };
  } catch {
    return unavailable;
  }
}
async function readResponseError(
  response: Response,
  fallback: string,
): Promise<AuthErrorResult> {
  const body: unknown = await response.json().catch(() => null);
  if (body && typeof body === "object") {
    return {
      status: "error",
      code: "code" in body && typeof body.code === "string" ? body.code : undefined,
      message:
        "detail" in body && typeof body.detail === "string" ? body.detail : fallback,
    };
  }
  return { status: "error", message: fallback };
}
