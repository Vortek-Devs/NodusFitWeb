/**
 * Fila do treino em andamento no aparelho e regra de envio (Adendos 1 e 3 da B70).
 *
 * - Toda gravação passa por POST v1/sync/operations (com ou sem internet): o hash do
 *   servidor inclui expectedVersion, dependsOnOperationId e payload, então o envelope
 *   guardado é reenviado idêntico até `applied`/`replayed`.
 * - Sem resposta (queda, tempo esgotado, 5xx): nada muda; reenvia o mesmo envelope.
 * - Ler a sessão ativa tem três respostas: encontrada, não há, falhou. Falhou → a
 *   operação continua `pending` e tenta depois; nunca vira `stuck`.
 * - Só recalcula expectedVersion de operação que voltou conflict+VERSION_CONFLICT,
 *   blocked ou rejected (nunca enviada ou que voltou como não aplicada): relê a sessão,
 *   refaz a cadeia a partir da versão real, grava e só então reenvia.
 * - `stuck` tem saída: `retryStuck` devolve tudo a `pending` uma vez. Série rejeitada não
 *   trava as seguintes; se quem falhou foi o CREATE_SESSION, nada segue.
 * - OPERATION_PAYLOAD_CONFLICT: relê a sessão; se o SetLogId está lá, a série entrou e
 *   sai da fila; se não está, fica guardada (stuck) e registrada.
 * - OPEN_SESSION_ALREADY_EXISTS: mesmo treino → adota a sessão aberta (só descarta série
 *   idêntica); outro treino → guarda tudo e mostra a sessão aberta.
 * - Arquivo inválido não é apagado (parseStoredQueue responde empty/invalid/ok).
 *
 * Puro (sem I/O e sem relógio): fetch e leitura da sessão entram por `SyncIo`.
 * O mesmo arquivo existe no App.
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
  /** Chave de deduplicação (toque duplo em Concluir série) — só para ADD_SET. */
  dedupeKey?: string;
  /** Já foi dentro de algum envio? Teve resposta do servidor? */
  sent?: boolean;
  answered?: boolean;
  /** Época do retry que liberou esta operação (stuck → pending); prova de intenção. */
  retriedEpoch?: number;
  /** Intenção única de retry que liberou esta operação (não colide entre abas). */
  retriedToken?: string;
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
  /** Conflitos seguidos (zera quando algo é aplicado). */
  conflictAttempts: number;
  /** Chaves das séries já aplicadas (lembrar para não virar série nova). */
  appliedSetKeys: string[];
  /** COMPLETE_SESSION já enfileirado: série não entra depois dele. */
  closing: boolean;
  /** Confirmação do aluno gravada para encerrar mesmo com série stuck (Adendo 4, item 1). */
  closeConfirmed: boolean;
  /**
   * Lote inteiro recusado (4xx que não seja 401/403/429): não reenviar sozinho, nem ao
   * reabrir a tela; só "Tentar de novo" volta a enviar (Adendo 12.1.5 / 13.1.4).
   */
  sendBlocked?: "refused" | null;
  /** Época monotônica de "Tentar de novo" (intenção explícita de liberar recusa). */
  retryEpoch?: number;
  /** Intenções de retry já consumidas (prova monotônica; snapshot antigo não reabre). */
  retryTokens?: string[];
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

/**
 * Resultado classificado do envio (o mesmo formato de `sendSyncBatch`):
 * - `ok`: a API respondeu e trouxe `results`;
 * - `retry`: sem resposta, tempo esgotado, 429 ou 5xx → tentar depois;
 * - `relogin`: 401/403 → pedir para entrar de novo;
 * - `refused`: outros 4xx → lote inteiro recusado; parar de repetir sozinho.
 */
export type SyncSendResult =
  | { status: "ok"; results: SyncResultItem[] }
  | { status: "retry" }
  | { status: "relogin" }
  | { status: "refused" };

export type SyncSendStatus = "ok" | "retry" | "relogin" | "refused";

