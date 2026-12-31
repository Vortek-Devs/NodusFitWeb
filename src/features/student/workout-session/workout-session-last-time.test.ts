import { describe, expect, it } from "vitest";
import {
  FIRST_TIME_LINE,
  findLastPerformance,
  formatLastTime,
  type LastTimeSession,
  lastTimeLine,
} from "./workout-session-last-time";

const set = (
  overrides: Partial<{
    isCompleted: boolean;
    loadKg: number | null;
    loadUnit: string;
    repsCompleted: number | null;
    setRole: string;
    setNumber: number;
  }> = {},
) => ({
  isCompleted: true,
  loadKg: 80,
  loadUnit: "KG",
  repsCompleted: 10,
  setRole: "WORK",
  setNumber: 1,
  ...overrides,
});

const session = (
  sessionId: string,
  startedAt: string,
  exercises: LastTimeSession["exercises"],
  status = "COMPLETED",
): LastTimeSession => ({ sessionId, status, startedAt, exercises });

describe("última vez no exercício", () => {
  it("usa a sessão concluída mais recente com série concluída do exercício", () => {
    const sessions = [
      session("s1", "2026-12-20T10:00:00Z", [
        { sourceExerciseId: "ex-1", sets: [set({ loadKg: 70 })] },
      ]),
      session("s2", "2026-12-23T10:00:00Z", [
        { sourceExerciseId: "ex-1", sets: [set({ loadKg: 75 })] },
      ]),
      session("s3", "2026-12-28T10:00:00Z", [
        { sourceExerciseId: "ex-2", sets: [set({ loadKg: 20 })] },
      ]),
    ];
    const found = findLastPerformance(sessions, "ex-1");
    expect(found?.sessionId).toBe("s2");
    expect(found && formatLastTime(found)).toBe("Última vez: 75 kg × 10");
  });

  it("ignora sessão cancelada/em andamento e série não concluída", () => {
    const sessions = [
      session("s1", "2026-12-20T10:00:00Z", [
        { sourceExerciseId: "ex-1", sets: [set()] },
      ]),
      session(
        "s2",
        "2026-12-22T10:00:00Z",
        [{ sourceExerciseId: "ex-1", sets: [set({ loadKg: 90 })] }],
        "CANCELLED",
      ),
      session("s3", "2026-12-23T10:00:00Z", [
        { sourceExerciseId: "ex-1", sets: [set({ isCompleted: false, loadKg: 95 })] },
      ]),
      session(
        "s4",
        "2026-12-24T10:00:00Z",
        [{ sourceExerciseId: "ex-1", sets: [set()] }],
        "IN_PROGRESS",
      ),
    ];
    const found = findLastPerformance(sessions, "ex-1");
    expect(found?.sessionId).toBe("s1");
    expect(found?.loadKg).toBe(80);
  });

  it("primeira vez só com o histórico completo lido", () => {
    const sessions = [
      session("s1", "2026-12-20T10:00:00Z", [
        { sourceExerciseId: "ex-2", sets: [set()] },
      ]),
    ];
    expect(lastTimeLine(sessions, "ex-1", true)).toBe(FIRST_TIME_LINE);
    expect(lastTimeLine(sessions, "ex-1", false)).toBeNull();
    expect(lastTimeLine([], "ex-1", false)).toBeNull();
  });

  it("sem certeza (histórico incompleto) não mostra a linha", () => {
    expect(lastTimeLine([], "ex-1", true)).toBe(FIRST_TIME_LINE);
    expect(lastTimeLine([], "ex-1", false)).toBeNull();
  });

  it("carga em libras, sem carga e 82,5 kg", () => {
    expect(
      formatLastTime({
        sessionId: "s",
        startedAt: "",
        loadKg: 82.5,
        loadUnit: "KG",
        reps: 8,
      }),
    ).toBe("Última vez: 82,5 kg × 8");
    expect(
      formatLastTime({
        sessionId: "s",
        startedAt: "",
        loadKg: 100,
        loadUnit: "LB",
        reps: 10,
      }),
    ).toBe("Última vez: 100 lb × 10");
    expect(
      formatLastTime({
        sessionId: "s",
        startedAt: "",
        loadKg: null,
        loadUnit: "KG",
        reps: 12,
      }),
    ).toBe("Última vez: 12 repetições");
  });

  it("linha com o registro encontrado aparece mesmo com histórico incompleto", () => {
    const sessions = [
      session("s1", "2026-12-20T10:00:00Z", [
        { sourceExerciseId: "ex-1", sets: [set()] },
      ]),
    ];
    expect(lastTimeLine(sessions, "ex-1", false)).toBe("Última vez: 80 kg × 10");
  });
});

describe("última vez (Adendo 3, ponto 14)", () => {
  it("usa só série WORK concluída, a de maior SetNumber da sessão mais recente", async () => {
    const { findLastPerformance } = await import("./workout-session-last-time");
    const sessions = [
      session("s1", "2026-12-27T10:00:00Z", [
        {
          sourceExerciseId: "ex-1",
          sets: [
            set({ setNumber: 1, setRole: "WARMUP", loadKg: 40, repsCompleted: 10 }),
            set({ setNumber: 2, loadKg: 80, repsCompleted: 10 }),
            set({ setNumber: 3, loadKg: 82.5, repsCompleted: 8 }),
          ],
        },
      ]),
    ];
    const found = findLastPerformance(sessions, "ex-1");
    expect(found?.loadKg).toBe(82.5);
    expect(found?.reps).toBe(8);
  });

  it("só aquecimento = não mostrar a linha (nem primeira vez)", () => {
    const sessions = [
      session("s1", "2026-12-27T10:00:00Z", [
        {
          sourceExerciseId: "ex-1",
          sets: [set({ setRole: "WARMUP", setNumber: 1 })],
        },
      ]),
    ];
    expect(lastTimeLine(sessions, "ex-1", true)).toBeNull();
    expect(lastTimeLine(sessions, "ex-1", false)).toBeNull();
  });

  it("série aquecimento mais recente não esconde a WORK da mesma sessão", () => {
    const sessions = [
      session("s1", "2026-12-27T10:00:00Z", [
        {
          sourceExerciseId: "ex-1",
          sets: [
            set({ setRole: "WORK", setNumber: 1, loadKg: 80, repsCompleted: 10 }),
            set({ setRole: "WARMUP", setNumber: 4, loadKg: 40, repsCompleted: 12 }),
          ],
        },
      ]),
    ];
    expect(lastTimeLine(sessions, "ex-1", true)).toBe("Última vez: 80 kg × 10");
  });
});
