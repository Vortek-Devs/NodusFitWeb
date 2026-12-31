import type { ActiveSessionLookup } from "./workout-session-queue";
import {
  parseStoredQueue,
  type SessionQueue,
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

async function writeQueueTask(
  store: KeyValueStore,
  queue: SessionQueue,
  previousSessionId?: string | null,
): Promise<StoreWriteResult> {
  try {
    const existing = await readStoredQueue(store, queue.studentId, queue.sessionId);
    if (existing.status === "invalid" || existing.status === "failed") return "notSaved";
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
      if (listReadable && oldKey && store.removeItem) await store.removeItem(oldKey);
      return listReadable ? "saved" : "savedListUnreadable";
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
    // 3) só então apaga a chave antiga — e só com a lista legível (sem lista, as duas ficam)
    if (listOk && oldKey && store.removeItem) await store.removeItem(oldKey);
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
