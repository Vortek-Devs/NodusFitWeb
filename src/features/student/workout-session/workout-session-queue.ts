/**
 * Fila do treino em andamento no aparelho e regra de envio (Adendo 1 da B70).
 *
 * - Toda gravação passa por POST v1/sync/operations (com ou sem internet): o hash do
 *   servidor inclui expectedVersion, dependsOnOperationId e payload, então o envelope
 *   guardado é reenviado idêntico até `applied`/`replayed`.
 * - Sem resposta (queda, tempo esgotado, 5xx): nada muda; reenvia o mesmo envelope.
 * - Só recalcula expectedVersion de operação que voltou conflict+VERSION_CONFLICT ou
 *   blocked: relê a sessão, refaz a cadeia a partir da versão real e grava antes de enviar.
 * - OPERATION_PAYLOAD_CONFLICT: relê a sessão; se o SetLogId está lá, a série entrou e
 *   sai da fila; se não está, fica guardada (stuck) e registrada.
 * - OPEN_SESSION_ALREADY_EXISTS: mesmo treino → passa as séries ainda não enviadas para a
 *   sessão aberta, sem repetir número de série já feito; outro treino → guarda tudo e
 *   mostra a sessão aberta (não cancela nem encerra).
 * - Limite de tentativas em conflito seguido; a série continua guardada.
 *
 * Este arquivo é puro (sem I/O e sem relógio): a força de envio (fetch) e a leitura da
 * sessão ativa entram por `SyncIo`. O mesmo arquivo existe no App.
 */

export type SyncOperationKind = "CREATE_SESSION" | "ADD_SET" | "COMPLETE_SESSION";

export type QueueOpState = "pending" | "stuck";

export type SessionQueueOp = {
  opId: string;
  kind: SyncOperationKind;
  /** CREATE_SESSION: id da sessão nova. ADD_SET: SetLogId. COMPLETE_SESSION: id da sessão. */
  resourceId: string;
  expectedVersion: number | null;
  dependsOnOperationId: string | null;
  payload: Record<string, unknown>;
  state: QueueOpState;
  code: string | null;
  /** Chave de deduplicação (ex.: toque duplo em Concluir série) — só para ADD_SET. */
  dedupeKey?: string;
};

export type SessionQueue = {
  version: 1;
  studentId: string;
  sessionId: string;
  assignmentId: string;
  planItemId: string;
  scheduledDate: string;
  /** Próxima versão prevista para encadear ADD_SET/COMPLETE_SESSION. */
  nextVersion: number;
  /** Sessão do servidor depois de CREATE_SESSION aplicado/adoção. */
  serverSessionId: string | null;
  conflictAttempts: number;
  ops: SessionQueueOp[];
};

export type SyncResultItem = {
  operationId: string;
  operationKind?: string;
  status: "applied" | "replayed" | "conflict" | "rejected" | "blocked";
  code?: string | null;
  message?: string | null;
  canonicalVersion?: number | null;
  canonicalState?: string | null;
};

export type SyncBatchResponse = { results: SyncResultItem[] };

export type RemoteSessionSet = {
  setLogId: string;
  setNumber: number;
  isCompleted?: boolean;
};
export type RemoteSessionExercise = {
  sessionExerciseId?: string;
  workoutTemplateVersionExerciseId?: string;
  sourceExerciseId?: string;
  sets: RemoteSessionSet[];
};
export type RemoteSession = {
  sessionId: string;
  workoutAssignmentId: string;
  trainingPlanVersionItemId: string;
  version: number;
  status: string;
  exercises: RemoteSessionExercise[];
};

export type SyncIo = {
  /** POST v1/sync/operations; `null` = sem resposta (queda, tempo esgotado, 5xx). */
  sendBatch: (
    batchId: string,
    operations: SessionQueueOp[],
  ) => Promise<SyncBatchResponse | null>;
  /** GET v1/app/sessions/active (só a sessão aberta do aluno; `null` se não há). */
  readActiveSession: () => Promise<RemoteSession | null>;
  newId: () => string;
  maxConflictAttempts?: number;
};

export const MAX_BATCH_SIZE = 100;

export type EnqueueAddSetInput = {
  opId: string;
  setLogId: string;
  setNumber: number;
  workoutSessionExerciseId?: string;
  workoutTemplateVersionExerciseId?: string;
  repsCompleted: number;
  loadKg: number | null;
  loadUnit?: "KG" | "LB";
  restSecondsActual?: number | null;
  recordedAt: string;
  notes?: string | null;
};

export type EnqueueCompleteInput = {
  opId: string;
  activeDurationSeconds: number;
  notes?: string | null;
};

