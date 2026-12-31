import type { ActiveSessionLookup } from "./workout-session-queue";
import {
  parseStoredQueue,
  type SessionQueue,
  type SessionQueueOp,
  serializeQueue,
} from "./workout-session-queue";

/**
 * Armazenamento da fila do treino em andamento no aparelho (Etapa 4 + Adendos 5, 6 e 7).
 * - Uma chave por aluno + sessão e uma lista de sessões por aluno (reabrir offline).
 * - Ordem: fila nova → lista com a sessão nova → só então apaga a chave antiga.
 *   Na saída (ops vazio E closing): tira da lista e depois apaga a fila.
 * - Fila guardada inválida/falha NÃO é sobrescrita; lista ilegível NÃO é sobrescrita.
 * - Tudo (gravar, sair, esquecer sessão fechada) passa pela MESMA sequência.
 */

export type KeyValueStore = {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
  removeItem?(key: string): void | Promise<void>;
};

export type StoredQueueRead =
  | { status: "empty" }
  | { status: "invalid" }
  | { status: "failed" }
  | { status: "ok"; queue: SessionQueue };

/** Resultado de gravar: gravou tudo; gravou a fila mas a lista estava ilegível; não gravou. */
export type StoreWriteResult = "saved" | "savedListUnreadable" | "notSaved";

export function queueStorageKey(studentId: string, sessionId: string): string {
  return `nodusfit.treino.fila.v1.${studentId}.${sessionId}`;
}

/** Tombstone de sessão encerrada/apagada: snapshot antigo não ressuscita a fila. */
export function sessionClosedKey(studentId: string, sessionId: string): string {
  return `${queueStorageKey(studentId, sessionId)}.closed`;
}

export async function readStoredQueue(
  store: KeyValueStore,
  studentId: string,
  sessionId: string,
): Promise<StoredQueueRead> {
  let raw: string | null;
  try {
    raw = await store.getItem(queueStorageKey(studentId, sessionId));
  } catch {
    return { status: "failed" };
  }
  return parseStoredQueue(raw);
}

/** Lista de sessões (ids) guardadas por aluno — para reabrir sem internet. */
export function studentSessionsKey(studentId: string): string {
  return `nodusfit.treino.fila.v1.${studentId}.sessions`;
}

export type StoredSessionsRead =
  | { status: "empty" }
  | { status: "invalid" }
  | { status: "failed" }
  | { status: "ok"; sessionIds: string[] };

export async function listStoredSessions(
  store: KeyValueStore,
  studentId: string,
): Promise<StoredSessionsRead> {
  let raw: string | null;
  try {
    raw = await store.getItem(studentSessionsKey(studentId));
  } catch {
    return { status: "failed" };
  }
  if (raw === null || raw.trim() === "") return { status: "empty" };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.every((id) => typeof id === "string")) {
      return { status: "invalid" };
    }
    return { status: "ok", sessionIds: parsed as string[] };
  } catch {
    return { status: "invalid" };
  }
}

export type StoredQueuesListing = {
  listStatus: "ok" | "empty" | "invalid" | "failed";
  queues: SessionQueue[];
  /** Sessões da lista que não puderam ser lidas (para a tela não dizer "não há treino"). */
  problems: Array<{ sessionId: string; status: "invalid" | "failed" | "empty" }>;
};

/** Filas guardadas do aluno, dizendo também o que não pôde ser lido. */
export async function listStoredQueues(
  store: KeyValueStore,
  studentId: string,
): Promise<StoredQueuesListing> {
  const list = await listStoredSessions(store, studentId);
  if (list.status !== "ok") return { listStatus: list.status, queues: [], problems: [] };
  const queues: SessionQueue[] = [];
  const problems: StoredQueuesListing["problems"] = [];
  for (const sessionId of list.sessionIds) {
    const read = await readStoredQueue(store, studentId, sessionId);
    if (read.status === "ok") queues.push(read.queue);
    else if (
      read.status === "invalid" ||
      read.status === "failed" ||
      read.status === "empty"
    ) {
      // sessão na lista que volta vazia também não some em silêncio
      problems.push({ sessionId, status: read.status });
    }
  }
  return { listStatus: "ok", queues, problems };
}

/** O servidor confirmou que a sessão não está mais aberta? (falha de rede não confirma.) */
export function serverConfirmedClosed(
  lookup: ActiveSessionLookup,
  sessionId: string,
): boolean {
  if (lookup.status === "none") return true;
  if (lookup.status === "found") return lookup.session.sessionId !== sessionId;
  return false;
}