export type RemoteSessionSet = {
  setLogId: string;
  setNumber: number;
  isCompleted?: boolean;
  repsCompleted?: number | null;
  loadKg?: number | null;
  loadUnit?: string | null;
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

/** Leitura da sessão ativa: encontrada, não há, ou falhou (queda de rede). */
export type ActiveSessionLookup =
  | { status: "found"; session: RemoteSession }
  | { status: "none" }
  | { status: "failed" };

export type SyncIo = {
  /** POST v1/sync/operations; `null` = sem resposta (queda, tempo esgotado, 5xx). */
  sendBatch: (
    batchId: string,
    operations: SessionQueueOp[],
  ) => Promise<SyncBatchResponse | SyncSendResult | null>;
  /** GET v1/app/sessions/active. */
  readActiveSession: () => Promise<ActiveSessionLookup>;
  newId: () => string;
  /**
   * Grava a fila no aparelho antes de cada envio (obrigatório em produção).
   * `previousSessionId`: a fila adotou a sessão aberta do servidor — quem grava deve
   * levar a lista, o texto da tela e a chave antiga junto (Adendo 12.1.1).
   * Devolve `false` quando NÃO gravou: a fila para — não envia nem adota (Adendo 16).
   */
  saveQueue?: (queue: SessionQueue, previousSessionId?: string | null) => unknown;
  /**
   * Relê a fila guardada pelo aluno e sessão informados (o id da fila atual, inclusive
   * depois de adotar outra sessão): não perder série concluída durante a espera.
   */
  readQueue?: (
    studentId: string,
    sessionId: string,
  ) => SessionQueue | null | Promise<SessionQueue | null>;
  maxConflictAttempts?: number;
};

export const MAX_BATCH_SIZE = 100;

export type EnqueueAddSetInput = {
  opId: string;
  setLogId: string;
  setNumber: number;
  workoutSessionExerciseId?: string;
  workoutTemplateVersionExerciseId?: string;
  /** O que está nos controles de repetições; null = dado sem valor (Adendo 9). */
  repsCompleted: number | null;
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

let retryTokenSeq = 0;

function newRetryToken(): string {
  retryTokenSeq += 1;
  const rand = Math.random().toString(36).slice(2, 10);
  return `rt-${Date.now().toString(36)}-${retryTokenSeq}-${rand}`;
}

function cloneQueue(queue: SessionQueue): SessionQueue {
  const next: SessionQueue = {
    ...queue,
    appliedSetKeys: [...(queue.appliedSetKeys ?? [])],
    ops: queue.ops.map((op) => ({ ...op, payload: { ...op.payload } })),
  };
  if (queue.retryTokens) next.retryTokens = [...queue.retryTokens];
  return next;
}

function unionRetryTokens(
  ...lists: Array<readonly (string | undefined)[] | undefined>
): string[] {
  const tokens = new Set<string>();
  for (const list of lists) {
    for (const token of list ?? []) {
      if (typeof token === "string" && token) tokens.add(token);
    }
  }
  return [...tokens];
}

/** Última operação PENDENTE (stuck não entra na cadeia de dependência). */
function lastPendingOp(queue: SessionQueue): SessionQueueOp | null {
  for (let index = queue.ops.length - 1; index >= 0; index -= 1) {
    if (queue.ops[index].state === "pending") return queue.ops[index];
  }
  return null;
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
    appliedSetKeys: [],
    closing: false,
    closeConfirmed: false,
    sendBlocked: null,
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
        sent: false,
        answered: false,
      },
    ],
  };
}

function addSetDedupeKey(exercise: string, setNumber: number): string {
  return `add:${exercise}:${setNumber}`;
}

/**
 * Enfileira a série. Toque duplo no mesmo exercício/série não cria duas operações;
 * série já aplicada (aprendida em `appliedSetKeys`) não vira série nova; e depois de
 * enfileirar o encerramento nenhuma série entra.
 */
export function enqueueAddSet(
  queue: SessionQueue,
  input: EnqueueAddSetInput,
): SessionQueue {
  if (queue.closing || queue.ops.some((op) => op.kind === "COMPLETE_SESSION"))
    return queue;
  const exercise =
    input.workoutSessionExerciseId ?? input.workoutTemplateVersionExerciseId ?? "";
  const key = addSetDedupeKey(exercise, input.setNumber);
  if (queue.appliedSetKeys.includes(key)) return queue;
  if (queue.ops.some((op) => op.kind === "ADD_SET" && op.dedupeKey === key)) return queue;
  const next = cloneQueue(queue);
  const previous = lastPendingOp(next);
  const payload: Record<string, unknown> = {
    workoutSessionId: next.serverSessionId ?? next.sessionId,
    setNumber: input.setNumber,
    measurementKind: "REPS_LOAD",
    setRole: "WORK",
    laterality: "NONE",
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
  // null = dado sem valor: o campo fica de fora (o servidor trata null e ausente igual)
  if (input.repsCompleted !== null) payload.repsCompleted = input.repsCompleted;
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
    sent: false,
    answered: false,
  });
  next.nextVersion += 1;
  return next;
}

export function hasStuckSet(queue: SessionQueue): boolean {
  return queue.ops.some((op) => op.kind === "ADD_SET" && op.state === "stuck");
}

export type CompleteGate = "ok" | "needs-confirm" | "already-closing";

/**
 * Porta do encerramento:
 * - `needs-confirm`: há série stuck e a confirmação do aluno ainda não está gravada;
 *   o encerramento (novo ou já enfileirado) espera — use `confirmClose` para gravar.
 * - `already-closing`: já existe COMPLETE_SESSION na fila (e nada espera confirmação).
 * - `ok`: pode enfileirar o encerramento.
 */
export function completeGate(queue: SessionQueue): CompleteGate {
  if (hasStuckSet(queue) && !queue.closeConfirmed) return "needs-confirm";
  const closing = queue.closing || queue.ops.some((op) => op.kind === "COMPLETE_SESSION");
  return closing ? "already-closing" : "ok";
}

/** Grava a confirmação do aluno para encerrar com série stuck (a tela chama isso). */
export function confirmClose(queue: SessionQueue): SessionQueue {
  if (queue.closeConfirmed) return queue;
  return { ...cloneQueue(queue), closeConfirmed: true };
}

