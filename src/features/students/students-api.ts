import { nodusApiRequest } from "@/lib/api/nodus-api-client";
import {
  type CreateInviteRequest,
  type InviteListFilter,
  isCreatedInvite,
  isPagedInvites,
  isRevokedInvite,
} from "@/lib/contracts/nodus-api";
import {
  isPagedStudents,
  isStudentDetail,
  isUuid,
  type StudentListFilter,
} from "@/lib/contracts/students";
import { studentFiltersToSearchParams } from "./student-query-keys";

export const DEFAULT_INVITE_FILTER: InviteListFilter = { page: 1, pageSize: 20 };

export const inviteQueryKeys = {
  all: ["invites"] as const,
  lists: () => ["invites", "list"] as const,
  list: (filter: InviteListFilter) => ["invites", "list", filter] as const,
};

export function inviteFiltersToSearchParams(filter: InviteListFilter): URLSearchParams {
  const params = new URLSearchParams({
    page: String(filter.page),
    pageSize: String(filter.pageSize),
  });
  if (filter.status) params.set("status", filter.status);
  const search = filter.search?.trim();
  if (search) params.set("search", search);
  return params;
}

export function listStudents(filter: StudentListFilter, signal?: AbortSignal) {
  return nodusApiRequest(
    `v1/students?${studentFiltersToSearchParams(filter)}`,
    isPagedStudents,
    { signal },
  );
}
export function getStudent(studentId: string, signal?: AbortSignal) {
  if (!isUuid(studentId)) return Promise.reject(new Error("STUDENT_ID_INVALID"));
  return nodusApiRequest(
    `v1/students/${encodeURIComponent(studentId)}`,
    isStudentDetail,
    { signal },
  );
}

export function createStudentInvite(input: CreateInviteRequest) {
  return nodusApiRequest("v1/invites", isCreatedInvite, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function listInvites(filter: InviteListFilter, signal?: AbortSignal) {
  return nodusApiRequest(
    `v1/invites?${inviteFiltersToSearchParams(filter)}`,
    isPagedInvites,
    { signal },
  );
}

export function revokeInvite(inviteId: string) {
  if (!isUuid(inviteId)) return Promise.reject(new Error("INVITE_ID_INVALID"));
  return nodusApiRequest(
    `v1/invites/${encodeURIComponent(inviteId)}/revoke`,
    isRevokedInvite,
    { method: "POST" },
  );
}
