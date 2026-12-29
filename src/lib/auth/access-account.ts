import type { MeResponse } from "@/lib/contracts/nodus-api";

// Estados de conta da tela de acesso (App AccountStateView) derivados do /me canônico.
// A ordem importa: bloqueada e desativada vencem e-mail e pendências de cadastro.
export type AccessAccountRole = "personal" | "aluno";

export type AccessAccountState =
  | { kind: "banned" }
  | { kind: "inactive" }
  | { kind: "email-unverified"; email: string; role: AccessAccountRole }
  | { kind: "personal-incomplete"; missingFields: string[] }
  | { kind: "student-invite-pending" }
  | { kind: "ready"; destination: "/personal" | "/onboarding" | "/student" }
  | { kind: "unavailable" };

const MISSING_FIELD_LABELS: Record<string, string> = {
  cpf: "CPF",
  cref: "CREF",
  telefone: "Telefone",
};

export function getMissingFieldLabels(missingFields: readonly string[]): string[] {
  const labels: string[] = [];
  for (const field of missingFields) {
    const label = MISSING_FIELD_LABELS[field];
    if (label && !labels.includes(label)) labels.push(label);
  }
  return labels;
}

export function getAccessAccountState(me: MeResponse): AccessAccountState {
  const { user, onboarding, personalProfile, studentProfile } = me;
  if (user.isBanned === true) return { kind: "banned" };
  if (user.isActive === false) return { kind: "inactive" };
  if (user.emailVerified === false) {
    return {
      kind: "email-unverified",
      email: user.email,
      role: user.role === "ALUNO" ? "aluno" : "personal",
    };
  }

  if (user.role === "PERSONAL") {
    const complete =
      onboarding.required === false &&
      onboarding.missingFields.length === 0 &&
      Boolean(user.personalProfileId) &&
      personalProfile !== null &&
      personalProfile.id === user.personalProfileId;
    if (!complete) {
      return {
        kind: "personal-incomplete",
        missingFields: getMissingFieldLabels(onboarding.missingFields),
      };
    }
    return { kind: "ready", destination: "/personal" };
  }

  if (user.role === "ALUNO") {
    const linked =
      onboarding.required === false &&
      Boolean(user.studentProfileId) &&
      studentProfile !== null &&
      studentProfile.id === user.studentProfileId &&
      studentProfile.status === "ACTIVE";
    if (!linked) return { kind: "student-invite-pending" };
    return { kind: "ready", destination: "/student" };
  }

  return { kind: "unavailable" };
}
