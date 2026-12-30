import {
  parseStoredQueue,
  type SessionQueue,
  serializeQueue,
} from "./workout-session-queue";

/**
 * Armazenamento da fila do treino em andamento no aparelho (Etapa 4).
 * - Uma chave por aluno + sessão: quando a fila adota uma sessão aberta (sessionId
 *   muda), a gravação vai para a chave nova e a antiga é removida (sem órfã nem duplicada).
 * - Gravações em sequência, uma de cada vez.
 * - Fila inválida NÃO é apagada nem sobrescrita: quem lê recebe `invalid` e não grava.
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

/** Filas guardadas do aluno (para reabrir offline e para enviar pendências antigas). */
export async function listStoredQueues(
  store: KeyValueStore,
  studentId: string,
): Promise<SessionQueue[]> {
  const list = await listStoredSessions(store, studentId);
  if (list.status !== "ok") return [];
  const queues: SessionQueue[] = [];
  for (const sessionId of list.sessionIds) {
    const read = await readStoredQueue(store, studentId, sessionId);
    if (read.status === "ok") queues.push(read.queue);
  }
  return queues;
}

let writeChain: Promise<void> = Promise.resolve();

async function readSessionIds(
  store: KeyValueStore,
  studentId: string,
): Promise<string[]> {
  const list = await listStoredSessions(store, studentId);
  return list.status === "ok" ? list.sessionIds : [];
}

/**
 * Grava a fila (uma de cada vez, em sequência) e atualiza a lista de sessões do aluno:
 * entra ao gravar, sai ao adotar outra sessão e ao esvaziar. Se a sessão adotada mudar o
 * `sessionId` (previousSessionId diferente), grava a nova e remove a chave antiga.
 */
export function writeStoredQueue(
  store: KeyValueStore,
  queue: SessionQueue,
  previousSessionId?: string | null,
): Promise<void> {
  const value = serializeQueue(queue);
  const key = queueStorageKey(queue.studentId, queue.sessionId);
  const oldKey =
    previousSessionId && previousSessionId !== queue.sessionId
      ? queueStorageKey(queue.studentId, previousSessionId)
      : null;
  const run = async () => {
    await store.setItem(key, value);
    if (oldKey && store.removeItem) await store.removeItem(oldKey);
    const ids = new Set(await readSessionIds(store, queue.studentId));
    if (previousSessionId && previousSessionId !== queue.sessionId) {
      ids.delete(previousSessionId);
    }
    const emptied = queue.ops.length === 0 && !queue.closing;
    if (emptied) ids.delete(queue.sessionId);
    else ids.add(queue.sessionId);
    await store.setItem(studentSessionsKey(queue.studentId), JSON.stringify([...ids]));
  };
  const next = writeChain.then(run, run);
  writeChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}
