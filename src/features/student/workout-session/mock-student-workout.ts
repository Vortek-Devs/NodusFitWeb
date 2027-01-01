import { isMockStudentSession, MOCK_STUDENT_STATE } from "../mock-student";
import {
  MOCK_IN_PROGRESS_SESSION_ID,
  mockInProgressQueue,
  mockInProgressScreenText,
} from "../mock-student-fixtures";
import type { ActiveSessionLookup, SessionQueue } from "./workout-session-queue";
import {
  readScreenText,
  removeScreenText,
  type ScreenTextRead,
  type TextStore,
  writeScreenText,
} from "./workout-session-screen-store";
import {
  forgetClosedSession,
  type KeyValueStore,
  listStoredQueues,
  readStoredQueue,
  type StoredQueueRead,
  type StoredQueuesListing,
  type StoreWriteResult,
  writeStoredQueue,
} from "./workout-session-storage";

const LAST_TIME_CACHE_PREFIX = "nodusfit.treino.ultima-vez.v1.";

/** Só o estado "default" injeta a sessão em andamento fictícia. */
function hasMockInProgress(email: string | null | undefined): boolean {
  return isMockStudentSession(email) && MOCK_STUDENT_STATE === "default";
}

/** Lista as filas guardadas; para o aluno mock sem fila real, devolve a fila fictícia. */
export async function listStoredQueuesForStudent(
  store: KeyValueStore,
  studentId: string,
  email: string | null | undefined,
): Promise<StoredQueuesListing> {
  const real = await listStoredQueues(store, studentId);
  if (!hasMockInProgress(email) || real.queues.length > 0) return real;
  const queue = mockInProgressQueue(studentId);
  if (!queue) return real;
  return { listStatus: "ok", queues: [queue], problems: [] };
}

export async function readStoredQueueForStudent(
  store: KeyValueStore,
  studentId: string,
  sessionId: string,
  email: string | null | undefined,
): Promise<StoredQueueRead> {
  if (hasMockInProgress(email) && sessionId === MOCK_IN_PROGRESS_SESSION_ID) {
    const queue = mockInProgressQueue(studentId);
    if (queue) return { status: "ok", queue };
  }
  return readStoredQueue(store, studentId, sessionId);
}

/** Gravações do mock ficam só em memória: nunca persistem no aparelho da conta real. */
export async function writeStoredQueueForStudent(
  store: KeyValueStore,
  queue: SessionQueue,
  previousSessionId: string | null,
  email: string | null | undefined,
): Promise<StoreWriteResult> {
  if (isMockStudentSession(email)) return "saved";
  return writeStoredQueue(store, queue, previousSessionId);
}

export async function forgetClosedSessionForStudent(
  store: KeyValueStore,
  studentId: string,
  sessionId: string,
  lookup: ActiveSessionLookup,
  email: string | null | undefined,
): Promise<StoreWriteResult> {
  if (isMockStudentSession(email)) return "saved";
  return forgetClosedSession(store, studentId, sessionId, lookup);
}

export async function readScreenTextForStudent(
  store: TextStore,
  studentId: string,
  sessionId: string,
  email: string | null | undefined,
): Promise<ScreenTextRead> {
  if (hasMockInProgress(email) && sessionId === MOCK_IN_PROGRESS_SESSION_ID) {
    const text = mockInProgressScreenText();
    if (text) return { status: "ok", text };
  }
  return readScreenText(store, studentId, sessionId);
}

export async function writeScreenTextForStudent(
  store: TextStore,
  studentId: string,
  sessionId: string,
  text: string,
  email: string | null | undefined,
): Promise<"saved" | "notSaved"> {
  if (isMockStudentSession(email)) return "saved";
  return writeScreenText(store, studentId, sessionId, text);
}

export async function removeScreenTextForStudent(
  store: TextStore,
  studentId: string,
  sessionId: string,
  email: string | null | undefined,
): Promise<"saved" | "notSaved"> {
  if (isMockStudentSession(email)) return "saved";
  return removeScreenText(store, studentId, sessionId);
}

export async function readTextForStudent(
  store: TextStore,
  key: string,
  email: string | null | undefined,
): Promise<string | null> {
  if (isMockStudentSession(email) && key.startsWith(LAST_TIME_CACHE_PREFIX)) return null;
  return store.get(key);
}

export async function writeTextForStudent(
  store: TextStore,
  key: string,
  value: string,
  email: string | null | undefined,
): Promise<void> {
  if (isMockStudentSession(email) && key.startsWith(LAST_TIME_CACHE_PREFIX)) return;
  await store.set(key, value);
}