let writeChain: Promise<unknown> = Promise.resolve();

/** Toda gravação/saída/remoção passa por aqui, uma de cada vez, sem derrubar as seguintes. */
function enqueue<T>(task: () => Promise<T>, fallback: T): Promise<T> {
  const run = (): Promise<T> => {
    try {
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.locks?.request === "function"
      ) {
        // trava entre abas quando o navegador suporta Web Locks; sem suporte, fallback local
        return navigator.locks.request("nodusfit-treino-fila", () =>
          task(),
        ) as Promise<T>;
      }
    } catch {
      // cai no fallback local
    }
    return task();
  };
  const next = writeChain.then(run, run);
  writeChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next.catch(() => fallback);
}

/**
 * Junta o snapshot recebido com a fila atual dentro do lock (duas abas não se sobrescrevem):
 * operações desconhecidas do snapshot são preservadas; retry (stuck→pending) vence;
 * recusa nova do servidor (pending→stuck) também vence.
 */
function mergeStoredQueue(existing: SessionQueue, incoming: SessionQueue): SessionQueue {
  const existingEpoch = existing.retryEpoch ?? 0;
  const incomingEpoch = incoming.retryEpoch ?? 0;
  const existingTokens = new Set<string>(existing.retryTokens ?? []);
  for (const op of existing.ops) {
    if (typeof op.retriedToken === "string" && op.retriedToken) {
      existingTokens.add(op.retriedToken);
    }
  }
  const incomingTokens = new Set<string>(incoming.retryTokens ?? []);
  for (const op of incoming.ops) {
    if (typeof op.retriedToken === "string" && op.retriedToken) {
      incomingTokens.add(op.retriedToken);
    }
  }
  const isNewRetryToken = (token: string | undefined) =>
    typeof token === "string" && token.length > 0 && !existingTokens.has(token);
  const incomingOps = new Map(incoming.ops.map((op) => [op.opId, op]));
  const appliedKeys = new Set([
    ...(existing.appliedSetKeys ?? []),
    ...(incoming.appliedSetKeys ?? []),
  ]);
  const incomingHasComplete = incoming.ops.some((op) => op.kind === "COMPLETE_SESSION");
  const merged: SessionQueue = {
    ...existing,
    appliedSetKeys: [...appliedKeys],
    ops: [],
  };
  const isAppliedAdd = (op: SessionQueueOp) =>
    op.kind === "ADD_SET" &&
    Boolean(op.dedupeKey) &&
    appliedKeys.has(op.dedupeKey as string);
  // o que a fila atual tem e o snapshot não conhece: removido de propósito (já aplicado/
  // incorporado/decidido no snapshot) OU operação nova de outra aba (preservar)
  for (const op of existing.ops) {
    if (isAppliedAdd(op)) continue;
    if (incomingOps.has(op.opId)) {
      merged.ops.push({ ...op, payload: { ...op.payload } });
      continue;
    }
    if (
      op.kind === "CREATE_SESSION" &&
      (incoming.serverSessionId !== null || incoming.closing)
    ) {
      continue;
    }
    if (op.kind === "COMPLETE_SESSION" && incoming.closing && !incomingHasComplete) {
      continue;
    }
    merged.ops.push({ ...op, payload: { ...op.payload } });
  }
  for (const op of incoming.ops) {
    if (isAppliedAdd(op)) continue;
    const current = merged.ops.find((item) => item.opId === op.opId);
    if (current) {
      if (current.state === "stuck" && op.state === "pending") {
        // só libera com intenção de retry única ainda não consumida (ou época legada)
        const newToken = isNewRetryToken(op.retriedToken);
        const legacyRetry =
          !op.retriedToken &&
          typeof op.retriedEpoch === "number" &&
          op.retriedEpoch > existingEpoch;
        if (newToken || legacyRetry) {
          current.state = "pending";
          current.code = null;
          current.retriedEpoch = op.retriedEpoch;
          if (typeof op.retriedToken === "string") {
            current.retriedToken = op.retriedToken;
          }
        }
      } else if (current.state === "pending" && op.state === "stuck") {
        // recusa nova só vence se for descendente do retry atual (mesmo token/época)
        const currentToken = current.retriedToken;
        const refusalAllowed =
          typeof currentToken === "string" && currentToken
            ? op.retriedToken === currentToken ||
              (!op.retriedToken && incomingTokens.has(currentToken))
            : (current.retriedEpoch ?? 0) <= incomingEpoch;
        if (refusalAllowed) {
          current.state = "stuck";
          current.code = op.code;
          if (typeof op.retriedToken === "string") {
            current.retriedToken = op.retriedToken;
          }
        }
      }
      if (
        typeof op.retriedEpoch === "number" &&
        (current.retriedEpoch ?? 0) < op.retriedEpoch
      ) {
        current.retriedEpoch = op.retriedEpoch;
        if (typeof op.retriedToken === "string") {
          current.retriedToken = op.retriedToken;
        }
      } else if (
        !current.retriedToken &&
        current.state === "pending" &&
        typeof op.retriedToken === "string"
      ) {
        current.retriedToken = op.retriedToken;
      }
      continue;
    }
    if (existing.closing) continue;
    merged.ops.push({ ...op, payload: { ...op.payload } });
  }
  merged.closing = existing.closing || incoming.closing;
  merged.closeConfirmed = existing.closeConfirmed || incoming.closeConfirmed;
  merged.nextVersion = Math.max(existing.nextVersion, incoming.nextVersion);
  merged.serverSessionId = incoming.serverSessionId ?? existing.serverSessionId;
  const nextRetryEpoch = Math.max(
    existingEpoch,
    incomingEpoch,
    ...merged.ops.map((op) => op.retriedEpoch ?? 0),
  );
  if (
    nextRetryEpoch > 0 ||
    existing.retryEpoch !== undefined ||
    incoming.retryEpoch !== undefined
  ) {
    merged.retryEpoch = nextRetryEpoch;
  } else {
    delete merged.retryEpoch;
  }
  const mergedTokens = new Set<string>([...existingTokens, ...incomingTokens]);
  for (const op of merged.ops) {
    if (typeof op.retriedToken === "string" && op.retriedToken) {
      mergedTokens.add(op.retriedToken);
    }
  }
  if (
    mergedTokens.size > 0 ||
    existing.retryTokens !== undefined ||
    incoming.retryTokens !== undefined
  ) {
    merged.retryTokens = [...mergedTokens];
  } else {
    delete merged.retryTokens;
  }
  merged.conflictAttempts = Math.max(
    existing.conflictAttempts,
    incoming.conflictAttempts,
  );
  const incomingIsDescendant = [...existingTokens].every((token) =>
    incomingTokens.has(token),
  );
  const explicitNewRetry = [...incomingTokens].some(
    (token) => !existingTokens.has(token),
  );
  const hasRetryTokens = existingTokens.size > 0 || incomingTokens.size > 0;
  // com tokens presentes, recusa só vale se for descendente dos retries já registrados
  // (epoch igual com token antigo não reativa); sem tokens (fila legada), cai na época
  if (incoming.sendBlocked === "refused") {
    merged.sendBlocked = hasRetryTokens
      ? incomingIsDescendant
        ? "refused"
        : (existing.sendBlocked ?? null)
      : incomingEpoch >= existingEpoch
        ? "refused"
        : (existing.sendBlocked ?? null);
  } else if (existing.sendBlocked === "refused") {
    merged.sendBlocked = hasRetryTokens
      ? explicitNewRetry
        ? null
        : "refused"
      : incomingEpoch > existingEpoch
        ? null
        : "refused";
  } else {
    merged.sendBlocked = null;
  }
  return merged;
}

