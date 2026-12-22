import type {
  PersonalProfileField,
  PersonalProfilePayload,
} from "@/features/onboarding/personal-profile-form";
import { isMeResponse, type MeResponse } from "@/lib/contracts/nodus-api";
import { isRecord, isUuid } from "@/lib/contracts/students";

export const PERSONAL_ME_ENDPOINT = "/api/backend/me";
export const PERSONAL_PROFILE_ENDPOINT = "/api/backend/v1/me/personal-profile";
export const PROFILE_SAVE_NETWORK_ERROR =
  "Não foi possível salvar o perfil. Tente novamente.";

export type PersonalProfile = NonNullable<MeResponse["personalProfile"]>;
export type EditableProfileField = PersonalProfileField | "especialidade";
export type EditableProfileFieldErrors = Partial<Record<EditableProfileField, string>>;

export interface SaveProfileFailure {
  ok: false;
  fieldErrors: EditableProfileFieldErrors;
  message: string | null;
}

export type SaveProfileResult =
  | { ok: true; profile: PersonalProfile }
  | SaveProfileFailure;

const EDITABLE_FIELDS: readonly EditableProfileField[] = [
  "cpf",
  "cref",
  "telefone",
  "especialidade",
];

function isEditableProfileField(key: string): key is EditableProfileField {
  return (EDITABLE_FIELDS as readonly string[]).includes(key);
}

export function isPersonalProfileResponse(value: unknown): value is PersonalProfile {
  return (
    isRecord(value) &&
    isUuid(value.id) &&
    typeof value.cpf === "string" &&
    typeof value.cref === "string" &&
    typeof value.telefone === "string" &&
    (value.especialidade === null || typeof value.especialidade === "string")
  );
}

/**
 * Erro de carregamento do perfil com o status preservado para o cliente
 * distinguir sessão expirada (401) de indisponibilidade/contrato inválido.
 */
export class PersonalProfileLoadError extends Error {
  readonly status: number | null;

  constructor(
    message: "PROFILE_UNAUTHORIZED" | "PROFILE_LOAD_FAILED" | "PROFILE_INVALID_RESPONSE",
    status: number | null,
  ) {
    super(message);
    this.name = "PersonalProfileLoadError";
    this.status = status;
  }
}

/**
 * Busca o ator canônico autenticado (GET /api/me via BFF). Nunca aceita
 * identidade vinda do cliente; o chamador confere o usuário esperado.
 */
export async function fetchPersonalProfile(signal?: AbortSignal): Promise<MeResponse> {
  let response: Response;
  try {
    response = await fetch(PERSONAL_ME_ENDPOINT, {
      headers: { accept: "application/json" },
      credentials: "include",
      cache: "no-store",
      signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new PersonalProfileLoadError("PROFILE_LOAD_FAILED", null);
  }
  if (response.status === 401) {
    throw new PersonalProfileLoadError("PROFILE_UNAUTHORIZED", 401);
  }
  if (!response.ok) {
    throw new PersonalProfileLoadError("PROFILE_LOAD_FAILED", response.status);
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!isMeResponse(payload)) {
    throw new PersonalProfileLoadError("PROFILE_INVALID_RESPONSE", response.status);
  }
  return payload;
}

function readErrorPayload(payload: unknown): {
  fieldErrors: EditableProfileFieldErrors;
  messages: string[];
  detail: string | null;
} {
  const fieldErrors: EditableProfileFieldErrors = {};
  const messages: string[] = [];
  const item = isRecord(payload) ? payload : {};
  if (isRecord(item.errors)) {
    for (const [rawKey, rawMessages] of Object.entries(item.errors)) {
      if (!Array.isArray(rawMessages)) continue;
      const key = rawKey.trim().toLowerCase();
      for (const rawMessage of rawMessages) {
        if (typeof rawMessage !== "string") continue;
        const message = rawMessage.trim();
        if (!message) continue;
        if (isEditableProfileField(key)) {
          if (!fieldErrors[key]) fieldErrors[key] = message;
        } else {
          messages.push(message);
        }
      }
    }
  }
  const detail =
    typeof item.detail === "string" && item.detail.trim() ? item.detail.trim() : null;
  return { fieldErrors, messages, detail };
}

export function mapSaveProfileFailure(
  status: number,
  payload: unknown,
): SaveProfileFailure {
  const { fieldErrors, messages, detail } = readErrorPayload(payload);
  if (status === 400) {
    if (Object.keys(fieldErrors).length > 0) {
      return { ok: false, fieldErrors, message: messages[0] ?? null };
    }
    return {
      ok: false,
      fieldErrors,
      message:
        messages[0] ??
        detail ??
        "Os dados informados são inválidos. Revise os campos e tente novamente.",
    };
  }
  if (status === 401) {
    return {
      ok: false,
      fieldErrors: {},
      message: "Sua sessão expirou. Entre novamente para salvar o perfil.",
    };
  }
  if (status === 403) {
    return {
      ok: false,
      fieldErrors: {},
      message: "Você não tem permissão para alterar este perfil.",
    };
  }
  if (status === 409) {
    return {
      ok: false,
      fieldErrors: {},
      message: detail ?? "Já existe um perfil com o CPF ou CREF informado.",
    };
  }
  if (status >= 500) {
    return {
      ok: false,
      fieldErrors: {},
      message: "O serviço não pôde salvar o perfil agora. Tente novamente em instantes.",
    };
  }
  return {
    ok: false,
    fieldErrors: {},
    message:
      messages[0] ?? detail ?? "Não foi possível salvar o perfil. Tente novamente.",
  };
}

export async function savePersonalProfile(
  payload: PersonalProfilePayload,
): Promise<SaveProfileResult> {
  let response: Response;
  try {
    response = await fetch(PERSONAL_PROFILE_ENDPOINT, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify(payload),
    });
  } catch {
    return { ok: false, fieldErrors: {}, message: PROFILE_SAVE_NETWORK_ERROR };
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) return mapSaveProfileFailure(response.status, body);
  if (!isPersonalProfileResponse(body)) {
    return {
      ok: false,
      fieldErrors: {},
      message: "O serviço retornou uma resposta inesperada. Tente novamente.",
    };
  }
  return { ok: true, profile: body };
}