/**
 * Encerrar treino: COMPLETE_SESSION com a versão prevista e a duração ativa.
 * Toque duplo não cria dois. Com série stuck só enfileira com `confirmStuck`.
 */
export function enqueueComplete(
  queue: SessionQueue,
  input: EnqueueCompleteInput,
  options: { confirmStuck?: boolean } = {},
): SessionQueue {
  const alreadyClosing =
    queue.closing || queue.ops.some((op) => op.kind === "COMPLETE_SESSION");
  if (alreadyClosing) {
    // já está encerrando: não cria um segundo encerramento; grava a confirmação, se vier
    if (options.confirmStuck && hasStuckSet(queue) && !queue.closeConfirmed) {
      return { ...cloneQueue(queue), closeConfirmed: true };
    }
    return queue;
  }
  if (hasStuckSet(queue) && !options.confirmStuck) return queue;
  const next = cloneQueue(queue);
  const previous = lastPendingOp(next);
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
    sent: false,
    answered: false,
  });
  next.nextVersion += 1;
  next.closing = true;
  if (hasStuckSet(next)) next.closeConfirmed = true;
  return next;
}

/**
 * Operações a enviar agora: as `pending`, em ordem. Se o CREATE falhou, nada segue.
 * COMPLETE_SESSION não é enviado enquanto houver série stuck, salvo com a confirmação
 * do aluno gravada na fila (closeConfirmed).
 */
