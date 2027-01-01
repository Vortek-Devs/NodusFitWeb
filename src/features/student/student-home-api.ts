import { NodusApiError, nodusApiRequest } from "@/lib/api/nodus-api-client";
import {
  isStudentHomeResponse,
  type StudentHomeResponse,
} from "@/lib/contracts/student-home";
import {
  isMyWorkoutAssignmentsResponse,
  type MyWorkoutAssignment,
  type MyWorkoutAssignmentsResponse,
} from "@/lib/contracts/training";
import { isMockStudentSession, MOCK_STUDENT_STATE } from "./mock-student";
import { mockAssignmentsPageFor, mockStudentHome } from "./mock-student-fixtures";

/** Tamanho de página da varredura de atribuições (limite da API: 1..100). */
export const STUDENT_ASSIGNMENT_PAGE_SIZE = 20;
/** Proteção contra paginação infinita: 20 × 100 = 2.000 atribuições. */
const MAX_ASSIGNMENT_PAGES = 100;

/** Data civil local do aparelho em YYYY-MM-DD (não usa UTC). */
export function localCalendarDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

/**
 * GET /api/v1/app/student/home?date=YYYY-MM-DD via BFF web.
 * A data é sempre enviada (data local do aparelho); sem `date` a API usa o dia UTC do servidor.
 */
export function fetchStudentHome(
  date: string,
  signal?: AbortSignal,
  sessionEmail?: string | null,
): Promise<StudentHomeResponse> {
  if (isMockStudentSession(sessionEmail)) {
    if (MOCK_STUDENT_STATE === "loading") return new Promise<never>(() => undefined);
    if (MOCK_STUDENT_STATE === "error") {
      return Promise.reject(
        new NodusApiError({
          type: "about:blank",
          title: "Falha simulada (mock).",
          status: 503,
          detail: "Não foi possível carregar o treino de hoje agora (mock).",
          instance: "v1/app/student/home",
          code: "MOCK_STUDENT_ERROR",
        }),
      );
    }
    if (MOCK_STUDENT_STATE === "offline") {
      return Promise.reject(new TypeError("Failed to fetch"));
    }
    return Promise.resolve(mockStudentHome(date, MOCK_STUDENT_STATE));
  }
  const query = new URLSearchParams({ date });
  return nodusApiRequest(
    `v1/app/student/home?${query.toString()}`,
    isStudentHomeResponse,
    { signal },
  );
}

export function fetchStudentAssignmentsPage(
  page: number,
  signal?: AbortSignal,
  sessionEmail?: string | null,
): Promise<MyWorkoutAssignmentsResponse> {
  const query = new URLSearchParams({
    page: String(page),
    pageSize: String(STUDENT_ASSIGNMENT_PAGE_SIZE),
    status: "ALL",
    sortBy: "STARTS_ON",
    sortDirection: "DESC",
  });
  if (isMockStudentSession(sessionEmail)) {
    if (MOCK_STUDENT_STATE === "loading") return new Promise<never>(() => undefined);
    if (MOCK_STUDENT_STATE === "error" || MOCK_STUDENT_STATE === "offline") {
      return Promise.reject(new TypeError("Failed to fetch"));
    }
    return Promise.resolve(
      mockAssignmentsPageFor(page, STUDENT_ASSIGNMENT_PAGE_SIZE, MOCK_STUDENT_STATE),
    );
  }
  return nodusApiRequest(
    `v1/me/workout-assignments?${query.toString()}`,
    isMyWorkoutAssignmentsResponse,
    { signal },
  );
}

/**
 * Localiza a atribuição com o `assignmentId` devolvido pelo student/home,
 * percorrendo as páginas de GET v1/me/workout-assignments até encontrá-la.
 */
export async function findStudentAssignmentById(
  assignmentId: string,
  signal?: AbortSignal,
  sessionEmail?: string | null,
): Promise<MyWorkoutAssignment | null> {
  for (let page = 1; page <= MAX_ASSIGNMENT_PAGES; page += 1) {
    const response = await fetchStudentAssignmentsPage(page, signal, sessionEmail);
    const match = response.items.find((item) => item.id === assignmentId);
    if (match) return match;
    if (response.items.length === 0 || page * response.pageSize >= response.total) {
      return null;
    }
  }
  return null;
}

export class StudentAssignmentDetailMissingError extends Error {
  constructor() {
    super("STUDENT_ASSIGNMENT_DETAIL_MISSING");
    this.name = "StudentAssignmentDetailMissingError";
  }
}

export type StudentTodayLoaded =
  | { kind: "empty"; home: StudentHomeResponse }
  | { kind: "plan"; home: StudentHomeResponse; assignment: MyWorkoutAssignment };

/**
 * Carrega a decisão do dia pela API (student/home) e, quando há plano atual ou
 * futuro, busca o detalhe com a prescrição completa pelo mesmo assignmentId.
 */
export async function loadStudentToday(
  date: string = localCalendarDate(),
  signal?: AbortSignal,
  sessionEmail?: string | null,
): Promise<StudentTodayLoaded> {
  const home = await fetchStudentHome(date, signal, sessionEmail);
  if (home.state === "NO_ASSIGNMENT") return { kind: "empty", home };

  const summary =
    home.state === "UPCOMING_ASSIGNMENT" ? home.nextAssignment : home.activeAssignment;
  if (!summary) throw new StudentAssignmentDetailMissingError();

  const assignment = await findStudentAssignmentById(
    summary.assignmentId,
    signal,
    sessionEmail,
  );
  if (!assignment) throw new StudentAssignmentDetailMissingError();
  return { kind: "plan", home, assignment };
}

export type StudentTodayErrorKind =
  | "network"
  | "session-expired"
  | "onboarding"
  | "blocked"
  | "inactive"
  | "email-unverified"
  | "forbidden"
  | "unknown";

/** Traduz a falha da API/BFF para um estado próprio da tela (nunca "sem plano"). */
export function classifyStudentTodayError(error: unknown): StudentTodayErrorKind {
  if (error instanceof NodusApiError) {
    if (error.status === 401 || error.code === "SESSION_REQUIRED") {
      return "session-expired";
    }
    if (
      error.status === 409 &&
      (error.code === "ONBOARDING_REQUIRED" || error.code === "STUDENT_PROFILE_REQUIRED")
    ) {
      return "onboarding";
    }
    if (error.status === 403) {
      if (error.code === "EMAIL_NOT_VERIFIED") return "email-unverified";
      if (error.code === "ACCOUNT_BANNED") return "blocked";
      if (error.code === "ACCOUNT_INACTIVE") return "inactive";
      return "forbidden";
    }
    return "unknown";
  }
  // Falha de rede do fetch (TypeError: Failed to fetch / offline).
  if (error instanceof TypeError) return "network";
  return "unknown";
}