function cloneQueue(queue: SessionQueue): SessionQueue {
  return {
    ...queue,
    ops: queue.ops.map((op) => ({ ...op, payload: { ...op.payload } })),
  };
}

function lastOp(queue: SessionQueue): SessionQueueOp | null {
  return queue.ops.length > 0 ? queue.ops[queue.ops.length - 1] : null;
}

/** Fila nova com a operação CREATE_SESSION (id da sessão gerado no aparelho). */
export function createSessionQueue({
  studentId,
  sessionId,
  opId,
  assignmentId,
  planItemId,
  scheduledDate,
  startedAt,
}: {
  studentId: string;
  sessionId: string;
  opId: string;
  assignmentId: string;
  planItemId: string;
  scheduledDate: string;
  startedAt?: string;
}): SessionQueue {
  const payload: Record<string, unknown> = {
    workoutAssignmentId: assignmentId,
    trainingPlanVersionItemId: planItemId,
    scheduledDate,
  };
  if (startedAt) payload.startedAt = startedAt;
  return {
    version: 1,
    studentId,
    sessionId,
    assignmentId,
    planItemId,
    scheduledDate,
    nextVersion: 1,
    serverSessionId: null,
    conflictAttempts: 0,
    ops: [
      {
        opId,
        kind: "CREATE_SESSION",
        resourceId: sessionId,
        expectedVersion: null,
        dependsOnOperationId: null,
        payload,
        state: "pending",
        code: null,
      },
    ],
  };
}

function dedupeKeyForAdd(
  input: Pick<EnqueueAddSetInput, "setNumber"> & {
    exercise: string;
  },
): string {
  return `add:${input.exercise}:${input.setNumber}`;
}

/** Enfileira a série. Toque duplo no mesmo exercício/série não cria duas operações. */
export function enqueueAddSet(
  queue: SessionQueue,
  input: EnqueueAddSetInput,
): SessionQueue {
  const exercise =
    input.workoutSessionExerciseId ?? input.workoutTemplateVersionExerciseId ?? "";
  const key = dedupeKeyForAdd({ setNumber: input.setNumber, exercise });
  if (queue.ops.some((op) => op.kind === "ADD_SET" && op.dedupeKey === key)) return queue;
  const next = cloneQueue(queue);
  const previous = lastOp(next);
  const payload: Record<string, unknown> = {
    workoutSessionId: next.serverSessionId ?? next.sessionId,
    setNumber: input.setNumber,
    measurementKind: "REPS_LOAD",
    setRole: "WORK",
    laterality: "NONE",
    repsCompleted: input.repsCompleted,
    loadUnit: input.loadUnit ?? "KG",
    isCompleted: true,
    recordedAt: input.recordedAt,
  };
  if (input.workoutSessionExerciseId) {
    payload.workoutSessionExerciseId = input.workoutSessionExerciseId;
  }
  if (input.workoutTemplateVersionExerciseId) {
    payload.workoutTemplateVersionExerciseId = input.workoutTemplateVersionExerciseId;
  }
  if (input.loadKg !== null) payload.loadKg = input.loadKg;
  if (input.restSecondsActual !== null && input.restSecondsActual !== undefined) {
    payload.restSecondsActual = Math.max(0, Math.round(input.restSecondsActual));
  }
  if (input.notes) payload.notes = input.notes;
  next.ops.push({
    opId: input.opId,
    kind: "ADD_SET",
    resourceId: input.setLogId,
    expectedVersion: next.nextVersion,
    dependsOnOperationId: previous?.opId ?? null,
    payload,
    state: "pending",
    code: null,
    dedupeKey: key,
  });
  next.nextVersion += 1;
  return next;
}

/** Encerrar treino: COMPLETE_SESSION com a versão prevista e a duração ativa informada. */
export function enqueueComplete(
  queue: SessionQueue,
  input: EnqueueCompleteInput,
): SessionQueue {
  const next = cloneQueue(queue);
  const previous = lastOp(next);
  const payload: Record<string, unknown> = {};
  if (Number.isFinite(input.activeDurationSeconds) && input.activeDurationSeconds > 0) {
    payload.activeDurationSeconds = Math.round(input.activeDurationSeconds);
  }
  if (input.notes) payload.notes = input.notes;
  next.ops.push({
    opId: input.opId,
    kind: "COMPLETE_SESSION",
    resourceId: next.serverSessionId ?? next.sessionId,
    expectedVersion: next.nextVersion,
    dependsOnOperationId: previous?.opId ?? null,
    payload,
    state: "pending",
    code: null,
  });
  next.nextVersion += 1;
  return next;
}

