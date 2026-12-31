import {
  exerciseCounter,
  formatClock,
  formatKg,
  isRestPaused,
  mainAction,
  nextExerciseText,
  type RestState,
  repsText,
  restNext,
  restProgressFraction,
  restRemainingSeconds,
  type SegmentBox,
  type SessionProgress,
  segmentHeight,
  segmentLayout,
  segmentStates,
  setRowStates,
  showNextExerciseCard,
} from "./workout-session-logic";

/**
 * Modelo da tela do treino em andamento (B1): tudo o que a tela mostra sai daqui,
 * a partir das funções puras — a mesma estrutura na Web e no App.
 */

/** Aviso abaixo do cartão (sem internet, série não aceita, entrar de novo, não guardou…). */
export type WorkoutScreenNotice = {
  tone: "info" | "warning" | "danger" | "ok";
  title: string;
  body: string | null;
};

export const SCREEN_MAX_WIDTH = 390;
/** Abaixo de 360 px a coluna usa as medidas compactas (prancha 07, 320 px). */
export const SCREEN_COMPACT_BELOW = 360;

/** Largura da coluna, modo compacto e largura útil da barra de segmentos. */
export function screenMetrics(viewportWidth: number): {
  column: number;
  compact: boolean;
  padding: number;
  contentWidth: number;
} {
  const column = Math.max(0, Math.min(viewportWidth, SCREEN_MAX_WIDTH));
  const compact = column < SCREEN_COMPACT_BELOW;
  const padding = compact ? 16 : 20;
  return { column, compact, padding, contentWidth: Math.max(0, column - padding * 2) };
}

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

/** Série já registrada (sessão do servidor ou fila guardada). */
export type RecordedSet = {
  setNumber: number;
  repsCompleted: number | null;
  loadKg: number | null;
  loadUnit?: "KG" | "LB";
};

/** Estado visual da linha: feita ("Feito"), não gravada no aparelho, ou recusada pelo servidor. */
export type ScreenRowStatus = "done" | "unsaved" | "rejected";

export type ScreenSetRow = {
  number: number;
  state: "done" | "current" | "future";
  /** Feita: "done" (Feito) | "unsaved" (Não gravada) | "rejected" (Recusada). Outras: null. */
  status: ScreenRowStatus | null;
  /**
   * Feita: o que foi REGISTRADO ("75 kg × 8", "80 kg", "10 repetições"); sem carga
   * e sem repetições, ou série registrada desconhecida, fica null (mostra só "Feito").
   * Futura: a prescrição ("80 kg × 10"). Atual: null (os controles mostram os valores).
   */
  detail: string | null;
};

/**
 * Valores da série em andamento (botões − +). `null` = valor sem carga/repetições
 * conhecidas: a tela mostra "–" (Adendo 9) e o ADD_SET grava null, nunca 0.
 */
export type ScreenActiveSet = {
  loadKg: number | null;
  loadUnit: "KG" | "LB";
  reps: number | null;
};

export type ScreenRest = {
  /** "DESCANSO" | "DESCANSO PAUSADO". */
  eyebrow: string;
  /** "01:30". */
  timeText: string;
  paused: boolean;
  /** Fração restante (1 = cheio, 0 = acabou) — barra do descanso. */
  fraction: number;
  nextLabel: string;
  /** "SÉRIE 4" (mesmo exercício) | nome do próximo exercício (transição). */
  nextTitle: string;
  /** "80 kg × 10" | "Série 1 · 20 kg × 12". */
  nextDetail: string;
  stepSeconds: number;
};

export type ScreenSegment = SegmentBox & { height: number };

export type WorkoutScreenModel = {
  workoutName: string;
  /** "Exercício 3 de 8". */
  counter: string;
  /** "12:48". */
  timeText: string;
  segments: ScreenSegment[];
  exercise: { name: string; prescription: string; lastTime: string | null };
  rows: ScreenSetRow[];
  /** Série atual (a que aceita "Concluir série"); null fora dela. */
  activeSet: ScreenActiveSet | null;
  next: { title: string; text: string } | null;
  primary: { kind: "complete-set" | "finish-workout"; label: string } | null;
  /** Link "Encerrar treino" sempre disponível fora do descanso. */
  canEnd: boolean;
  rest: ScreenRest | null;
};

export type WorkoutScreenDraft = { loadKg: number | null; reps: number | null };

function unitText(loadUnit: "KG" | "LB" | undefined): "kg" | "lb" {
  return loadUnit === "LB" ? "lb" : "kg";
}

