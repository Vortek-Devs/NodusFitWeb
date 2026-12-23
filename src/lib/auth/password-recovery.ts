export type RecoveryRole = "personal" | "aluno";

const PASSWORD_RESET_TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

export function normalizeRecoveryRole(value: unknown): RecoveryRole {
  return value === "aluno" ? "aluno" : "personal";
}

export function isPasswordResetToken(value: string): boolean {
  return PASSWORD_RESET_TOKEN_PATTERN.test(value);
}

/**
 * O token de redefinicao chega no fragmento da URL (`#token=...`), que o
 * navegador nao envia ao servidor em requisicoes nem em cabecalhos Referer.
 */
export function parsePasswordResetToken(hash: string): string | null {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!raw) return null;
  const token = new URLSearchParams(raw).get("token");
  return token && isPasswordResetToken(token) ? token : null;
}

export function accessPathForRole(role: RecoveryRole): string {
  return `/acesso?perfil=${role}`;
}

export function passwordResetRequestPathForRole(role: RecoveryRole): string {
  return `/recuperar-senha?perfil=${role}`;
}