export function pendingPrefix(queue: SessionQueue): SessionQueueOp[] {
  const create = queue.ops.find((op) => op.kind === "CREATE_SESSION");
  if (create && create.state === "stuck") return [];
  const completeWaits = hasStuckSet(queue) && !queue.closeConfirmed;
  const prefix: SessionQueueOp[] = [];
  for (const op of queue.ops) {
    if (op.state !== "pending") continue;
    if (op.kind === "COMPLETE_SESSION" && completeWaits) continue;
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

/**
 * `stuck` precisa de saída: ao reabrir a tela ou tocar em tentar de novo, volta a
 * `pending` uma vez (uma série rejeitada de novo volta a ficar stuck).
 */
export function retryStuck(queue: SessionQueue): SessionQueue {
  const next = cloneQueue(queue);
  const nextEpoch = (next.retryEpoch ?? 0) + 1;
  const needsToken =
    next.ops.some((op) => op.state === "stuck") || next.sendBlocked === "refused";
  const token = needsToken ? newRetryToken() : "";
  let retriedAny = false;
  for (const op of next.ops) {
    if (op.state === "stuck") {
      op.state = "pending";
      op.code = null;
      op.retriedEpoch = nextEpoch;
      op.retriedToken = token;
      retriedAny = true;
    }
  }
  if (retriedAny || next.sendBlocked === "refused") {
    next.retryEpoch = nextEpoch;
    next.retryTokens = unionRetryTokens(next.retryTokens, [token]);
  }
  next.conflictAttempts = 0;
  // "Tentar de novo" também libera o lote que tinha sido recusado inteiro
  next.sendBlocked = null;
  return next;
}

/**
 * Refaz a cadeia de versões a partir da versão real da sessão: só operação que voltou
 * como não aplicada ou nunca foi enviada. Operação sem resposta vai idêntica.
 * Dependências: cada pending depende da pending anterior (a primeira, de nenhuma).
 */
export function rechainFromVersion(queue: SessionQueue, version: number): SessionQueue {
  let v = version;
  let previousPending: string | null = null;
  const next = cloneQueue(queue);
  for (const op of next.ops) {
    if (op.state !== "pending") continue;
    if (op.sent && !op.answered) {
      previousPending = op.opId;
      if (op.kind === "ADD_SET" || op.kind === "COMPLETE_SESSION") v += 1;
      continue;
    }
    if (op.kind === "ADD_SET" || op.kind === "COMPLETE_SESSION") {
      op.expectedVersion = v;
      v += 1;
    }
    op.dependsOnOperationId = previousPending;
    previousPending = op.opId;
  }
  next.nextVersion = v;
  return next;
}

function remoteHasSetLog(remote: RemoteSession, setLogId: string): boolean {
  return remote.exercises.some((exercise) =>
    exercise.sets.some((set) => set.setLogId === setLogId),
  );
}

function exerciseOf(op: SessionQueueOp): {
  sessionExerciseId?: string;
  workoutTemplateVersionExerciseId?: string;
} {
  return {
    sessionExerciseId: op.payload.workoutSessionExerciseId as string | undefined,
    workoutTemplateVersionExerciseId: op.payload.workoutTemplateVersionExerciseId as
      | string
      | undefined,
  };
}

function sameExercise(
  remote: RemoteSessionExercise,
  exercise: { sessionExerciseId?: string; workoutTemplateVersionExerciseId?: string },
): boolean {
  if (
    exercise.sessionExerciseId &&
    (remote.sessionExerciseId === exercise.sessionExerciseId ||
      remote.workoutTemplateVersionExerciseId === exercise.sessionExerciseId)
  ) {
    return true;
  }
  if (
    exercise.workoutTemplateVersionExerciseId &&
    (remote.workoutTemplateVersionExerciseId ===
      exercise.workoutTemplateVersionExerciseId ||
      remote.sessionExerciseId === exercise.workoutTemplateVersionExerciseId)
  ) {
    return true;
  }
  return false;
}

/** Compara a série da fila com a do servidor: null e ausente contam como iguais. */
export function sameSetData(op: SessionQueueOp, set: RemoteSessionSet): boolean {
  const reps = op.payload.repsCompleted ?? null;
  const loadKg = op.payload.loadKg ?? null;
  const loadUnit = (op.payload.loadUnit as string | undefined) ?? "KG";
  return (
    (set.repsCompleted ?? null) === reps &&
    (set.loadKg ?? null) === loadKg &&
    (set.loadUnit ?? "KG") === loadUnit
  );
}

type RemoteMatch = "same-set" | "same-number-other-data" | "none";

function findRemoteSet(remote: RemoteSession, op: SessionQueueOp): RemoteMatch {
  const setNumber = Number(op.payload.setNumber);
  const exercise = exerciseOf(op);
  let sameNumber = false;
  for (const item of remote.exercises) {
    if (!sameExercise(item, exercise)) continue;
    for (const set of item.sets) {
      if (set.setNumber !== setNumber) continue;
      if (set.setLogId === op.resourceId || sameSetData(op, set)) return "same-set";
      sameNumber = true;
    }
  }
  return sameNumber ? "same-number-other-data" : "none";
}

/** Só um envio por vez (no máximo uma chamada em andamento). */
let syncInFlight = false;
const syncIdleListeners = new Set<() => void>();

export function isSyncInFlight(): boolean {
  return syncInFlight;
}

/** Avisa quando o envio em andamento libera a trava (para retomar pedidos em busy). */
export function onSyncIdle(listener: () => void): () => void {
  syncIdleListeners.add(listener);
  return () => {
    syncIdleListeners.delete(listener);
  };
}

function notifySyncIdle(): void {
  for (const listener of [...syncIdleListeners]) {
    try {
      listener();
    } catch {
      // um ouvinte com erro não impede os outros
    }
  }
}

export type SyncOutcome =
  | {
      status: "synced";
      queue: SessionQueue;
      /** opIds que saíram da fila neste envio (aplicados/incorporados): não voltam na junção. */
      removedOpIds: string[];
      /** Ids de sessão anteriores quando a fila adotou a sessão aberta do servidor (12.1.1). */
      adoptedFrom: string[];
      /** Resultado do último envio desta rodada. */
      lastSend: SyncSendStatus;
      /** opIds do último lote efetivamente tentado (vazio se nada saiu). */
      attemptedOpIds: string[];
    }
  | { status: "busy" }
  | { status: "stopped" };

/** Guarda a chave da série aplicada sem repetir (Adendo 12.1.7). */
function rememberAppliedKey(queue: SessionQueue, key: string | undefined): void {
  if (!key) return;
  if (!queue.appliedSetKeys.includes(key)) queue.appliedSetKeys.push(key);
}

/**
 * Junta o resultado do envio com a fila mais nova da tela (12.1.3): operação concluída
 * durante o envio não pode sumir, e operação que saiu da fila (aplicada/incorporada)
 * não volta. A base é a fila informada pelo servidor (`synced`); as operações que só
 * existem na fila atual entram no fim e a cadeia é refeita a partir da versão real.
 */
export function mergeSyncedQueue(
  current: SessionQueue,
  synced: SessionQueue,
  removedOpIds: readonly string[] = [],
  retriedOpIds: readonly string[] = [],
): SessionQueue {
  const removed = new Set(removedOpIds);
  const retried = new Set(retriedOpIds);
  const merged = cloneQueue(synced);
  const pendingVersionOps = merged.ops.filter(
    (op) =>
      op.state === "pending" && (op.kind === "ADD_SET" || op.kind === "COMPLETE_SESSION"),
  ).length;
  const baseVersion = Math.max(0, merged.nextVersion - pendingVersionOps);
  let releasedRetry = false;
  for (const op of current.ops) {
    if (removed.has(op.opId)) continue;
    const existing = merged.ops.find((item) => item.opId === op.opId);
    if (existing) {
      // só o "Tentar de novo" feito durante o envio (op em retriedOpIds) vence o stuck
      // antigo; recusa nova do servidor (fora de retriedOpIds) continua stuck
      if (retried.has(op.opId) && existing.state === "stuck" && op.state === "pending") {
        existing.state = "pending";
        existing.code = null;
        existing.retriedEpoch = op.retriedEpoch;
        if (typeof op.retriedToken === "string") {
          existing.retriedToken = op.retriedToken;
        }
        releasedRetry = true;
      } else if (
        typeof op.retriedEpoch === "number" &&
        (existing.retriedEpoch ?? 0) < op.retriedEpoch
      ) {
        existing.retriedEpoch = op.retriedEpoch;
        if (typeof op.retriedToken === "string") {
          existing.retriedToken = op.retriedToken;
        }
      }
      continue;
    }
    merged.ops.push({ ...op, payload: { ...op.payload } });
  }
  merged.retryEpoch = Math.max(synced.retryEpoch ?? 0, current.retryEpoch ?? 0);
  const mergedRetryTokens = unionRetryTokens(
    [...(synced.retryTokens ?? []), ...synced.ops.map((op) => op.retriedToken)],
    [...(current.retryTokens ?? []), ...current.ops.map((op) => op.retriedToken)],
    merged.ops.map((op) => op.retriedToken),
  );
  if (
    mergedRetryTokens.length > 0 ||
    synced.retryTokens !== undefined ||
    current.retryTokens !== undefined
  ) {
    merged.retryTokens = mergedRetryTokens;
  }
  for (const key of current.appliedSetKeys ?? []) {
    if (!merged.appliedSetKeys.includes(key)) merged.appliedSetKeys.push(key);
  }
  if (current.closing) merged.closing = true;
  if (current.closeConfirmed) merged.closeConfirmed = true;
  // a recusa do lote inteiro vem do envio; a liberação ("Tentar de novo") vem da tela
  merged.sendBlocked = synced.sendBlocked ?? current.sendBlocked ?? null;
  if (
    releasedRetry &&
    synced.sendBlocked === "refused" &&
    current.sendBlocked !== "refused"
  ) {
    // a tela já tinha liberado a recusa antiga enquanto o envio terminava
    merged.sendBlocked = null;
  }
  if (merged.ops.length === synced.ops.length) {
    merged.nextVersion = Math.max(synced.nextVersion, baseVersion + pendingVersionOps);
    return merged;
  }
  return rechainFromVersion(merged, baseVersion);
}

/** Junta a fila guardada (fresca) com o estado em memória: o que já foi aplicado não volta. */
function mergeFromCurrent(
  current: SessionQueue,
  fresh: SessionQueue,
  removed: ReadonlySet<string>,
): SessionQueue {
  const next = cloneQueue(current);
  for (const op of fresh.ops) {
    if (removed.has(op.opId)) continue;
    const currentOp = next.ops.find((item) => item.opId === op.opId);
    if (currentOp) {
      // retryStuck tocado durante o envio (stuck → pending na fila guardada) não se perde
      if (
        currentOp.state === "stuck" &&
        op.state === "pending" &&
        (typeof op.retriedEpoch === "number" || typeof op.retriedToken === "string")
      ) {
        currentOp.state = "pending";
        currentOp.code = null;
        currentOp.retriedEpoch = op.retriedEpoch;
        if (typeof op.retriedToken === "string") {
          currentOp.retriedToken = op.retriedToken;
        }
      } else if (
        typeof op.retriedEpoch === "number" &&
        (currentOp.retriedEpoch ?? 0) < op.retriedEpoch
      ) {
        currentOp.retriedEpoch = op.retriedEpoch;
        if (typeof op.retriedToken === "string") {
          currentOp.retriedToken = op.retriedToken;
        }
      }
      continue;
    }
    next.ops.push({ ...op, payload: { ...op.payload } });
  }
  for (const key of fresh.appliedSetKeys ?? []) {
    if (!next.appliedSetKeys.includes(key)) next.appliedSetKeys.push(key);
  }
  next.retryEpoch = Math.max(next.retryEpoch ?? 0, fresh.retryEpoch ?? 0);
  const nextRetryTokens = unionRetryTokens(
    [...(next.retryTokens ?? []), ...current.ops.map((op) => op.retriedToken)],
    [...(fresh.retryTokens ?? []), ...fresh.ops.map((op) => op.retriedToken)],
    next.ops.map((op) => op.retriedToken),
  );
  if (
    nextRetryTokens.length > 0 ||
    next.retryTokens !== undefined ||
    fresh.retryTokens !== undefined
  ) {
    next.retryTokens = nextRetryTokens;
  }
  next.nextVersion = Math.max(next.nextVersion, fresh.nextVersion);
  if (fresh.closing) next.closing = true;
  if (fresh.closeConfirmed) next.closeConfirmed = true;
  return next;
}

/** COMPLETE_SESSION pendente sem nenhuma série pendente = sessão já encerrada: dá por feito. */
function treatCompleteAsDone(queue: SessionQueue) {
  const hasPendingSet = queue.ops.some(
    (op) => op.kind === "ADD_SET" && op.state === "pending",
  );
  if (hasPendingSet) return;
  queue.ops = queue.ops.filter(
    (op) => !(op.kind === "COMPLETE_SESSION" && op.state === "pending"),
  );
  queue.closing = true;
}

/**
 * Envia a fila até esvaziar ou ficar presa.
 * - `busy`: já há um envio em andamento — devolve "ocupado", quem chama NÃO grava nada.
 * - `synced`: fila nova para gravar (a gravação é de quem chama; antes de cada envio
 *   `io.saveQueue` grava, nunca reenvia sem gravar o que mudou).
 */
export async function syncQueue(input: SessionQueue, io: SyncIo): Promise<SyncOutcome> {
  if (syncInFlight) return { status: "busy" };
  syncInFlight = true;
  try {
    const result = await runSync(input, io);
    return result.stopped
      ? { status: "stopped" }
      : {
          status: "synced",
          queue: result.queue,
          removedOpIds: result.removedOpIds,
          adoptedFrom: result.adoptedFrom,
          lastSend: result.lastSend,
          attemptedOpIds: result.attemptedOpIds,
        };
  } finally {
    syncInFlight = false;
    notifySyncIdle();
  }
}

type RunSyncResult = {
  queue: SessionQueue;
  stopped: boolean;
  removedOpIds: string[];
  adoptedFrom: string[];
  lastSend: SyncSendStatus;
  attemptedOpIds: string[];
};

function normalizeSend(reply: SyncBatchResponse | SyncSendResult | null): SyncSendResult {
  if (reply === null) return { status: "retry" };
  if ("results" in reply) return { status: "ok", results: reply.results };
  return reply;
}

async function runSync(input: SessionQueue, io: SyncIo): Promise<RunSyncResult> {
  const maxAttempts = io.maxConflictAttempts ?? 3;
  let queue = cloneQueue(input);
  const removed = new Set<string>();
  const adoptedFrom: string[] = [];
  let guard = 0;
  let lastSend: SyncSendStatus = queue.sendBlocked === "refused" ? "refused" : "ok";
  let attemptedOpIds: string[] = [];

  // Depois de TODA espera de rede: relê a fila guardada e junta. "stop" = parar na hora,
  // sem gravar (fila relida é de outro aluno, de outra sessão que não a adotada, ou sumiu).
  const reload = async (): Promise<"ok" | "stop"> => {
    if (!io.readQueue) return "ok";
    const fresh = await io.readQueue(queue.studentId, queue.sessionId);
    if (!fresh) return "stop";
    if (fresh.studentId !== queue.studentId || fresh.sessionId !== queue.sessionId) {
      return "stop";
    }
    queue = mergeFromCurrent(queue, fresh, removed);
    return "ok";
  };

  // grava antes de enviar/adotar; `false` = não gravou, e então nada sai para o servidor
  // (sem async: gravação síncrona não adiciona ticks antes do envio)
  const saved = (previousSessionId: string | null = null): boolean | Promise<boolean> => {
    if (!io.saveQueue) return true;
    const result = io.saveQueue(queue, previousSessionId);
    return result instanceof Promise
      ? result.then((value) => value !== false)
      : result !== false;
  };

  const stop = (stopped: boolean): RunSyncResult => ({
    queue,
    stopped,
    removedOpIds: [...removed],
    adoptedFrom,
    lastSend,
    attemptedOpIds: [...attemptedOpIds],
  });

  const drop = (opId: string) => {
    removeOp(queue, opId);
    removed.add(opId);
  };

  // lote inteiro já recusado (4xx): não reenvia sozinho até "Tentar de novo"
  if (queue.sendBlocked !== "refused") {
    while (guard < 20) {
      guard += 1;
      const prefix = pendingPrefix(queue);
      if (prefix.length === 0) break;

      if (!(await saved())) return stop(true);
      const prefixIds = new Set(prefix.map((op) => op.opId));
      attemptedOpIds = [...prefixIds];
      const envelope = prefix.map((op) => ({ ...op, payload: { ...op.payload } }));
      const reply = normalizeSend(await io.sendBatch(io.newId(), envelope));

      if ((await reload()) === "stop") return stop(true);
      for (const op of queue.ops) {
        if (prefixIds.has(op.opId)) op.sent = true;
      }
      if (reply.status !== "ok") {
        lastSend = reply.status;
        if (reply.status === "refused") {
          // lote inteiro recusado: para de repetir sozinho e grava a recusa
          queue.sendBlocked = "refused";
          if (!(await saved())) return stop(true);
        }
        break;
      }
      lastSend = "ok";
      const response = reply;

      // marca quem teve resposta ANTES de processar (a cadeia refeita no meio da rodada
      // não pode achar que as operações seguintes do mesmo lote ficaram sem resposta)
      const answeredIds = new Set(
        response.results
          .map((item) => item.operationId)
          .filter((operationId) => prefixIds.has(operationId)),
      );
      for (const op of queue.ops) {
        if (answeredIds.has(op.opId)) op.answered = true;
      }

      let recognized = 0;
      let appliedAny = false;
      let needsVersionReconcile = false;
      let rejectedId: string | null = null;
      let payloadId: string | null = null;
      let openId: string | null = null;

      for (const item of response.results) {
        const op = queue.ops.find((candidate) => candidate.opId === item.operationId);
        if (!op || !prefixIds.has(op.opId)) continue;
        recognized += 1;
        if (item.status === "applied" || item.status === "replayed") {
          appliedAny = true;
          if (op.kind === "ADD_SET" && op.dedupeKey) {
            rememberAppliedKey(queue, op.dedupeKey);
          }
          drop(op.opId);
          if (op.kind === "CREATE_SESSION") {
            queue.serverSessionId = op.resourceId;
            const canonical = item.canonicalVersion ?? 1;
            if (canonical !== queue.nextVersion) {
              queue = rechainFromVersion(queue, canonical);
            }
          }
          continue;
        }
        if (item.code === "INVALID_SESSION_TRANSITION") {
          if (op.kind === "COMPLETE_SESSION") {
            needsVersionReconcile = true;
            continue;
          }
          // sessão encerrada ou cancelada em outro aparelho: série guardada como SESSION_CLOSED
          op.state = "stuck";
          op.code = "SESSION_CLOSED";
          continue;
        }
        if (
          item.status === "blocked" ||
          (item.status === "conflict" && item.code === "VERSION_CONFLICT")
        ) {
          needsVersionReconcile = true;
          continue;
        }
        if (item.status === "conflict" && item.code === "OPERATION_PAYLOAD_CONFLICT") {
          payloadId = payloadId ?? op.opId;
          continue;
        }
        if (
          item.status === "conflict" &&
          item.code === "OPEN_SESSION_ALREADY_EXISTS" &&
          op.kind === "CREATE_SESSION"
        ) {
          openId = openId ?? op.opId;
          continue;
        }
        op.state = "stuck";
        op.code = item.code ?? item.status;
        rejectedId = rejectedId ?? op.opId;
      }

      if (recognized === 0) break; // resposta sem item reconhecido: para a rodada, tenta depois
      if (appliedAny) {
        queue.conflictAttempts = 0;
        queue.sendBlocked = null;
      }

      // 12.1.6: operação do lote sem resposta fica pending e espera o próximo gatilho;
      // não é reenviada na mesma rodada.
      const hasUnanswered = queue.ops.some(
        (op) => prefixIds.has(op.opId) && op.state === "pending" && !op.answered,
      );

      // Grava o resultado do lote ANTES de qualquer nova espera: a releitura da fila
      // depois de readActiveSession não pode ver a cópia velha (operação ainda pending)
      // e devolver para pending uma operação que acabou de ser recusada/refeita.
      if (!(await saved())) return stop(true);

      if (openId) {
        const lookup = await io.readActiveSession();
        if ((await reload()) === "stop") return stop(true);
        const openOp = queue.ops.find((op) => op.opId === openId);
        if (!openOp) {
          if (hasUnanswered) break;
          continue;
        }
        if (lookup.status === "failed") break; // queda de rede: pending tenta depois
        if (lookup.status !== "found") break;
        const remote = lookup.session;
        const sameWorkout =
          remote.workoutAssignmentId === queue.assignmentId &&
          remote.trainingPlanVersionItemId === queue.planItemId;
        if (!sameWorkout) {
          // outro treino: guarda tudo e mostra a sessão aberta; nada é cancelado/encerrado
          openOp.state = "stuck";
          openOp.code = "OPEN_SESSION_ALREADY_EXISTS";
          break;
        }
        const previousSessionId = queue.sessionId;
        if (previousSessionId !== remote.sessionId) adoptedFrom.push(previousSessionId);
        drop(openOp.opId);
        queue.serverSessionId = remote.sessionId;
        queue.sessionId = remote.sessionId;
        queue.ops = queue.ops.filter((op) => {
          if (op.kind !== "ADD_SET") return true;
          const match = findRemoteSet(remote, op);
          if (match === "same-set") {
            if (op.dedupeKey) rememberAppliedKey(queue, op.dedupeKey);
            removed.add(op.opId);
            return false; // mesma série já feita: sai da fila
          }
          return true; // inclusive mesmo número com dados diferentes: fica guardada
        });
        for (const op of queue.ops) {
          if (op.kind === "ADD_SET") {
            op.payload.workoutSessionId = remote.sessionId;
          } else if (op.kind === "COMPLETE_SESSION") {
            op.resourceId = remote.sessionId;
            delete op.payload.workoutSessionId;
          }
        }
        queue = rechainFromVersion(queue, remote.version);
        if (previousSessionId !== queue.sessionId) {
          // fila adotou a sessão do servidor: grava no id novo levando o id anterior
          // (lista, chave antiga e texto da tela) — 12.1.1
          if (!(await saved(previousSessionId))) return stop(true);
        }
        if (hasUnanswered) break;
        continue;
      }

      if (payloadId) {
        const lookup = await io.readActiveSession();
        if ((await reload()) === "stop") return stop(true);
        const payloadOp = queue.ops.find((op) => op.opId === payloadId);
        if (!payloadOp) {
          if (hasUnanswered) break;
          continue;
        }
        if (lookup.status === "failed") break; // queda de rede: pending tenta depois
        const entered =
          lookup.status === "found" &&
          remoteHasSetLog(lookup.session, payloadOp.resourceId);
        if (entered) {
          rememberAppliedKey(queue, payloadOp.dedupeKey);
          drop(payloadOp.opId);
          if (hasUnanswered) break;
          continue;
        }
        payloadOp.state = "stuck";
        payloadOp.code = "OPERATION_PAYLOAD_CONFLICT";
        if (hasUnanswered) break;
        continue;
      }

      if (needsVersionReconcile || rejectedId) {
        // se quem falhou foi o início da sessão, nada segue e tudo fica guardado
        const rejectedOp = rejectedId
          ? queue.ops.find((op) => op.opId === rejectedId)
          : null;
        if (rejectedOp && rejectedOp.kind === "CREATE_SESSION") break;
        const lookup = await io.readActiveSession();
        if ((await reload()) === "stop") return stop(true);
        if (lookup.status === "failed") break; // queda de rede: pending tenta depois
        if (lookup.status === "none") {
          // não há sessão aberta: se o CREATE já tinha sido aplicado, ela foi encerrada ou
          // cancelada em outro aparelho → séries guardadas como SESSION_CLOSED
          if (queue.serverSessionId !== null) {
            for (const op of queue.ops) {
              if (op.state === "pending" && op.kind === "ADD_SET") {
                op.state = "stuck";
                op.code = "SESSION_CLOSED";
              }
            }
            treatCompleteAsDone(queue);
          }
          break;
        }
        const expectedId = queue.serverSessionId ?? queue.sessionId;
        if (lookup.session.sessionId !== expectedId) {
          // sessão aberta é OUTRA: a nossa não está mais aberta → séries guardadas como
          // SESSION_CLOSED (visível como não aceita). Não cancela nem encerra a outra.
          if (queue.serverSessionId !== null) {
            for (const op of queue.ops) {
              if (op.state === "pending" && op.kind === "ADD_SET") {
                op.state = "stuck";
                op.code = "SESSION_CLOSED";
              }
            }
            treatCompleteAsDone(queue);
          }
          break;
        }
        queue = rechainFromVersion(queue, lookup.session.version);
        if (needsVersionReconcile) {
          queue.conflictAttempts += 1;
          if (queue.conflictAttempts > maxAttempts) {
            markFirstPendingStuck(queue, "CONFLICT_LIMIT");
            break;
          }
        }
        // a gravação da fila refeita acontece no topo da próxima volta, antes do envio
      }

      if (hasUnanswered) break;
    }
  }
  return stop(false);
}

export type ParseQueueResult =
  | { status: "empty" }
  | { status: "invalid" }
  | { status: "ok"; queue: SessionQueue };

/**
 * Lê a fila guardada. Fila ausente/vazia → `empty`; JSON quebrado ou formato
 * desconhecido → `invalid` (quem chama NÃO pode apagar nem sobrescrever o arquivo).
 */
export function parseStoredQueue(raw: string | null | undefined): ParseQueueResult {
  if (raw === null || raw === undefined || raw.trim() === "") return { status: "empty" };
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { status: "invalid" };
  }
  if (typeof value !== "object" || value === null) return { status: "invalid" };
  const item = value as Record<string, unknown>;
  const okBase =
    item.version === 1 &&
    typeof item.studentId === "string" &&
    typeof item.sessionId === "string" &&
    typeof item.assignmentId === "string" &&
    typeof item.planItemId === "string" &&
    typeof item.scheduledDate === "string" &&
    typeof item.nextVersion === "number" &&
    (item.serverSessionId === null || typeof item.serverSessionId === "string") &&
    typeof item.conflictAttempts === "number" &&
    (item.closeConfirmed === undefined || typeof item.closeConfirmed === "boolean") &&
    (item.sendBlocked === undefined ||
      item.sendBlocked === null ||
      item.sendBlocked === "refused") &&
    Array.isArray(item.ops);
  if (!okBase) return { status: "invalid" };
  // opId repetido: cópias idênticas ficam numa só; mesmo opId com conteúdo diferente
  // não é escolhido em silêncio — a fila vira inválida (e não é sobrescrita).
  const seenOpIds = new Map<string, string>();
  const uniqueOps: SessionQueueOp[] = [];
  for (const rawOp of item.ops as unknown[]) {
    if (typeof rawOp !== "object" || rawOp === null) return { status: "invalid" };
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
    if (!okOp) return { status: "invalid" };
    const fingerprint = JSON.stringify(rawOp);
    const previous = seenOpIds.get(op.opId as string);
    if (previous !== undefined) {
      if (previous !== fingerprint) return { status: "invalid" };
      continue;
    }
    seenOpIds.set(op.opId as string, fingerprint);
    uniqueOps.push(rawOp as SessionQueueOp);
  }
  const queue = item as unknown as SessionQueue;
  return {
    status: "ok",
    queue: {
      ...queue,
      ops: uniqueOps,
      appliedSetKeys: Array.isArray(queue.appliedSetKeys)
        ? [
            ...new Set(
              queue.appliedSetKeys.filter(
                (key): key is string => typeof key === "string",
              ),
            ),
          ]
        : [],
      closing: queue.closing === true,
      closeConfirmed: queue.closeConfirmed === true,
      sendBlocked: queue.sendBlocked === "refused" ? "refused" : null,
    },
  };
}

export function serializeQueue(queue: SessionQueue): string {
  return JSON.stringify(queue);
}

/** A fila guardada é de outro aluno? (sair da conta e entrar com outra nunca envia a dele) */
export function queueBelongsTo(queue: SessionQueue, studentId: string): boolean {
  return queue.studentId === studentId;
}
