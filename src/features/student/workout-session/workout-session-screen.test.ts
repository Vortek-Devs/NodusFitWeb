import { describe, expect, it } from "vitest";
import {
  adjustRest,
  completeSet,
  finishRest,
  initialProgress,
  pauseRest,
  prescriptionText,
  type SessionProgress,
} from "./workout-session-logic";
import {
  buildWorkoutScreenModel,
  type RecordedSet,
  recordedSetDetail,
  type ScreenExercise,
  screenMetrics,
} from "./workout-session-screen";

const exercise = (overrides: Partial<ScreenExercise> = {}): ScreenExercise => ({
  name: "Supino reto",
  prescription: "4 séries × 10 repetições · 80 kg",
  lastTime: "Última vez: 80 kg × 10",
  sets: 4,
  repsMin: 10,
  repsMax: 10,
  loadKg: 80,
  loadUnit: "KG",
  ...overrides,
});

const eight: ScreenExercise[] = [
  exercise({ name: "Supino inclinado", sets: 4 }),
  exercise({ name: "Cross-over", sets: 4 }),
  exercise(),
  exercise({
    name: "Crucifixo inclinado",
    prescription: "3 séries × 12 repetições · 20 kg",
    sets: 3,
    repsMin: 12,
    repsMax: 12,
    loadKg: 20,
    lastTime: null,
  }),
  exercise({ name: "Tríceps corda", sets: 3 }),
  exercise({ name: "Tríceps testa", sets: 3 }),
  exercise({ name: "Mergulho", sets: 3 }),
  exercise({ name: "Prancha", sets: 3, loadKg: null, lastTime: null }),
];

/** Prancha 01: exercício 3 de 8 (Supino reto), 2 séries feitas e a 3 em andamento. */
function board01(): SessionProgress {
  const base = initialProgress(eight.map((item) => item.sets));
  return {
    currentExerciseIndex: 2,
    exercises: base.exercises.map((item, index) => ({
      ...item,
      doneSets: index < 2 ? item.totalSets : index === 2 ? 2 : 0,
    })),
    rest: null,
    finished: false,
  };
}

const recorded80: RecordedSet[] = [
  { setNumber: 1, repsCompleted: 10, loadKg: 80, loadUnit: "KG" },
  { setNumber: 2, repsCompleted: 10, loadKg: 80, loadUnit: "KG" },
];

const boardModel = (
  overrides: Partial<Parameters<typeof buildWorkoutScreenModel>[0]> = {},
) =>
  buildWorkoutScreenModel({
    workoutName: "Peito + Tríceps",
    exercises: eight,
    progress: board01(),
    elapsedSeconds: 12 * 60 + 48,
    contentWidth: 350,
    recorded: recorded80,
    ...overrides,
  });