export function pendingPrefix(queue: SessionQueue): SessionQueueOp[] {
  const prefix: SessionQueueOp[] = [];
  for (const op of queue.ops) {
    if (op.state !== "pending") break;
    prefix.push(op);
    if (prefix.length >= MAX_BATCH_SIZE) break;
  }
  return prefix;
}

export function pendingCount(queue: SessionQueue): number {
  return queue.ops.filter((op) => op.state === "pending").length;
}

export function stuckOp(queue: SessionQueue): SessionQueueOp | null {
  return queue.ops.find((op) => op.state === "stuck") ?? null;
}

function removeOp(queue: SessionQueue, opId: string) {
  queue.ops = queue.ops.filter((op) => op.opId !== opId);
}

function markFirstPendingStuck(queue: SessionQueue, code: string) {
  const first = queue.ops.find((op) => op.state === "pending");
  if (first) {
    first.state = "stuck";
    first.code = code;
  }
}

/** Refaz a cadeia de versões a partir da versão real da sessão (Adendo 1, item 3). */
export function rechainFromVersion(queue: SessionQueue, version: number): SessionQueue {
  let v = version;
  const next = cloneQueue(queue);
  for (const op of next.ops) {
    if (op.state !== "pending") continue;
    if (op.kind === "ADD_SET" || op.kind === "COMPLETE_SESSION") {
      op.expectedVersion = v;
      v += 1;
    }
  }
  next.nextVersion = v;
  return next;
}

function remoteHasSetLog(remote: RemoteSession, setLogId: string): boolean {
  return remote.exercises.some((exercise) =>
    exercise.sets.some((set) => set.setLogId === setLogId),
  );
}

function remoteExerciseHasSetNumber(
  remote: RemoteSession,
  exercise: { sessionExerciseId?: string; workoutTemplateVersionExerciseId?: string },
  setNumber: number,
): boolean {
  return remote.exercises.some((item) => {
    const sameExercise =
      (!!exercise.sessionExerciseId &&
        (item.sessionExerciseId === exercise.sessionExerciseId ||
          item.workoutTemplateVersionExerciseId === exercise.sessionExerciseId)) ||
      (!!exercise.workoutTemplateVersionExerciseId &&
        (item.workoutTemplateVersionExerciseId ===
          exercise.workoutTemplateVersionExerciseId ||
          item.sessionExerciseId === exercise.workoutTemplateVersionExerciseId));
    return sameExercise && item.sets.some((set) => set.setNumber === setNumber);
  });
}

/**
 * Envia a fila (prefixo pendente) até esvaziar ou ficar presa. Devolve a fila nova;
 * gravar no aparelho é responsabilidade de quem chama (sempre, depois de cada envio).
 */
