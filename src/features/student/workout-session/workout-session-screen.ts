import {
  exerciseCounter,
  formatClock,
  mainAction,
  nextExerciseText,
  type SessionProgress,
  segmentLayout,
  segmentStates,
  setRowStates,
  showNextExerciseCard,
} from "./workout-session-logic";

/**
 * Modelo da tela do treino em andamento (B1.a): tudo o que a tela mostra sai daqui,
 * a partir das funções puras — a mesma estrutura na Web e no App.
 */

export type ScreenExercise = {
  name: string;
  prescription: string;
  /** "Última vez: 80 kg × 10" | "Primeira vez neste exercício" | null (linha escondida). */
  lastTime: string | null;
  sets: number;
  repsMin: number;
  repsMax: number;
  loadKg: number | null;
  loadUnit: "KG" | "LB";
};

export type ScreenSetRow = {
  number: number;
  state: "done" | "current" | "future";
  /** "80 kg × 10" (o que a linha mostra abaixo de "Série N"). */
  detail: string;
};

export type WorkoutScreenModel = {
  workoutName: string;
  /** "Exercício 3 de 8". */
  counter: string;
  /** "12:48". */
  timeText: string;
  segments: ReturnType<typeof segmentLayout>;
  exercise: { name: string; prescription: string; lastTime: string | null };
  rows: ScreenSetRow[];
  next: { title: string; text: string } | null;
  primary: { kind: "complete-set" | "finish-workout"; label: string } | null;
  /** Link "Encerrar treino" sempre disponível. */
  canEnd: boolean;
};

function setDetail(exercise: ScreenExercise): string {
  const reps =
    exercise.repsMin === exercise.repsMax
      ? `${exercise.repsMin}`
      : `${exercise.repsMin}–${exercise.repsMax}`;
  if (exercise.loadKg === null) return `${reps} repetições`;
  const unit = exercise.loadUnit === "LB" ? "lb" : "kg";
  const load = Number.isInteger(exercise.loadKg)
    ? `${exercise.loadKg}`
    : String(exercise.loadKg).replace(".", ",");
  return `${load} ${unit} × ${reps}`;
}

export function buildWorkoutScreenModel({
  workoutName,
  exercises,
  progress,
  elapsedSeconds,
  contentWidth,
}: {
  workoutName: string;
  exercises: ScreenExercise[];
  progress: SessionProgress;
  elapsedSeconds: number;
  contentWidth: number;
}): WorkoutScreenModel {
  const index = progress.currentExerciseIndex;
  const current = exercises[index] ?? exercises[0];
  const nextExercise = exercises[index + 1];
  const action = mainAction(progress);
  const primary =
    action === null
      ? null
      : action.kind === "finish-workout"
        ? { kind: "finish-workout" as const, label: "Encerrar treino" }
        : { kind: "complete-set" as const, label: `Concluir série ${action.setNumber}` };
  return {
    workoutName,
    counter: exerciseCounter(index, exercises.length),
    timeText: formatClock(elapsedSeconds),
    segments: segmentLayout(contentWidth, segmentStates(progress)),
    exercise: {
      name: current?.name ?? "",
      prescription: current?.prescription ?? "",
      lastTime: current?.lastTime ?? null,
    },
    rows: current
      ? setRowStates(progress).map((state, item) => ({
          number: item + 1,
          state,
          detail: setDetail(current),
        }))
      : [],
    next:
      showNextExerciseCard(progress) && nextExercise
        ? {
            title: "A SEGUIR",
            text: nextExerciseText(
              nextExercise.name,
              nextExercise.sets,
              nextExercise.repsMin,
              nextExercise.repsMax,
              nextExercise.loadKg,
              nextExercise.loadUnit,
            ),
          }
        : null,
    primary,
    canEnd: true,
  };
}