/** Linha feita: o que foi registrado — nunca a prescrição. */
export function recordedSetDetail(set: RecordedSet): string | null {
  const unit = unitText(set.loadUnit);
  if (set.repsCompleted === null) {
    return set.loadKg === null ? null : `${formatKg(set.loadKg)} ${unit}`;
  }
  if (set.loadKg === null) return repsText(set.repsCompleted, set.repsCompleted);
  return `${formatKg(set.loadKg)} ${unit} × ${set.repsCompleted}`;
}

/** Prescrição de uma série ("80 kg × 10", faixa "80 kg × 8–12", sem carga "8–12 repetições"). */
function prescriptionSetDetail(exercise: ScreenExercise): string {
  const hasReps = exercise.repsMin > 0 || exercise.repsMax > 0;
  const load =
    exercise.loadKg === null
      ? null
      : `${formatKg(exercise.loadKg)} ${unitText(exercise.loadUnit)}`;
  if (!hasReps) return load === null ? "–" : `${load} · –`;
  const reps =
    exercise.repsMin === exercise.repsMax
      ? `${exercise.repsMin}`
      : `${exercise.repsMin}–${exercise.repsMax}`;
  if (load === null) return `${reps} repetições`;
  return `${load} × ${reps}`;
}

function buildRest(
  rest: RestState | null,
  exercises: ScreenExercise[],
  now: number,
): ScreenRest | null {
  if (!rest) return null;
  const next = restNext(rest);
  const owner = exercises[rest.ownerExerciseIndex];
  const target = next.isTransition ? exercises[next.nextExerciseIndex] : owner;
  const nextDetail = target
    ? next.isTransition
      ? `Série ${next.nextSetNumber} · ${prescriptionSetDetail(target)}`
      : prescriptionSetDetail(target)
    : "";
  const paused = isRestPaused(rest);
  return {
    eyebrow: paused ? "DESCANSO PAUSADO" : "DESCANSO",
    timeText: formatClock(restRemainingSeconds(rest, now)),
    paused,
    fraction: restProgressFraction(rest, now),
    nextLabel: "PRÓXIMA",
    nextTitle: next.isTransition ? (target?.name ?? "") : `SÉRIE ${rest.nextSetNumber}`,
    nextDetail,
    stepSeconds: 15,
  };
}

export function buildWorkoutScreenModel({
  workoutName,
  exercises,
  progress,
  elapsedSeconds,
  contentWidth,
  now = 0,
  recorded = [],
  draft = null,
  rowStatuses = {},
}: {
  workoutName: string;
  exercises: ScreenExercise[];
  progress: SessionProgress;
  elapsedSeconds: number;
  contentWidth: number;
  /** Relógio (epoch ms) para o tempo restante do descanso. */
  now?: number;
  /** Séries registradas do exercício mostrado (as feitas usam só isto). */
  recorded?: RecordedSet[];
  /** Valores escolhidos para a série atual (ausente = prescrição). */
  draft?: WorkoutScreenDraft | null;
  /** Por número de série: "unsaved" (não gravada) ou "rejected" (recusada pelo servidor). */
  rowStatuses?: Record<number, "unsaved" | "rejected">;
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
  const recordedByNumber = new Map(recorded.map((set) => [set.setNumber, set]));
  const rows: ScreenSetRow[] = current
    ? setRowStates(progress).map((state, item) => {
        const number = item + 1;
        if (state === "done") {
          const set = recordedByNumber.get(number);
          return {
            number,
            state,
            status: rowStatuses[number] ?? "done",
            detail: set ? recordedSetDetail(set) : null,
          };
        }
        if (state === "current") {
          return {
            number,
            state,
            status: rowStatuses[number] === "unsaved" ? "unsaved" : null,
            detail: null,
          };
        }
        return { number, state, status: null, detail: prescriptionSetDetail(current) };
      })
    : [];
  const hasCurrent = rows.some((row) => row.state === "current");
  const activeSet: ScreenActiveSet | null =
    hasCurrent && current
      ? {
          loadKg: draft ? draft.loadKg : current.loadKg,
          loadUnit: current.loadUnit,
          reps: draft
            ? draft.reps
            : current.repsMin > 0
              ? current.repsMin
              : current.repsMax > 0
                ? current.repsMax
                : null,
        }
      : null;
  return {
    workoutName,
    counter: exerciseCounter(index, exercises.length),
    timeText: formatClock(elapsedSeconds),
    segments: segmentLayout(contentWidth, segmentStates(progress)).map((box) => ({
      ...box,
      height: segmentHeight(progress, box.index),
    })),
    exercise: {
      name: current?.name ?? "",
      prescription: current?.prescription ?? "",
      lastTime: current?.lastTime ?? null,
    },
    rows,
    activeSet,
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
    rest: buildRest(progress.rest, exercises, now),
  };
}
