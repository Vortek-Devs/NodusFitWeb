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

let writeChain: Promise<void> = Promise.resolve();

/**
 * Grava a fila (uma de cada vez, em sequência). Se a sessão adotada mudar o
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
  };
  const next = writeChain.then(run, run);
  writeChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}
