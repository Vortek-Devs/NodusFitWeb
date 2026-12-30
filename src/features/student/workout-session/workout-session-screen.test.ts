import { describe, expect, it } from "vitest";
import { completeSet, finishRest, initialProgress } from "./workout-session-logic";
import { buildWorkoutScreenModel, type ScreenExercise } from "./workout-session-screen";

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
  exercise({ name: "Desenvolvimento" }),
  exercise({ name: "Elevação lateral" }),
  exercise({ name: "Rosca direta" }),
  exercise({ name: "Rosca martelo" }),
  exercise({ name: "Prancha", loadKg: null, lastTime: null }),
];

describe("modelo da tela do treino em andamento (B1.a)", () => {
  it("prancha 01: Exercício 3 de 8, 2 séries feitas e a 3 atual, A SEGUIR e Concluir série 3", () => {
    const progress = {
      ...initialProgress(eight.map((item) => item.sets)),
      currentExerciseIndex: 2,
      exercises: eight.map((item, index) => ({
        totalSets: item.sets,
        doneSets: index < 2 ? item.sets : index === 2 ? 2 : 0,
      })),
    };
    const model = buildWorkoutScreenModel({
      workoutName: "Peito + Tríceps",
      exercises: eight,
      progress,
      elapsedSeconds: 12 * 60 + 48,
      contentWidth: 350,
    });
    expect(model.counter).toBe("Exercício 3 de 8");
    expect(model.timeText).toBe("12:48");
    expect(model.segments).toHaveLength(8);
    expect(model.segments[0].state).toEqual({ kind: "done" });
    expect(model.segments[2].state).toEqual({ kind: "current", fraction: 2 / 3 });
    expect(model.segments[7].state).toEqual({ kind: "future" });
    expect(model.segments[0].width).toBeCloseTo(40.25, 3);
    expect(model.exercise.name).toBe("Tríceps corda");
    expect(model.exercise.lastTime).toBe("Última vez: 80 kg × 10");
    expect(model.rows.map((row) => row.state)).toEqual(["done", "done", "current"]);
    expect(model.rows[0]).toEqual({ number: 1, state: "done", detail: "80 kg × 10" });
    expect(model.next).toEqual({
      title: "A SEGUIR",
      text: "Desenvolvimento · 4 × 10 · 80 kg",
    });
    expect(model.primary).toEqual({ kind: "complete-set", label: "Concluir série 3" });
    expect(model.canEnd).toBe(true);
  });

  it("faixa de repetições, carga nula e linha de última vez escondida", () => {
    const model = buildWorkoutScreenModel({
      workoutName: "Peito + Tríceps",
      exercises: eight,
      progress: initialProgress(eight.map((item) => item.sets)),
      elapsedSeconds: 0,
      contentWidth: 350,
    });
    expect(model.counter).toBe("Exercício 1 de 8");
    expect(model.rows[0].detail).toBe("80 kg × 10");
    const range = buildWorkoutScreenModel({
      workoutName: "X",
      exercises: [
        exercise({ repsMin: 8, repsMax: 12, loadKg: null, lastTime: null, sets: 3 }),
      ],
      progress: initialProgress([3]),
      elapsedSeconds: 0,
      contentWidth: 350,
    });
    expect(range.rows[0].detail).toBe("8–12 repetições");
    expect(range.exercise.lastTime).toBeNull();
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
  });

  it("durante o descanso não há botão principal", () => {
    let progress = initialProgress([3, 3]);
    progress = completeSet(progress, { restSeconds: 90, now: 0 });
    const model = buildWorkoutScreenModel({
      workoutName: "X",
      exercises: [exercise({ sets: 3 }), exercise({ sets: 3 })],
      progress,
      elapsedSeconds: 100,
      contentWidth: 350,
    });
    expect(model.primary).toBeNull();
    expect(model.rows.map((row) => row.state)).toEqual(["done", "future", "future"]);
    progress = finishRest(progress);
    const back = buildWorkoutScreenModel({
      workoutName: "X",
      exercises: [exercise({ sets: 3 }), exercise({ sets: 3 })],
      progress,
      elapsedSeconds: 100,
      contentWidth: 350,
    });
    expect(back.rows.map((row) => row.state)).toEqual(["done", "current", "future"]);
  });
});
