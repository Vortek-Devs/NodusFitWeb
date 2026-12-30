/**
 * Regras puras do treino em andamento (sem DOM, sem rede, sem relógio próprio):
 * segmentos da barra, avanço de exercício, descanso por horário de término e ações
 * principais. Os mesmos casos de teste existem no App (paridade).
 */

import { LOAD_STEP_KG, REP_STEP as REPS_STEP } from "./workout-session-set-values";

export const SEGMENT_GAP_DEFAULT = 4;
export const SEGMENT_GAP_MANY = 3;
export const MANY_EXERCISES = 10;
export const REST_STEP_MS = 15_000;

export type SegmentState =
  | { kind: "done" }
  | { kind: "current"; fraction: number }
  | { kind: "future" };

export type ExerciseProgress = { totalSets: number; doneSets: number };

export type RestState = {
  /** Exercício mostrado enquanto o descanso corre (dono do descanso). */
  ownerExerciseIndex: number;
  /** Exercício da próxima série (o atual só avança quando o descanso acaba ou é pulado). */
  nextExerciseIndex: number;
  nextSetNumber: number;
  totalMs: number;
  /** Horário de término (epoch ms). `null` quando o descanso está pausado. */
  endsAtMs: number | null;
  remainingWhenPausedMs: number;
  /** Horário de início (epoch ms) — base do RestSecondsActual real, sem contar pausa. */
  startedAtMs: number;
  /** Tempo já pausado (epoch ms acumulados) e início da pausa em curso. */
  pausedTotalMs: number;
  pausedAtMs: number | null;
};

export type SessionProgress = {
  currentExerciseIndex: number;
  exercises: ExerciseProgress[];
  rest: RestState | null;
  finished: boolean;
};

export type CompleteSetOptions = {
  /** Descanso prescrito (segundos) do exercício atual; ausente/0 = sem descanso. */
  restSeconds?: number | null;
  now: number;
};

export function segmentGap(count: number): number {
  return count > MANY_EXERCISES ? SEGMENT_GAP_MANY : SEGMENT_GAP_DEFAULT;
}

/** Largura de cada segmento (px) para a largura útil informada. */
export function segmentWidth(contentWidth: number, count: number): number {
  if (count <= 0) return 0;
  return (contentWidth - segmentGap(count) * (count - 1)) / count;
}

/** Estado de cada segmento: feito (cheio), atual (frações feitas ÷ total), futuro (trilho vazio). */
export function segmentStates(progress: SessionProgress): SegmentState[] {
  return progress.exercises.map((exercise, index) => {
    if (index === progress.currentExerciseIndex && !progress.finished) {
      const fraction =
        exercise.totalSets > 0 ? Math.min(1, exercise.doneSets / exercise.totalSets) : 0;
      return { kind: "current", fraction: fraction < 0 ? 0 : fraction };
    }
    if (exercise.totalSets > 0 && exercise.doneSets >= exercise.totalSets) {
      return { kind: "done" };
    }
    return { kind: "future" };
  });
}

/** Altura do segmento (px): segue o exercício atual (10), os outros ficam com 6. */
export function segmentHeight(progress: SessionProgress, index: number): number {
  return index === progress.currentExerciseIndex && !progress.finished ? 10 : 6;
}

/**
 * Progresso inicial. Exercício com 0 séries não trava o treino: é pulado e não
 * ganha segmento (fica fora de `exercises`, então também sai da barra).
 */
export function initialProgress(totals: number[]): SessionProgress {
  const kept = totals.filter((totalSets) => totalSets > 0);
  return {
    currentExerciseIndex: 0,
    exercises: kept.map((totalSets) => ({ totalSets, doneSets: 0 })),
    rest: null,
    finished: kept.length === 0,
  };
}

export function restRemainingMs(rest: RestState, now: number): number {
  if (rest.endsAtMs === null) return Math.max(0, rest.remainingWhenPausedMs);
  return Math.max(0, rest.endsAtMs - now);
}

