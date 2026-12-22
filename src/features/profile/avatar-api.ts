import { isAvatarImageUrl } from "@/lib/contracts/nodus-api";
import { isRecord, isTimestamp } from "@/lib/contracts/students";

export const AVATAR_ENDPOINT = "/api/backend/v1/me/avatar";
export const AVATAR_REQUEST_TIMEOUT_MS = 30_000;
export const AVATAR_NETWORK_ERROR =
  "Não foi possível conectar ao serviço. Verifique sua conexão e tente novamente.";
export const AVATAR_INVALID_RESPONSE_ERROR =
  "O serviço retornou uma resposta inesperada. Tente novamente.";

export interface AvatarUploadResponse {
  image: string;
  avatarSource: "CUSTOM";
  updatedAt: string;
}

export interface AvatarDeleteResponse {
  image: null;
  avatarSource: "NONE";
  updatedAt: string;
}

export interface AvatarFailure {
  ok: false;
  status: number | null;
  message: string;
}

export type AvatarResult<T> = { ok: true; data: T } | AvatarFailure;

/** Valida estritamente a resposta 200 de upload (contrato proposto VOR-178). */
export function isAvatarUploadResponse(value: unknown): value is AvatarUploadResponse {
  return (
    isRecord(value) &&
    isAvatarImageUrl(value.image) &&
    value.avatarSource === "CUSTOM" &&
    isTimestamp(value.updatedAt)
  );
}

/** Valida estritamente a resposta 200 de remoção (contrato proposto VOR-178). */
export function isAvatarDeleteResponse(value: unknown): value is AvatarDeleteResponse {
  return (
    isRecord(value) &&
    value.image === null &&
    value.avatarSource === "NONE" &&
    isTimestamp(value.updatedAt)
  );
}

/**
 * Sinal de timeout de 30s para upload/remoção. Ambientes sem
 * AbortSignal.timeout seguem sem sinal (fallback seguro).
 */
function avatarRequestSignal(): AbortSignal | undefined {
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    return AbortSignal.timeout(AVATAR_REQUEST_TIMEOUT_MS);
  }
  return undefined;
}

/**
 * Mensagens pt-BR fixas por status: o `detail` do servidor nunca é exibido na
 * UI (evita vazar detalhes internos/PII).
 */
export function mapAvatarFailure(status: number): AvatarFailure {
  if (status === 400) {
    return {
      ok: false,
      status,
      message: "Não foi possível enviar a foto. Verifique o arquivo e tente novamente.",
    };
  }
  if (status === 401) {
    return {
      ok: false,
      status,
      message: "Sua sessão expirou. Entre novamente para alterar a foto.",
    };
  }
  if (status === 403) {
    return {
      ok: false,
      status,
      message: "Você não tem permissão para alterar a foto deste perfil.",
    };
  }
  if (status === 409) {
    return {
      ok: false,
      status,
      message: "Conclua seu perfil antes de alterar a foto.",
    };
  }
  if (status === 413) {
    return {
      ok: false,
      status,
      message: "A imagem ultrapassa o limite de 2 MB. Escolha uma foto menor.",
    };
  }
  if (status === 415) {
    return {
      ok: false,
      status,
      message: "Formato de imagem não suportado. Envie um arquivo JPG, PNG ou WebP.",
    };
  }
  if (status === 422) {
    return {
      ok: false,
      status,
      message: "Não foi possível processar a imagem. Envie outra foto JPG, PNG ou WebP.",
    };
  }
  if (status >= 500) {
    return {
      ok: false,
      status,
      message: "Não foi possível atualizar a foto agora. Tente novamente em instantes.",
    };
  }
  return {
    ok: false,
    status,
    message: "Não foi possível atualizar a foto. Tente novamente.",
  };
}

export async function uploadMyAvatar(
  file: File,
): Promise<AvatarResult<AvatarUploadResponse>> {
  const formData = new FormData();
  formData.append("file", file);
  let response: Response;
  try {
    response = await fetch(AVATAR_ENDPOINT, {
      method: "PUT",
      headers: { accept: "application/json" },
      credentials: "include",
      body: formData,
      signal: avatarRequestSignal(),
    });
  } catch {
    return { ok: false, status: null, message: AVATAR_NETWORK_ERROR };
  }
  if (!response.ok) return mapAvatarFailure(response.status);
  const payload: unknown = await response.json().catch(() => null);
  if (!isAvatarUploadResponse(payload)) {
    return {
      ok: false,
      status: response.status,
      message: AVATAR_INVALID_RESPONSE_ERROR,
    };
  }
  return { ok: true, data: payload };
}

export async function deleteMyAvatar(): Promise<AvatarResult<AvatarDeleteResponse>> {
  let response: Response;
  try {
    response = await fetch(AVATAR_ENDPOINT, {
      method: "DELETE",
      headers: { accept: "application/json" },
      credentials: "include",
      signal: avatarRequestSignal(),
    });
  } catch {
    return { ok: false, status: null, message: AVATAR_NETWORK_ERROR };
  }
  if (!response.ok) return mapAvatarFailure(response.status);
  const payload: unknown = await response.json().catch(() => null);
  if (!isAvatarDeleteResponse(payload)) {
    return {
      ok: false,
      status: response.status,
      message: AVATAR_INVALID_RESPONSE_ERROR,
    };
  }
  return { ok: true, data: payload };
}