describe("modelo da tela do treino em andamento (B1.a)", () => {
  it("prancha 01: Exercício 3 de 8, 2 séries feitas e a 3 atual, A SEGUIR e Concluir série 3", () => {
    const model = boardModel();
    expect(model.counter).toBe("Exercício 3 de 8");
    expect(model.timeText).toBe("12:48");
    expect(model.segments).toHaveLength(8);
    expect(model.segments[0].state).toEqual({ kind: "done" });
    expect(model.segments[0].height).toBe(6);
    expect(model.segments[2].state).toEqual({ kind: "current", fraction: 0.5 });
    expect(model.segments[2].height).toBe(10);
    expect(model.segments[7].state).toEqual({ kind: "future" });
    expect(model.segments[0].width).toBeCloseTo(40.25, 3);
    expect(model.exercise.name).toBe("Supino reto");
    expect(model.exercise.lastTime).toBe("Última vez: 80 kg × 10");
    expect(model.rows.map((row) => row.state)).toEqual([
      "done",
      "done",
      "current",
      "future",
    ]);
    expect(model.rows[0]).toEqual({
      number: 1,
      state: "done",
      status: "done",
      detail: "80 kg × 10",
    });
    expect(model.rows[2].detail).toBeNull();
    expect(model.rows[3].detail).toBe("80 kg × 10");
    expect(model.activeSet).toEqual({ loadKg: 80, loadUnit: "KG", reps: 10 });
    expect(model.next).toEqual({
      title: "A SEGUIR",
      text: "Crucifixo inclinado · 3 × 12 · 20 kg",
    });
    expect(model.primary).toEqual({ kind: "complete-set", label: "Concluir série 3" });
    expect(model.canEnd).toBe(true);
    expect(model.rest).toBeNull();
  });

  it("Adendo 8: série feita mostra o que foi REGISTRADO (75 kg × 8), não a prescrição (80 × 10)", () => {
    const recorded: RecordedSet[] = [
      { setNumber: 1, repsCompleted: 8, loadKg: 75, loadUnit: "KG" },
      { setNumber: 2, repsCompleted: 10, loadKg: 80, loadUnit: "KG" },
    ];
    const model = boardModel({ recorded });
    expect(model.exercise.prescription).toBe("4 séries × 10 repetições · 80 kg");
    expect(model.rows[0].detail).toBe("75 kg × 8");
    expect(model.rows[1].detail).toBe("80 kg × 10");
    // série atual e futuras continuam com a prescrição (futura) / controles (atual)
    expect(model.rows[3].detail).toBe("80 kg × 10");
    expect(model.rows[2].detail).toBeNull();
    // reabrir: a mesma sessão com as séries registradas dá o mesmo resultado
    const reopened = boardModel({ recorded: [...recorded] });
    expect(reopened.rows[0].detail).toBe("75 kg × 8");
  });

  it("Adendo 8: feita sem repetições mostra só a carga; sem carga também, só 'Feito'", () => {
    expect(recordedSetDetail({ setNumber: 1, repsCompleted: null, loadKg: 80 })).toBe(
      "80 kg",
    );
    expect(
      recordedSetDetail({ setNumber: 1, repsCompleted: null, loadKg: null }),
    ).toBeNull();
    expect(recordedSetDetail({ setNumber: 1, repsCompleted: 8, loadKg: null })).toBe(
      "8 repetições",
    );
    expect(recordedSetDetail({ setNumber: 1, repsCompleted: 1, loadKg: null })).toBe(
      "1 repetição",
    );
    expect(
      recordedSetDetail({
        setNumber: 1,
        repsCompleted: 10,
        loadKg: 21.25,
        loadUnit: "LB",
      }),
    ).toBe("21,25 lb × 10");
    // série feita sem registro conhecido: linha sem detalhe
    const model = boardModel({ recorded: [] });
    expect(model.rows[0]).toEqual({
      number: 1,
      state: "done",
      status: "done",
      detail: null,
    });
  });

  it("valores da série atual: prescrição por padrão; rascunho escolhido prevalece", () => {
    const model = boardModel({ draft: { loadKg: 82.5, reps: 8 } });
    expect(model.activeSet).toEqual({ loadKg: 82.5, loadUnit: "KG", reps: 8 });
    const range = buildWorkoutScreenModel({
      workoutName: "X",
      exercises: [exercise({ repsMin: 8, repsMax: 12, loadKg: null, sets: 3 })],
      progress: initialProgress([3]),
      elapsedSeconds: 0,
      contentWidth: 350,
    });
    expect(range.rows[0].detail).toBeNull();
    expect(range.rows[1].detail).toBe("8–12 repetições");
    expect(range.activeSet).toEqual({ loadKg: null, loadUnit: "KG", reps: 8 });
    expect(range.exercise.lastTime).toBe("Última vez: 80 kg × 10");
    expect(range.next).toBeNull();
  });

  it("último exercício: sem A SEGUIR; última série concluída vira Encerrar treino", () => {
    const one = [exercise({ sets: 1 })];
    let progress = initialProgress([1]);
    let model = buildWorkoutScreenModel({
      workoutName: "X",
      exercises: one,
      progress,
      elapsedSeconds: 5,
      contentWidth: 350,
    });
    expect(model.next).toBeNull();
    expect(model.primary).toEqual({ kind: "complete-set", label: "Concluir série 1" });
    progress = completeSet(progress, { restSeconds: 0, now: 0 });
    model = buildWorkoutScreenModel({
      workoutName: "X",
      exercises: one,
      progress,
      elapsedSeconds: 5,
      contentWidth: 350,
    });
    expect(model.primary).toEqual({ kind: "finish-workout", label: "Encerrar treino" });
    expect(model.segments[0].state).toEqual({ kind: "done" });
    expect(model.rows.map((row) => row.state)).toEqual(["done"]);
    expect(model.activeSet).toBeNull();
  });

  it("durante o descanso não há botão principal nem série atual", () => {
    let progress = initialProgress([3, 3]);
    progress = completeSet(progress, { restSeconds: 90, now: 0 });
    let model = buildWorkoutScreenModel({
      workoutName: "X",
      exercises: [exercise({ sets: 3 }), exercise({ sets: 3 })],
      progress,
      elapsedSeconds: 100,
      contentWidth: 350,
      now: 0,
    });
    expect(model.primary).toBeNull();
    expect(model.activeSet).toBeNull();
    expect(model.rows.map((row) => row.state)).toEqual(["done", "future", "future"]);
    expect(model.rest).toEqual({
      eyebrow: "DESCANSO",
      timeText: "01:30",
      paused: false,
      fraction: 1,
      nextLabel: "PRÓXIMA",
      nextTitle: "SÉRIE 2",
      nextDetail: "80 kg × 10",
      stepSeconds: 15,
    });
    progress = finishRest(progress);
    model = buildWorkoutScreenModel({
      workoutName: "X",
      exercises: [exercise({ sets: 3 }), exercise({ sets: 3 })],
      progress,
      elapsedSeconds: 100,
      contentWidth: 350,
    });
    expect(model.rows.map((row) => row.state)).toEqual(["done", "current", "future"]);
    expect(model.rest).toBeNull();
  });

  it("prancha 02/03: descanso correndo, pausado e ajustado em -15 s", () => {
    let progress = board01();
    progress = completeSet(progress, { restSeconds: 90, now: 1000 });
    const running = boardModel({ progress, now: 1000 });
    expect(running.primary).toBeNull();
    expect(running.rows.map((row) => row.state)).toEqual([
      "done",
      "done",
      "done",
      "future",
    ]);
    expect(running.rest).toMatchObject({
      eyebrow: "DESCANSO",
      timeText: "01:30",
      paused: false,
      nextTitle: "SÉRIE 4",
      nextDetail: "80 kg × 10",
    });
    expect(running.rest?.fraction).toBe(1);
    const paused = pauseRest(progress, 25_000);
    const pausedModel = boardModel({ progress: paused, now: 60_000 });
    expect(pausedModel.rest).toMatchObject({
      eyebrow: "DESCANSO PAUSADO",
      timeText: "01:06",
      paused: true,
      nextTitle: "SÉRIE 4",
      nextDetail: "80 kg × 10",
    });
    const minus = adjustRest(progress, 1000, -15_000);
    expect(boardModel({ progress: minus, now: 1000 }).rest?.timeText).toBe("01:15");
  });

  it("prancha 04: último descanso do exercício — todas feitas, segmento cheio, sem A SEGUIR", () => {
    let progress = board01();
    progress = completeSet(progress, { restSeconds: 90, now: 0 });
    progress = finishRest(progress);
    progress = completeSet(progress, { restSeconds: 90, now: 1000 });
    const model = boardModel({ progress, now: 1000 });
    expect(model.exercise.name).toBe("Supino reto");
    expect(model.rows.map((row) => row.state)).toEqual(["done", "done", "done", "done"]);
    expect(model.rows[3].detail).toBeNull();
    expect(model.next).toBeNull();
    expect(model.primary).toBeNull();
    expect(model.activeSet).toBeNull();
    expect(model.segments[2]).toMatchObject({
      state: { kind: "current", fraction: 1 },
      height: 10,
    });
    expect(model.rest).toEqual({
      eyebrow: "DESCANSO",
      timeText: "01:30",
      paused: false,
      fraction: 1,
      nextLabel: "PRÓXIMA",
      nextTitle: "Crucifixo inclinado",
      nextDetail: "Série 1 · 20 kg × 12",
      stepSeconds: 15,
    });
    // o exercício só avança quando o descanso acaba ou é pulado
    const after = finishRest(progress);
    const nextModel = boardModel({ progress: after, now: 2000 });
    expect(nextModel.counter).toBe("Exercício 4 de 8");
    expect(nextModel.exercise.name).toBe("Crucifixo inclinado");
    expect(nextModel.exercise.lastTime).toBeNull();
    expect(nextModel.primary).toEqual({
      kind: "complete-set",
      label: "Concluir série 1",
    });
  });

  it("medidas: 390 → útil 350; 320 → útil 288 e modo compacto", () => {
    expect(screenMetrics(390)).toEqual({
      column: 390,
      compact: false,
      padding: 20,
      contentWidth: 350,
    });
    expect(screenMetrics(320)).toEqual({
      column: 320,
      compact: true,
      padding: 16,
      contentWidth: 288,
    });
    const big = screenMetrics(1280);
    expect(big.column).toBe(390);
    expect(big.contentWidth).toBe(350);
    // 4, 5, 8 e 12 exercícios (conferência da ordem, largura útil)
    const widths = (count: number, contentWidth: number) =>
      buildWorkoutScreenModel({
        workoutName: "X",
        exercises: Array.from({ length: count }, () => exercise()),
        progress: initialProgress(Array.from({ length: count }, () => 4)),
        elapsedSeconds: 0,
        contentWidth,
      }).segments.map((segment) => Number(segment.width.toFixed(3)));
    expect(widths(4, 350)).toEqual([84.5, 84.5, 84.5, 84.5]);
    expect(widths(5, 350)).toEqual([66.8, 66.8, 66.8, 66.8, 66.8]);
    expect(widths(8, 350)).toEqual(Array.from({ length: 8 }, () => 40.25));
    expect(widths(12, 350)).toEqual(Array.from({ length: 12 }, () => 26.417));
    expect(widths(8, 288)).toEqual(Array.from({ length: 8 }, () => 32.5));
    expect(widths(12, 288)).toEqual(Array.from({ length: 12 }, () => 21.25));
    expect(prescriptionText({ sets: 1, repsMin: 1, repsMax: 1, loadKg: null })).toBe(
      "1 série × 1 repetição · carga livre",
    );
  });
});

