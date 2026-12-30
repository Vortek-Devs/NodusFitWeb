import { describe, expect, it } from "vitest";
import type { LastTimeSession } from "./workout-session-last-time";
import {
  cachedLastTime,
  LAST_TIME_CACHE_TTL_MS,
  LAST_TIME_SESSIONS_LIMIT,
  type LastTimeIo,
  loadLastTimeEntries,
  parseLastTimeCache,
  serializeLastTimeCache,
} from "./workout-session-last-time-loader";

function session(
  sessionId: string,
  startedAt: string,
  sourceExerciseId: string,
  reps: number | null,
  loadKg: number | null,
  status = "COMPLETED",
): LastTimeSession {
  return {
    sessionId,
    status,
    startedAt,
    exercises: [
      {
        sourceExerciseId,
        sets: [
          {
            isCompleted: true,
            loadKg,
            loadUnit: "KG",
            repsCompleted: reps,
            setRole: "WORK",
            setNumber: 1,
          },
        ],
      },
    ],
  };
}

function ioOf(
  sessions: LastTimeSession[],
  total = sessions.length,
): LastTimeIo & { detailCalls: string[]; historyCalls: number } {
  const state = {
    detailCalls: [] as string[],
    historyCalls: 0,
    listCompleted: async (limit: number) => {
      state.historyCalls += 1;
      expect(limit).toBe(LAST_TIME_SESSIONS_LIMIT);
      return {
        items: sessions.map((item) => ({
          sessionId: item.sessionId,
          status: item.status,
          startedAt: item.startedAt,
        })),
        total,
      };
    },
    getSession: async (sessionId: string) => {
      state.detailCalls.push(sessionId);
      return sessions.find((item) => item.sessionId === sessionId) ?? null;
    },
  };
  return state;
}

describe("B2 — Última vez com limite fixo de buscas", () => {
  it("acha a sessão concluída mais recente do exercício e devolve linha + números", async () => {
    const io = ioOf([
      session("s-1", "2026-12-20T10:00:00Z", "src-1", 10, 80),
      session("s-2", "2026-12-27T10:00:00Z", "src-1", 11, 82.5),
    ]);
    const cache = await loadLastTimeEntries({
      sourceExerciseIds: ["src-1", "src-novo"],
      io,
      now: 1000,
    });
    expect(cache).not.toBeNull();
    expect(cache?.entries["src-1"]).toEqual({
      line: "Última vez: 82,5 kg × 11",
      perform: { reps: 11, loadKg: 82.5 },
    });
    // exercício sem registro e com o histórico lido inteiro: Primeira vez
    expect(cache?.entries["src-novo"]).toEqual({
      line: "Primeira vez neste exercício",
      perform: null,
    });
    // no máximo um detalhe por sessão listada (1 página)
    expect(io.detailCalls).toHaveLength(2);
    expect(io.historyCalls).toBe(1);
  });

  it("histórico maior que o limite: exercício não encontrado fica sem linha (não é 'Primeira vez')", async () => {
    const sessions = Array.from({ length: LAST_TIME_SESSIONS_LIMIT }, (_, index) =>
      session(`s-${index}`, `2026-12-2${index}T10:00:00Z`, "src-outro", 10, 50),
    );
    const io = ioOf(sessions, 40);
    const cache = await loadLastTimeEntries({
      sourceExerciseIds: ["src-novo"],
      io,
      now: 1,
    });
    expect(cache?.entries["src-novo"]).toEqual({ line: null, perform: null });
    // não busca a página 2 nem sessão além do limite
    expect(io.historyCalls).toBe(1);
    expect(io.detailCalls).toHaveLength(LAST_TIME_SESSIONS_LIMIT);
  });

  it("falha no histórico ou no detalhe esconde a linha (nunca 'Primeira vez' sem certeza)", async () => {
    const failingHistory: LastTimeIo = {
      listCompleted: async () => null,
      getSession: async () => null,
    };
    expect(
      await loadLastTimeEntries({
        sourceExerciseIds: ["src-1"],
        io: failingHistory,
        now: 1,
      }),
    ).toBeNull();

    const partial: LastTimeIo = {
      listCompleted: async () => ({
        items: [
          { sessionId: "s-1", status: "COMPLETED", startedAt: "2026-12-27T10:00:00Z" },
        ],
        total: 1,
      }),
      getSession: async () => null,
    };
    const cache = await loadLastTimeEntries({
      sourceExerciseIds: ["src-1"],
      io: partial,
      now: 1,
    });
    expect(cache?.entries["src-1"]).toEqual({ line: null, perform: null });
  });

  it("sessões não concluídas não contam (só COMPLETED)", async () => {
    const io = ioOf([
      session("s-1", "2026-12-27T10:00:00Z", "src-1", 10, 80, "CANCELLED"),
      session("s-2", "2026-12-26T10:00:00Z", "src-1", 9, 75, "IN_PROGRESS"),
    ]);
    const cache = await loadLastTimeEntries({ sourceExerciseIds: ["src-1"], io, now: 1 });
    expect(cache?.entries["src-1"]?.line).toBeNull();
    expect(io.detailCalls).toHaveLength(0);
  });

  it("cache no aparelho: guarda, lê e expira (TTL)", async () => {
    const io = ioOf([session("s-1", "2026-12-27T10:00:00Z", "src-1", 10, 80)]);
    const cache = await loadLastTimeEntries({
      sourceExerciseIds: ["src-1"],
      io,
      now: 10_000,
    });
    if (!cache) throw new Error("esperava cache");
    const parsed = parseLastTimeCache(serializeLastTimeCache(cache));
    expect(parsed?.entries["src-1"]?.line).toBe("Última vez: 80 kg × 10");
    expect(
      cachedLastTime(parsed, "src-1", 10_000 + LAST_TIME_CACHE_TTL_MS - 1)?.line,
    ).toBe("Última vez: 80 kg × 10");
    expect(
      cachedLastTime(parsed, "src-1", 10_000 + LAST_TIME_CACHE_TTL_MS + 1),
    ).toBeNull();
    expect(cachedLastTime(parsed, "src-sem-entrada", 10_000)).toBeNull();
    expect(parseLastTimeCache("{quebrado")).toBeNull();
    expect(parseLastTimeCache(null)).toBeNull();
  });
});
