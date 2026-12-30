import type {
  ActiveSessionLookup,
  RemoteSession,
  SessionQueueOp,
  SyncResultItem,
} from "./workout-session-queue";

/**
 * Rede do treino em andamento (Web/PWA). Tudo passa pelo proxy do BFF
 * (`/api/backend/...`). Nada aqui lança erro: `sendSyncBatch` devolve um desfecho
 * classificado e `fetchActiveSession` devolve `found` | `none` | `failed`.
 */

const API_BASE = "/api/backend/";
export const NETWORK_TIMEOUT_MS = 10_000;

export type WireOperation = {
  operationId: string;
  operationKind: string;
  resourceId: string;
  expectedVersion: number | null;
  dependsOnOperationId: string | null;
  payload: Record<string, unknown>;
};

/**
 * Envelope enviado à API: só os campos do contrato. Nada de state, code, dedupeKey,
 * sent, answered, closeConfirmed.
 */
export function toWireOperation(op: SessionQueueOp): WireOperation {
  return {
    operationId: op.opId,
    operationKind: op.kind,
    resourceId: op.resourceId,
    expectedVersion: op.expectedVersion,
    dependsOnOperationId: op.dependsOnOperationId,
    payload: op.payload,
  };
}

const SYNC_STATUSES = new Set(["applied", "replayed", "conflict", "rejected", "blocked"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function toSyncResults(payload: unknown): SyncResultItem[] | null {
  if (!isRecord(payload) || !Array.isArray(payload.results)) return null;
  const items: SyncResultItem[] = [];
  for (const raw of payload.results) {
    if (!isRecord(raw)) continue;
    if (typeof raw.operationId !== "string") continue;
    if (typeof raw.status !== "string" || !SYNC_STATUSES.has(raw.status)) continue;
    items.push({
      operationId: raw.operationId,
      operationKind:
        typeof raw.operationKind === "string" ? raw.operationKind : undefined,
      status: raw.status as SyncResultItem["status"],
      code: typeof raw.code === "string" ? raw.code : null,
      message: typeof raw.message === "string" ? raw.message : null,
      canonicalVersion:
        typeof raw.canonicalVersion === "number" ? raw.canonicalVersion : null,
      canonicalState: typeof raw.canonicalState === "string" ? raw.canonicalState : null,
    });
  }
  return items;
}

/** `fetch` com limite de tempo (10 s). */
export async function fetchWithTimeout(
  input: string,
  init: RequestInit = {},
  timeoutMs: number = NETWORK_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Desfecho do envio:
 * - `ok`: a API respondeu e trouxe `results`;
 * - `retry`: sem resposta, tempo esgotado, 429 ou 5xx → tentar depois (é o único que
 *   pode mostrar "Enviaremos quando a internet voltar");
 * - `relogin`: 401/403 → entrar de novo;
 * - `refused`: outros 4xx → recusado.
 * Em todos os casos a série continua guardada.
 */
export type SyncSendOutcome =
  | { status: "ok"; results: SyncResultItem[] }
  | { status: "retry" }
  | { status: "relogin" }
  | { status: "refused" };

/** POST v1/sync/operations. Nunca lança. */
export async function sendSyncBatch(
  batchId: string,
  operations: SessionQueueOp[],
): Promise<SyncSendOutcome> {
  try {
    const response = await fetchWithTimeout(`${API_BASE}v1/sync/operations`, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({ batchId, operations: operations.map(toWireOperation) }),
    });
    if (response.status === 401 || response.status === 403) return { status: "relogin" };
    if (response.status === 429 || response.status >= 500) return { status: "retry" };
    if (!response.ok) return { status: "refused" };
    const payload: unknown = await response.json();
    const results = toSyncResults(payload);
    if (!results) return { status: "retry" };
    return { status: "ok", results };
  } catch {
    return { status: "retry" };
  }
}

export function toRemoteSession(payload: unknown): RemoteSession | null {
  if (!isRecord(payload)) return null;
  const id = payload.sessionId;
  const version = payload.version;
  if (typeof id !== "string" || typeof version !== "number") return null;
  if (typeof payload.workoutAssignmentId !== "string") return null;
  if (typeof payload.trainingPlanVersionItemId !== "string") return null;
  if (typeof payload.status !== "string") return null;
  const exercises: RemoteSession["exercises"] = [];
  if (Array.isArray(payload.exercises)) {
    for (const raw of payload.exercises) {
      if (!isRecord(raw)) continue;
      const sets: RemoteSession["exercises"][number]["sets"] = [];
      if (Array.isArray(raw.sets)) {
        for (const rawSet of raw.sets) {
          if (!isRecord(rawSet)) continue;
          if (
            typeof rawSet.setLogId !== "string" ||
            typeof rawSet.setNumber !== "number"
          ) {
            continue;
          }
          sets.push({
            setLogId: rawSet.setLogId,
            setNumber: rawSet.setNumber,
            isCompleted: rawSet.isCompleted === true,
            repsCompleted:
              typeof rawSet.repsCompleted === "number" ? rawSet.repsCompleted : null,
            loadKg: typeof rawSet.loadKg === "number" ? rawSet.loadKg : null,
            loadUnit: typeof rawSet.loadUnit === "string" ? rawSet.loadUnit : null,
          });
        }
      }
      exercises.push({
        sessionExerciseId:
          typeof raw.sessionExerciseId === "string" ? raw.sessionExerciseId : undefined,
        workoutTemplateVersionExerciseId:
          typeof raw.workoutTemplateVersionExerciseId === "string"
            ? raw.workoutTemplateVersionExerciseId
            : undefined,
        sourceExerciseId:
          typeof raw.sourceExerciseId === "string" ? raw.sourceExerciseId : undefined,
        sets,
      });
    }
  }
  return {
    sessionId: id,
    workoutAssignmentId: payload.workoutAssignmentId,
    trainingPlanVersionItemId: payload.trainingPlanVersionItemId,
    version,
    status: payload.status,
    exercises,
  };
}

/** GET v1/app/sessions/active: `found` | `none` | `failed` (nunca lança). */
export async function fetchActiveSession(): Promise<ActiveSessionLookup> {
  try {
    const response = await fetchWithTimeout(`${API_BASE}v1/app/sessions/active`, {
      credentials: "include",
      cache: "no-store",
      headers: { accept: "application/json" },
    });
    if (!response.ok) return { status: "failed" };
    const payload: unknown = await response.json();
    if (!isRecord(payload) || typeof payload.hasActiveSession !== "boolean") {
      return { status: "failed" };
    }
    if (!payload.hasActiveSession) return { status: "none" };
    const session = toRemoteSession(payload.session);
    return session ? { status: "found", session } : { status: "failed" };
  } catch {
    return { status: "failed" };
  }
}
