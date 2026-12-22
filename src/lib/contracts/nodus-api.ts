import {
  isCalendarDate,
  isRecord,
  isStudentStatus,
  isTimestamp,
  isUuid,
  type PagedResponse,
  type StudentStatus,
} from "./students";

export type NodusRole = "PERSONAL" | "ALUNO" | "ADMIN";
export type AvatarSource = "NONE" | "GOOGLE" | "CUSTOM";

export function isAvatarSource(value: unknown): value is AvatarSource {
  return value === "NONE" || value === "GOOGLE" || value === "CUSTOM";
}

export function isAvatarImageUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value.startsWith("https://")) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

export interface AuthenticatedNodusUser {
  userId: string;
  email: string;
  name: string;
  role: NodusRole;
  emailVerified: boolean;
  isActive: boolean;
  isBanned: boolean;
  personalProfileId: string | null;
  studentProfileId: string | null;
  /** Contrato proposto VOR-178 (opcional até a API expor). */
  image?: string | null;
  /** Capacidade VOR-178: presente somente quando a API suporta foto de perfil. */
  avatarSource?: AvatarSource;
}

export interface MeResponse {
  user: AuthenticatedNodusUser;
  personalProfile: {
    id: string;
    cpf: string;
    cref: string;
    telefone: string;
    especialidade: string | null;
  } | null;
  studentProfile: {
    id: string;
    personalProfileId: string;
    status: StudentStatus;
    telefone: string | null;
    birthDate: string | null;
  } | null;
  onboarding: {
    required: boolean;
    missingFields: string[];
  };
}

export interface InviteSummary {
  email: string;
  role: "ALUNO";
  expiresAt: string;
  personal: {
    name: string;
    especialidade: string | null;
  };
}

export function isMeResponse(value: unknown): value is MeResponse {
  if (!isRecord(value) || !isRecord(value.user) || !isRecord(value.onboarding))
    return false;
  const { user, onboarding, personalProfile, studentProfile } = value;
  return (
    typeof user.userId === "string" &&
    user.userId.trim().length > 0 &&
    typeof user.email === "string" &&
    typeof user.name === "string" &&
    (user.role === "PERSONAL" || user.role === "ALUNO" || user.role === "ADMIN") &&
    typeof user.emailVerified === "boolean" &&
    typeof user.isActive === "boolean" &&
    typeof user.isBanned === "boolean" &&
    (user.personalProfileId === null || isUuid(user.personalProfileId)) &&
    (user.studentProfileId === null || isUuid(user.studentProfileId)) &&
    (user.image === undefined || user.image === null || isAvatarImageUrl(user.image)) &&
    (user.avatarSource === undefined || isAvatarSource(user.avatarSource)) &&
    typeof onboarding.required === "boolean" &&
    Array.isArray(onboarding.missingFields) &&
    onboarding.missingFields.every((field) => typeof field === "string") &&
    (personalProfile === null ||
      (isRecord(personalProfile) &&
        isUuid(personalProfile.id) &&
        typeof personalProfile.cpf === "string" &&
        typeof personalProfile.cref === "string" &&
        typeof personalProfile.telefone === "string" &&
        (personalProfile.especialidade === null ||
          typeof personalProfile.especialidade === "string"))) &&
    (studentProfile === null ||
      (isRecord(studentProfile) &&
        isUuid(studentProfile.id) &&
        isUuid(studentProfile.personalProfileId) &&
        isStudentStatus(studentProfile.status) &&
        (studentProfile.telefone === null ||
          typeof studentProfile.telefone === "string") &&
        (studentProfile.birthDate === null || isCalendarDate(studentProfile.birthDate))))
  );
}

export interface CreatedInvite {
  id: string;
  link: string;
  expiresAt: string;
}

export interface CreateInviteRequest {
  email: string;
  operationId: string;
}

export function isCreatedInvite(value: unknown): value is CreatedInvite {
  if (
    !isRecord(value) ||
    !isUuid(value.id) ||
    !isTimestamp(value.expiresAt) ||
    typeof value.link !== "string"
  ) {
    return false;
  }

  try {
    const link = new URL(value.link);
    return (
      ["http:", "https:"].includes(link.protocol) &&
      !link.username &&
      !link.password &&
      link.pathname === "/cadastro" &&
      link.searchParams.has("token") &&
      !link.hash
    );
  } catch {
    return false;
  }
}

export type InviteStatus = "PENDING" | "EXPIRED" | "USED" | "REVOKED";

export interface InviteListItem {
  id: string;
  email: string;
  role: NodusRole;
  status: InviteStatus;
  expiresAt: string;
  createdAt: string;
  usedAt: string | null;
}

export interface InviteListFilter {
  page: number;
  pageSize: number;
  search?: string;
  status?: InviteStatus;
}

export interface RevokedInvite {
  id: string;
  status: "REVOKED";
}

function isInviteStatus(value: unknown): value is InviteStatus {
  return (
    value === "PENDING" || value === "EXPIRED" || value === "USED" || value === "REVOKED"
  );
}

function isNodusRole(value: unknown): value is NodusRole {
  return value === "PERSONAL" || value === "ALUNO" || value === "ADMIN";
}

function isInviteListItem(value: unknown): value is InviteListItem {
  return (
    isRecord(value) &&
    isUuid(value.id) &&
    typeof value.email === "string" &&
    value.email.length > 0 &&
    isNodusRole(value.role) &&
    isInviteStatus(value.status) &&
    isTimestamp(value.expiresAt) &&
    isTimestamp(value.createdAt) &&
    (value.usedAt === null || isTimestamp(value.usedAt))
  );
}

export function isPagedInvites(value: unknown): value is PagedResponse<InviteListItem> {
  return (
    isRecord(value) &&
    Array.isArray(value.items) &&
    value.items.every(isInviteListItem) &&
    typeof value.page === "number" &&
    Number.isSafeInteger(value.page) &&
    value.page >= 1 &&
    value.page <= 2147483647 &&
    typeof value.pageSize === "number" &&
    Number.isInteger(value.pageSize) &&
    value.pageSize >= 1 &&
    value.pageSize <= 100 &&
    typeof value.totalCount === "number" &&
    Number.isSafeInteger(value.totalCount) &&
    value.totalCount >= 0
  );
}

export function isRevokedInvite(value: unknown): value is RevokedInvite {
  return isRecord(value) && isUuid(value.id) && value.status === "REVOKED";
}