async function writeQueueTask(
  store: KeyValueStore,
  queue: SessionQueue,
  previousSessionId?: string | null,
): Promise<StoreWriteResult> {
  try {
    const existing = await readStoredQueue(store, queue.studentId, queue.sessionId);
    if (existing.status === "invalid" || existing.status === "failed") return "notSaved";
    const closedKey = sessionClosedKey(queue.studentId, queue.sessionId);
    const incomingEmptiedForCheck = queue.ops.length === 0 && queue.closing;
    if (existing.status === "empty") {
      const closed = await store.getItem(closedKey);
      if (closed !== null && closed !== undefined) {
        // já encerrada/apagada: limpeza idempotente ok; snapshot antigo NÃO ressuscita
        return incomingEmptiedForCheck ? "saved" : "notSaved";
      }
    }
    // a fila atual é sempre mesclada quando existe (inclusive contra fechamento vazio)
    const target =
      existing.status === "ok" ? mergeStoredQueue(existing.queue, queue) : queue;
    const list = await listStoredSessions(store, target.studentId);
    const listReadable = list.status === "ok" || list.status === "empty";
    const ids = new Set(list.status === "ok" ? list.sessionIds : []);
    const key = queueStorageKey(target.studentId, target.sessionId);
    const oldKey =
      previousSessionId && previousSessionId !== target.sessionId
        ? queueStorageKey(target.studentId, previousSessionId)
        : null;
    const emptied = target.ops.length === 0 && target.closing;

    if (emptied) {
      // saída: tira da lista primeiro, depois apaga a fila guardada
      if (listReadable) {
        ids.delete(target.sessionId);
        if (previousSessionId) ids.delete(previousSessionId);
        await store.setItem(
          studentSessionsKey(target.studentId),
          JSON.stringify([...ids]),
        );
      }
      await store.setItem(closedKey, "1");
      await store.removeItem?.(key);
      if (listReadable && oldKey && store.removeItem) {
        await store.setItem(
          sessionClosedKey(target.studentId, previousSessionId as string),
          "1",
        );
        await store.removeItem(oldKey);
      }
      return listReadable ? "saved" : "savedListUnreadable";
    }

    // 1) fila nova (já mesclada com a atual dentro do lock)
    await store.setItem(key, serializeQueue(target));
    // 2) lista com a sessão nova (ilegível não é sobrescrita)
    let listOk = true;
    if (listReadable) {
      if (previousSessionId && previousSessionId !== target.sessionId) {
        ids.delete(previousSessionId);
      }
      ids.add(target.sessionId);
      await store.setItem(studentSessionsKey(target.studentId), JSON.stringify([...ids]));
    } else {
      listOk = false;
    }
    // 3) só então apaga a chave antiga — e só com a lista legível (sem lista, as duas ficam)
    if (listOk && oldKey && store.removeItem) {
      await store.setItem(
        sessionClosedKey(target.studentId, previousSessionId as string),
        "1",
      );
      await store.removeItem(oldKey);
    }
    return listOk ? "saved" : "savedListUnreadable";
  } catch {
    // O erro pode acontecer DEPOIS de a fila (e o índice, no App) já estar gravada —
    // ao apagar as sobras ou gravar a lista. Por isso notSaved NÃO é "nada gravado": a
    // tela nunca diz "Série guardada" nesse caso e só repete a gravação da MESMA fila
    // (mesmo opId e SetLogId), nunca cria outra série. Sem exceção solta e sem travar as
    // gravações seguintes.
    return "notSaved";
  }
}

