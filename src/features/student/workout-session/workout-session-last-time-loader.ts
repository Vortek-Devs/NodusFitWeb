import {
  findLastPerformance,
  type LastTimeSession,
  lastTimeLine,
} from "./workout-session-last-time";
import type { LastPerform } from "./workout-session-set-values";

/**
 * "Última vez" (B2): monta a linha a partir de `v1/app/sessions/history` + no máximo
 * `LAST_TIME_SESSIONS_LIMIT` detalhes de sessão (`v1/app/sessions/{id}`), cruzando
 * `sourceExerciseId`. Fora do limite, falha ou carregando → `null` (linha escondida).
 * "Primeira vez neste exercício" só quando o histórico concluído foi lido inteiro.
 * Puro: a rede entra por `LastTimeIo`; o mesmo arquivo existe na Web e no App.
 */

/** Limite fixo de sessões concluídas olhadas para trás (poucas chamadas). */
export const LAST_TIME_SESSIONS_LIMIT = 5;
/** Validade do que ficou guardado no aparelho. */
export const LAST_TIME_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
/** Tempo limite da busca inteira ("Última vez", 12.5.5): sem resposta, a tela segue com "–". */
export const LAST_TIME_LOAD_TIMEOUT_MS = 8_000;

export type HistoryItem = { sessionId: string; status: string; startedAt: string };

export type LastTimeIo = {
  /** Página 1 (pageSize = limite) das sessões concluídas; null = falhou. */
  listCompleted(limit: number): Promise<{ items: HistoryItem[]; total: number } | null>;
  /** Detalhe da sessão no formato do "Última vez"; null = falhou. */
  getSession(sessionId: string): Promise<LastTimeSession | null>;
};

export type LastTimeEntry = { line: string | null; perform: LastPerform | null };

export type LastTimeCache = {
  version: 1;
  savedAt: number;
  /** Por `sourceExerciseId`. */
  entries: Record<string, LastTimeEntry>;
};

export function serializeLastTimeCache(cache: LastTimeCache): string {
  return JSON.stringify(cache);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseLastTimeCache(raw: string | null | undefined): LastTimeCache | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value) || value.version !== 1) return null;
    if (typeof value.savedAt !== "number" || !isRecord(value.entries)) return null;
    const entries: Record<string, LastTimeEntry> = {};
    for (const [key, rawEntry] of Object.entries(value.entries)) {
      if (!isRecord(rawEntry)) continue;
      const rawPerform = rawEntry.perform;
      entries[key] = {
        line: typeof rawEntry.line === "string" ? rawEntry.line : null,
        perform:
          isRecord(rawPerform) && typeof rawPerform.reps === "number"
            ? {
                reps: rawPerform.reps,
                loadKg: typeof rawPerform.loadKg === "number" ? rawPerform.loadKg : null,
              }
            : null,
      };
    }
    return { version: 1, savedAt: value.savedAt, entries };
  } catch {
    return null;
  }
}

/** Entrada guardada ainda válida (TTL); senão null. */
export function cachedLastTime(
  cache: LastTimeCache | null | undefined,
  sourceExerciseId: string,
  now: number,
): LastTimeEntry | null {
  if (!cache) return null;
  if (now - cache.savedAt > LAST_TIME_CACHE_TTL_MS || cache.savedAt > now + 60_000)
    return null;
  return cache.entries[sourceExerciseId] ?? null;
}

/**
 * Busca o histórico concluído (1 página) e até `LAST_TIME_SESSIONS_LIMIT` detalhes.
 * Devolve o cache novo para guardar no aparelho; `null` = falhou (nada a guardar).
 */
export async function loadLastTimeEntries({
  sourceExerciseIds,
  io,
  now,
  timeoutMs = LAST_TIME_LOAD_TIMEOUT_MS,
}: {
  sourceExerciseIds: string[];
  io: LastTimeIo;
  now: number;
  /** Tempo limite da busca inteira; vencido → null (linha escondida, tela segue com "–"). */
  timeoutMs?: number;
}): Promise<LastTimeCache | null> {
  const work = collectLastTimeEntries({ sourceExerciseIds, io, now }).catch(() => null);
  if (!(timeoutMs > 0)) return work;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function collectLastTimeEntries({
  sourceExerciseIds,
  io,
  now,
}: {
  sourceExerciseIds: string[];
  io: LastTimeIo;
  now: number;
}): Promise<LastTimeCache | null> {
  const wanted = [...new Set(sourceExerciseIds)].filter((id) => id.length > 0);
  if (wanted.length === 0) return { version: 1, savedAt: now, entries: {} };
  const history = await io.listCompleted(LAST_TIME_SESSIONS_LIMIT);
  if (!history) return null;
  const listed = history.items
    .filter((item) => item.status === "COMPLETED")
    .slice(0, LAST_TIME_SESSIONS_LIMIT);
  const sessions: LastTimeSession[] = [];
  let detailsOk = true;
  const ordered = [...listed].sort(
    (left, right) => Date.parse(right.startedAt) - Date.parse(left.startedAt),
  );
  for (const item of ordered) {
    const session = await io.getSession(item.sessionId);
    if (!session) {
      detailsOk = false;
      continue;
    }
    sessions.push(session);
  }
  const historyComplete =
    detailsOk &&
    history.total <= LAST_TIME_SESSIONS_LIMIT &&
    listed.length === history.items.length;
  const entries: Record<string, LastTimeEntry> = {};
  for (const id of wanted) {
    const line = lastTimeLine(sessions, id, historyComplete);
    const performance = findLastPerformance(sessions, id);
    entries[id] = {
      line,
      perform: performance
        ? { reps: performance.reps, loadKg: performance.loadKg }
        : null,
    };
  }
  return { version: 1, savedAt: now, entries };
}