describe("Adendo 11 — status da linha e prescrição sem repetições", () => {
  it("sem prescrição de repetições mostra – (nunca 0 repetições)", () => {
    const model = buildWorkoutScreenModel({
      workoutName: "X",
      exercises: [
        exercise({ repsMin: 0, repsMax: 0, loadKg: null, sets: 2, lastTime: null }),
      ],
      progress: initialProgress([2]),
      elapsedSeconds: 0,
      contentWidth: 350,
    });
    expect(model.rows[1].detail).toBe("–");
    expect(prescriptionText({ sets: 2, repsMin: 0, repsMax: 0, loadKg: null })).toBe(
      "2 séries × – · carga livre",
    );
    const withLoad = buildWorkoutScreenModel({
      workoutName: "X",
      exercises: [
        exercise({ repsMin: 0, repsMax: 0, loadKg: 40, sets: 2, lastTime: null }),
      ],
      progress: initialProgress([2]),
      elapsedSeconds: 0,
      contentWidth: 350,
    });
    expect(withLoad.rows[1].detail).toBe("40 kg · –");
  });

  it("rowStatuses marca a linha feita e a atual não gravada", () => {
    const model = buildWorkoutScreenModel({
      workoutName: "X",
      exercises: [exercise()],
      progress: initialProgress([4]),
      elapsedSeconds: 0,
      contentWidth: 350,
      rowStatuses: { 1: "rejected" },
    });
    expect(model.rows[0]).toMatchObject({ state: "current", status: null });
    const after = buildWorkoutScreenModel({
      workoutName: "X",
      exercises: [exercise()],
      progress: {
        currentExerciseIndex: 0,
        exercises: [{ totalSets: 4, doneSets: 2 }],
        rest: null,
        finished: false,
      },
      elapsedSeconds: 0,
      contentWidth: 350,
      recorded: [
        { setNumber: 1, repsCompleted: 10, loadKg: 80 },
        { setNumber: 2, repsCompleted: 10, loadKg: 80 },
      ],
      rowStatuses: { 1: "rejected", 2: "unsaved" },
    });
    expect(after.rows[0]).toMatchObject({ state: "done", status: "rejected" });
    expect(after.rows[1]).toMatchObject({ state: "done", status: "unsaved" });
    expect(after.rows[2]).toMatchObject({ state: "current", status: null });
  });
});