/**
 * Grava a fila (uma de cada vez, em sequência) e devolve o que aconteceu:
 * `saved` (fila e lista), `savedListUnreadable` (fila gravada, lista ilegível e intocada)
 * ou `notSaved` (a gravação não terminou: fila guardada inválida, falha de leitura ou erro ao gravar —
 * que pode vir depois de a fila já estar gravada; a tela só repete a gravação da MESMA fila).
 */
export function writeStoredQueue(
  store: KeyValueStore,
  queue: SessionQueue,
  previousSessionId?: string | null,
): Promise<StoreWriteResult> {
  return enqueue(() => writeQueueTask(store, queue, previousSessionId), "notSaved");
}

/**
 * Treino encerrado ou cancelado em outro aparelho: com a confirmação do servidor e a
 * fila sem nenhuma operação, sai da lista e a fila guardada é apagada. Se tiver
 * operação guardada, fica. Falha de rede não conta como confirmação.
 * A leitura e a decisão acontecem DENTRO da sequência de gravação (uma série gravada
 * no meio não é apagada).
 */
export function forgetClosedSession(
  store: KeyValueStore,
  studentId: string,
  sessionId: string,
  lookup: ActiveSessionLookup,
): Promise<StoreWriteResult> {
  return enqueue(async (): Promise<StoreWriteResult> => {
    if (!serverConfirmedClosed(lookup, sessionId)) return "notSaved";
    const read = await readStoredQueue(store, studentId, sessionId);
    if (read.status !== "ok") return "notSaved";
    if (read.queue.ops.length > 0) return "notSaved";
    return writeQueueTask(store, { ...read.queue, closing: true, ops: [] });
  }, "notSaved");
}
