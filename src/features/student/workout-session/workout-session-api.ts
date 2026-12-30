import type {
  ActiveSessionLookup,
  RemoteSession,
  SessionQueueOp,
  SyncBatchResponse,
  SyncResultItem,
} from "./workout-session-queue";

/**
 * Rede do treino em andamento (Web/PWA). Tudo passa pelo proxy do BFF
 * (`/api/backend/...`). `sendSyncBatch` e `fetchActiveSession` NUNCA lançam erro:
 * devolvem `null` ou `failed`.
 */

const API_BASE = "/api/backend/";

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

/** POST v1/sync/operations. `null` = sem resposta (queda, tempo esgotado, 5xx, corpo inválido). */
export async function sendSyncBatch(
  batchId: string,
  operations: SessionQueueOp[],
): Promise<SyncBatchResponse | null> {
  try {
    const response = await fetch(`${API_BASE}v1/sync/operations`, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({ batchId, operations: operations.map(toWireOperation) }),
    });
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    const results = toSyncResults(payload);
    if (!results) return null;
    return { results };
  } catch {
    return null;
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
    const response = await fetch(`${API_BASE}v1/app/sessions/active`, {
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