export async function syncQueue(input: SessionQueue, io: SyncIo): Promise<SessionQueue> {
  const maxAttempts = io.maxConflictAttempts ?? 3;
  let queue = cloneQueue(input);
  let guard = 0;
  while (guard < 20) {
    guard += 1;
    const prefix = pendingPrefix(queue);
    if (prefix.length === 0) break;

    const response = await io.sendBatch(io.newId(), prefix);
    if (!response) break; // sem resposta: fila intacta, reenvia o mesmo envelope

    let mode: "retry" | "version" | "payload" | "open" | "stop" = "retry";
    let actor: SessionQueueOp | null = null;
    for (const item of response.results) {
      const op = queue.ops.find((candidate) => candidate.opId === item.operationId);
      if (!op) continue;
      if (item.status === "applied" || item.status === "replayed") {
        removeOp(queue, op.opId);
        if (op.kind === "CREATE_SESSION") {
          queue.serverSessionId = op.resourceId;
          const canonical = item.canonicalVersion ?? 1;
          if (canonical !== queue.nextVersion) {
            queue = rechainFromVersion(queue, canonical);
          }
        }
        continue;
      }
      if (
        item.status === "blocked" ||
        (item.status === "conflict" && item.code === "VERSION_CONFLICT")
      ) {
        mode = "version";
        actor = op;
        break;
      }
      if (item.status === "conflict" && item.code === "OPERATION_PAYLOAD_CONFLICT") {
        mode = "payload";
        actor = op;
        break;
      }
      if (
        item.status === "conflict" &&
        item.code === "OPEN_SESSION_ALREADY_EXISTS" &&
        op.kind === "CREATE_SESSION"
      ) {
        mode = "open";
        actor = op;
        break;
      }
      op.state = "stuck";
      op.code = item.code ?? item.status;
      mode = "stop";
      break;
    }

    if (mode === "retry") continue;

    if (mode === "stop") break;

    if (mode === "version") {
      const remote = await io.readActiveSession();
      if (!remote || remote.sessionId !== (queue.serverSessionId ?? queue.sessionId)) {
        if (actor) {
          actor.state = "stuck";
          actor.code = actor.code ?? "SESSION_UNAVAILABLE";
        }
        break;
      }
      queue = rechainFromVersion(queue, remote.version);
      queue.conflictAttempts += 1;
      if (queue.conflictAttempts > maxAttempts) {
        markFirstPendingStuck(queue, "CONFLICT_LIMIT");
        break;
      }
      continue;
    }

    if (mode === "payload") {
      const remote = await io.readActiveSession();
      const entered = remote ? remoteHasSetLog(remote, actor!.resourceId) : false;
      if (entered) {
        removeOp(queue, actor!.opId);
        continue;
      }
      if (actor) {
        actor.state = "stuck";
        actor.code = "OPERATION_PAYLOAD_CONFLICT";
      }
      break;
    }

    // mode === "open": já existe sessão aberta para o aluno
    const remote = await io.readActiveSession();
    if (!remote) {
      if (actor) {
        actor.state = "stuck";
        actor.code = "OPEN_SESSION_ALREADY_EXISTS";
      }
      break;
    }
    const sameWorkout =
      remote.workoutAssignmentId === queue.assignmentId &&
      remote.trainingPlanVersionItemId === queue.planItemId;
    if (!sameWorkout) {
      // outro treino: guarda tudo e mostra a sessão aberta; nada é cancelado/encerrado
      if (actor) {
        actor.state = "stuck";
        actor.code = "OPEN_SESSION_ALREADY_EXISTS";
      }
      break;
    }
    // mesmo treino: adota a sessão aberta para as séries ainda não enviadas
    if (actor) removeOp(queue, actor.opId);
    queue.serverSessionId = remote.sessionId;
    queue.sessionId = remote.sessionId;
    queue.ops = queue.ops.filter((op) => {
      if (op.kind !== "ADD_SET") return true;
      const exercise = {
        sessionExerciseId: op.payload.workoutSessionExerciseId as string | undefined,
        workoutTemplateVersionExerciseId: op.payload.workoutTemplateVersionExerciseId as
          | string
          | undefined,
      };
      const setNumber = Number(op.payload.setNumber);
      const duplicated = remoteExerciseHasSetNumber(remote, exercise, setNumber);
      return !duplicated;
    });
    for (const op of queue.ops) {
      if (op.kind === "ADD_SET" || op.kind === "COMPLETE_SESSION") {
        op.payload.workoutSessionId = remote.sessionId;
      }
    }
    if (queue.ops.length > 0) queue.ops[0].dependsOnOperationId = null;
    queue = rechainFromVersion(queue, remote.version);
  }
  return queue;
}

export type ParseQueueResult = { ok: true; queue: SessionQueue } | { ok: false };

/**
 * Lê a fila guardada. JSON inválido ou formato desconhecido → `ok: false`
 * (quem chama NÃO pode apagar nem sobrescrever o arquivo).
 */
export function parseStoredQueue(raw: string | null): ParseQueueResult {
  if (raw === null) return { ok: false };
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ok: false };
  }
  if (typeof value !== "object" || value === null) return { ok: false };
  const item = value as Record<string, unknown>;
  const okBase =
    item.version === 1 &&
    typeof item.studentId === "string" &&
    typeof item.sessionId === "string" &&
    typeof item.assignmentId === "string" &&
    typeof item.planItemId === "string" &&
    typeof item.scheduledDate === "string" &&
    typeof item.nextVersion === "number" &&
    Array.isArray(item.ops);
  if (!okBase) return { ok: false };
  for (const rawOp of item.ops as unknown[]) {
    if (typeof rawOp !== "object" || rawOp === null) return { ok: false };
    const op = rawOp as Record<string, unknown>;
    const okOp =
      typeof op.opId === "string" &&
      (op.kind === "CREATE_SESSION" ||
        op.kind === "ADD_SET" ||
        op.kind === "COMPLETE_SESSION") &&
      typeof op.resourceId === "string" &&
      (op.expectedVersion === null || typeof op.expectedVersion === "number") &&
      (op.dependsOnOperationId === null || typeof op.dependsOnOperationId === "string") &&
      typeof op.payload === "object" &&
      op.payload !== null &&
      (op.state === "pending" || op.state === "stuck");
    if (!okOp) return { ok: false };
  }
  return { ok: true, queue: item as unknown as SessionQueue };
}

export function serializeQueue(queue: SessionQueue): string {
  return JSON.stringify(queue);
}

/** A fila guardada é de outro aluno? (sair da conta e entrar com outra nunca envia a dele) */
export function queueBelongsTo(queue: SessionQueue, studentId: string): boolean {
  return queue.studentId === studentId;
}
