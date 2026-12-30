import type { ActiveSessionLookup } from "./workout-session-queue";
import {
  parseStoredQueue,
  type SessionQueue,
  serializeQueue,
} from "./workout-session-queue";

/**
 * Armazenamento da fila do treino em andamento no aparelho (Etapa 4 + Adendo 6).
 * - Uma chave por aluno + sessão e uma lista de sessões por aluno (reabrir offline).
 * - Ordem: fila nova → lista com a sessão nova → só então apaga a chave antiga.
 *   Na saída (ops vazio E closing): tira da lista e depois apaga a fila.
 * - Fila guardada inválida/falha NÃO é sobrescrita; lista ilegível NÃO é sobrescrita.
 * - Gravações em sequência, uma de cada vez.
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

export function queueStorageKey(studentId: string, sessionId: string): string {
  return `nodusfit.treino.fila.v1.${studentId}.${sessionId}`;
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
  problems: Array<{ sessionId: string; status: "invalid" | "failed" }>;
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
    else if (read.status === "invalid" || read.status === "failed") {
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

let writeChain: Promise<boolean> = Promise.resolve(true);

/**
 * Grava a fila (uma de cada vez, em sequência).
 * Devolve `true` se gravou a fila e a lista; `false` se não gravou (fila guardada
 * inválida ou falha de leitura) ou se gravou a fila mas a lista estava ilegível
 * (não foi tocada).
 */
export function writeStoredQueue(
  store: KeyValueStore,
  queue: SessionQueue,
  previousSessionId?: string | null,
): Promise<boolean> {
  const run = async (): Promise<boolean> => {
    const existing = await readStoredQueue(store, queue.studentId, queue.sessionId);
    if (existing.status === "invalid" || existing.status === "failed") return false;
    const list = await listStoredSessions(store, queue.studentId);
    const listReadable = list.status === "ok" || list.status === "empty";
    const ids = new Set(list.status === "ok" ? list.sessionIds : []);
    const key = queueStorageKey(queue.studentId, queue.sessionId);
    const oldKey =
      previousSessionId && previousSessionId !== queue.sessionId
        ? queueStorageKey(queue.studentId, previousSessionId)
        : null;
    const emptied = queue.ops.length === 0 && queue.closing;

    if (emptied) {
      // saída: tira da lista primeiro, depois apaga a fila guardada
      if (listReadable) {
        ids.delete(queue.sessionId);
        if (previousSessionId) ids.delete(previousSessionId);
        await store.setItem(
          studentSessionsKey(queue.studentId),
          JSON.stringify([...ids]),
        );
      }
      await store.removeItem?.(key);
      if (oldKey && store.removeItem) await store.removeItem(oldKey);
      return listReadable;
    }

    // 1) fila nova
    await store.setItem(key, serializeQueue(queue));
    // 2) lista com a sessão nova (ilegível não é sobrescrita)
    let listOk = true;
    if (listReadable) {
      if (previousSessionId && previousSessionId !== queue.sessionId) {
        ids.delete(previousSessionId);
      }
      ids.add(queue.sessionId);
      await store.setItem(studentSessionsKey(queue.studentId), JSON.stringify([...ids]));
    } else {
      listOk = false;
    }
    // 3) só então apaga a chave antiga
    if (oldKey && store.removeItem) await store.removeItem(oldKey);
    return listOk;
  };
  const next = writeChain.then(run, run);
  writeChain = next.then(
    (value) => value,
    () => false,
  );
  return next;
}

/**
 * Treino encerrado ou cancelado em outro aparelho: com a confirmação do servidor e a
 * fila sem nenhuma operação, sai da lista e a fila guardada é apagada. Se tiver
 * operação guardada, fica. Falha de rede não conta como confirmação.
 */
export async function forgetClosedSession(
  store: KeyValueStore,
  studentId: string,
  sessionId: string,
  lookup: ActiveSessionLookup,
): Promise<boolean> {
  if (!serverConfirmedClosed(lookup, sessionId)) return false;
  const read = await readStoredQueue(store, studentId, sessionId);
  if (read.status !== "ok") return false;
  if (read.queue.ops.length > 0) return false;
  return writeStoredQueue(store, { ...read.queue, closing: true, ops: [] });
}