export function restRemainingSeconds(rest: RestState, now: number): number {
  return Math.ceil(restRemainingMs(rest, now) / 1000);
}

/** Fração restante do descanso (1 = cheio, 0 = acabou); é o que a barra do descanso mostra. */
export function restProgressFraction(rest: RestState, now: number): number {
  if (rest.totalMs <= 0) return 0;
  return Math.min(1, restRemainingMs(rest, now) / rest.totalMs);
}

export function isRestPaused(rest: RestState): boolean {
  return rest.endsAtMs === null;
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function startRest(
  durationSeconds: number,
  ownerExerciseIndex: number,
  nextExerciseIndex: number,
  nextSetNumber: number,
  now: number,
): RestState {
  const totalMs = Math.max(0, Math.round(durationSeconds * 1000));
  return {
    ownerExerciseIndex,
    nextExerciseIndex,
    nextSetNumber,
    totalMs,
    endsAtMs: now + totalMs,
    remainingWhenPausedMs: totalMs,
    startedAtMs: now,
    pausedTotalMs: 0,
    pausedAtMs: null,
  };
}

/** Conclui a série atual e abre o descanso (ou fecha o treino na última série do último exercício). */
export function completeSet(
  progress: SessionProgress,
  { restSeconds, now }: CompleteSetOptions,
): SessionProgress {
  if (progress.finished || progress.rest !== null) return progress;
  const index = progress.currentExerciseIndex;
  const exercise = progress.exercises[index];
  if (!exercise || exercise.doneSets >= exercise.totalSets) return progress;

  const exercises = progress.exercises.map((item, itemIndex) =>
    itemIndex === index ? { ...item, doneSets: item.doneSets + 1 } : item,
  );
  const doneSets = exercises[index].doneSets;
  const isLastSetOfExercise = doneSets >= exercises[index].totalSets;
  const isLastExercise = index >= exercises.length - 1;
  const duration = Math.max(0, restSeconds ?? 0);

  if (isLastSetOfExercise && isLastExercise) {
    return {
      currentExerciseIndex: index,
      exercises,
      rest: null,
      finished: true,
    };
  }
  if (isLastSetOfExercise) {
    if (duration <= 0) {
      return {
        currentExerciseIndex: index + 1,
        exercises,
        rest: null,
        finished: false,
      };
    }
    return {
      currentExerciseIndex: index,
      exercises,
      rest: startRest(duration, index, index + 1, 1, now),
      finished: false,
    };
  }
  if (duration <= 0) {
    return {
      currentExerciseIndex: index,
      exercises,
      rest: null,
      finished: false,
    };
  }
  return {
    currentExerciseIndex: index,
    exercises,
    rest: startRest(duration, index, index, doneSets + 1, now),
    finished: false,
  };
}

/** Encerra o descanso (acabou ou foi pulado): o exercício só avança aqui. */
export function finishRest(progress: SessionProgress): SessionProgress {
  if (progress.rest === null) return progress;
  const nextIndex = progress.rest.nextExerciseIndex;
  return {
    ...progress,
    currentExerciseIndex: nextIndex,
    rest: null,
  };
}

/** Fecha o descanso se o horário de término já passou. */
export function expireRest(progress: SessionProgress, now: number): SessionProgress {
  if (progress.rest === null) return progress;
  return restRemainingMs(progress.rest, now) <= 0 ? finishRest(progress) : progress;
}

export function pauseRest(progress: SessionProgress, now: number): SessionProgress {
  if (progress.rest === null || progress.rest.endsAtMs === null) return progress;
  const remaining = restRemainingMs(progress.rest, now);
  return {
    ...progress,
    rest: {
      ...progress.rest,
      endsAtMs: null,
      remainingWhenPausedMs: remaining,
      pausedAtMs: now,
    },
  };
}

export function resumeRest(progress: SessionProgress, now: number): SessionProgress {
  if (progress.rest === null || progress.rest.endsAtMs !== null) return progress;
  const pausedAtMs = progress.rest.pausedAtMs ?? now;
  return {
    ...progress,
    rest: {
      ...progress.rest,
      endsAtMs: now + progress.rest.remainingWhenPausedMs,
      pausedTotalMs: progress.rest.pausedTotalMs + Math.max(0, now - pausedAtMs),
      pausedAtMs: null,
    },
  };
}

/** Tempo realmente descansado (s) até `now`, sem contar o tempo pausado. */
export function restActualSeconds(rest: RestState, now: number): number {
  const pausedNow = rest.pausedAtMs !== null ? Math.max(0, now - rest.pausedAtMs) : 0;
  const active = now - rest.startedAtMs - rest.pausedTotalMs - pausedNow;
  return Math.max(0, Math.round(active / 1000));
}

/** Altera o descanso em ±15 s (clamp em 0). Retorno: progresso e total usado no próximo. */
export function adjustRest(
  progress: SessionProgress,
  now: number,
  deltaMs: number,
): SessionProgress {
  if (progress.rest === null) return progress;
  const next = Math.max(0, restRemainingMs(progress.rest, now) + deltaMs);
  const rest =
    progress.rest.endsAtMs === null
      ? { ...progress.rest, remainingWhenPausedMs: next }
      : { ...progress.rest, endsAtMs: now + next };
  return { ...progress, rest };
}

export function skipRest(progress: SessionProgress): SessionProgress {
  return finishRest(progress);
}

/** Ações da barra de descanso (pranchas 02–04): −15 s, +15 s, Pausar/Retomar, Pular e o relógio. */
export type RestAction = "minus" | "plus" | "toggle-pause" | "skip" | "tick";

export function applyRestAction(
  progress: SessionProgress,
  action: RestAction,
  now: number,
): SessionProgress {
  const rest = progress.rest;
  if (rest === null) return progress;
  switch (action) {
    case "minus":
      return adjustRest(progress, now, -REST_STEP_MS);
    case "plus":
      return adjustRest(progress, now, REST_STEP_MS);
    case "toggle-pause":
      return isRestPaused(rest) ? resumeRest(progress, now) : pauseRest(progress, now);
    case "skip":
      return skipRest(progress);
    case "tick":
      return expireRest(progress, now);
  }
}

/** "A SEGUIR" (próximo exercício): some no descanso que já leva ao exercício seguinte e no último. */
export function showNextExerciseCard(progress: SessionProgress): boolean {
  if (progress.finished) return false;
  if (progress.currentExerciseIndex >= progress.exercises.length - 1) return false;
  if (
    progress.rest &&
    progress.rest.nextExerciseIndex !== progress.rest.ownerExerciseIndex
  ) {
    return false;
  }
  return true;
}

export type MainAction =
  | { kind: "complete-set"; setNumber: number }
  | { kind: "finish-workout" }
  | null;

/** Botão principal: "Concluir série N" quando dá para concluir; "Encerrar treino" no fim. */
export function mainAction(progress: SessionProgress): MainAction {
  if (progress.finished) return { kind: "finish-workout" };
  if (progress.rest !== null) return null;
  const exercise = progress.exercises[progress.currentExerciseIndex];
  if (!exercise) return null;
  if (exercise.doneSets >= exercise.totalSets) return null;
  return { kind: "complete-set", setNumber: exercise.doneSets + 1 };
}

/** Qual série o descanso leva (número) e se ele cruza para o exercício seguinte. */
export function restNext(rest: RestState): {
  nextExerciseIndex: number;
  nextSetNumber: number;
  isTransition: boolean;
} {
  return {
    nextExerciseIndex: rest.nextExerciseIndex,
    nextSetNumber: rest.nextSetNumber,
    isTransition: rest.nextExerciseIndex !== rest.ownerExerciseIndex,
  };
}

/** Sessão inteira concluída no servidor (para retomar sem nada a fazer). */
export function allSetsDone(progress: SessionProgress): boolean {
  return progress.exercises.every(
    (exercise) => exercise.totalSets > 0 && exercise.doneSets >= exercise.totalSets,
  );
}

/** "Exercício X de N" do topo. */
export function exerciseCounter(index: number, total: number): string {
  return `Exercício ${index + 1} de ${total}`;
}

export type SegmentBox = {
  index: number;
  left: number;
  width: number;
  state: SegmentState;
};

/** Posição e largura de cada segmento dentro da largura útil (vão fixo entre eles). */
export function segmentLayout(
  contentWidth: number,
  states: SegmentState[],
): SegmentBox[] {
  const width = segmentWidth(contentWidth, states.length);
  const gap = segmentGap(states.length);
  return states.map((state, index) => ({
    index,
    left: index * (width + gap),
    width,
    state,
  }));
}

/** Linhas de série do exercício atual: feitas, a atual ("Agora") e as futuras. */
export type SetRowState = "done" | "current" | "future";

export function setRowStates(progress: SessionProgress): SetRowState[] {
  const exercise = progress.exercises[progress.currentExerciseIndex];
  if (!exercise) return [];
  return Array.from({ length: exercise.totalSets }, (_, item) => {
    if (item < exercise.doneSets) return "done";
    if (item === exercise.doneSets && !progress.finished && progress.rest === null) {
      return "current";
    }
    return "future";
  });
}

// Passo único por repositório: vem de workout-session-set-values.ts (Adendo 9).
export { LOAD_STEP_KG, REPS_STEP };

/** Duas casas, como os passos de 2,5 kg pedem (21,25 + 2,5 = 23,75). */
function roundTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

export function stepLoad(current: number, deltaSteps: number): number {
  return Math.max(0, roundTwoDecimals(current + deltaSteps * LOAD_STEP_KG));
}

export function stepReps(current: number, deltaSteps: number): number {
  return Math.max(0, Math.round(current + deltaSteps * REPS_STEP));
}

export type PrescriptionInput = {
  sets: number;
  repsMin: number;
  repsMax: number;
  loadKg: number | null;
  loadUnit?: "KG" | "LB";
};

export function setsText(sets: number): string {
  return sets === 1 ? "1 série" : `${sets} séries`;
}

export function repsText(repsMin: number, repsMax: number): string {
  // sem prescrição de repetições: "–" (Adendo 11.1.5)
  if (repsMin <= 0 && repsMax <= 0) return "–";
  if (repsMin === repsMax) {
    return repsMin === 1 ? "1 repetição" : `${repsMin} repetições`;
  }
  return `${repsMin}–${repsMax} repetições`;
}

export function loadText(loadKg: number | null, loadUnit: "KG" | "LB" = "KG"): string {
  if (loadKg === null) return "carga livre";
  return `${formatKg(loadKg)} ${loadUnit === "LB" ? "lb" : "kg"}`;
}

/** Texto da prescrição do cartão: "4 séries × 10 repetições · 80 kg". */
export function prescriptionText(prescription: PrescriptionInput): string {
  const { sets, repsMin, repsMax, loadKg, loadUnit = "KG" } = prescription;
  return `${setsText(sets)} × ${repsText(repsMin, repsMax)} · ${loadText(loadKg, loadUnit)}`;
}

/** "A SEGUIR": nome do próximo exercício · séries × reps · carga. */
export function nextExerciseText(
  name: string,
  sets: number,
  repsMin: number,
  repsMax: number,
  loadKg: number | null,
  loadUnit: "KG" | "LB" = "KG",
): string {
  const reps = repsMin === repsMax ? `${repsMin}` : `${repsMin}–${repsMax}`;
  return `${name} · ${sets} × ${reps} · ${loadText(loadKg, loadUnit)}`;
}

export function formatKg(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2).replace(/0$/, "").replace(".", ",");
}
