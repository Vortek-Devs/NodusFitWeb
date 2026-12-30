import { formatKg } from "./workout-session-logic";

/**
 * "Última vez: 80 kg × 10" / "Primeira vez neste exercício" — funções puras.
 * A linha só pode aparecer quando há certeza: com o histórico completo lido e
 * nenhum registro do exercício, ou com o registro mais recente encontrado.
 * Carregando, falhou ou fora do limite buscado → `null` (linha escondida).
 */

export type LastTimeSet = {
  isCompleted: boolean;
  loadKg: number | null;
  loadUnit: string;
  repsCompleted: number | null;
  /** Papel da série (D-BIB: só WORK conta; WARMUP/RECOVERY ficam de fora). Padrão WORK. */
  setRole?: string;
  setNumber?: number;
};

export type LastTimeExercise = {
  sourceExerciseId: string;
  sets: LastTimeSet[];
};

export type LastTimeSession = {
  sessionId: string;
  status: string;
  startedAt: string;
  exercises: LastTimeExercise[];
};

export type LastPerformance = {
  sessionId: string;
  startedAt: string;
  loadKg: number | null;
  loadUnit: string;
  reps: number;
};

export const LAST_TIME_LINE_PREFIX = "Última vez: ";
export const FIRST_TIME_LINE = "Primeira vez neste exercício";

/** Sessão concluída mais recente que tem ao menos uma série concluída do exercício. */
export function findLastPerformance(
  sessions: readonly LastTimeSession[],
  sourceExerciseId: string,
): LastPerformance | null {
  const ordered = [...sessions]
    .filter((session) => session.status === "COMPLETED")
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  for (const session of ordered) {
    const exercise = session.exercises.find(
      (item) => item.sourceExerciseId === sourceExerciseId,
    );
    if (!exercise) continue;
    const workSets = exercise.sets.filter(
      (item) =>
        item.isCompleted &&
        (item.setRole ?? "WORK") === "WORK" &&
        item.repsCompleted !== null &&
        item.repsCompleted !== undefined,
    );
    if (workSets.length === 0) continue;
    const set = workSets.reduce((best, item) =>
      (item.setNumber ?? 0) >= (best.setNumber ?? 0) ? item : best,
    );
    if (set.repsCompleted === null || set.repsCompleted === undefined) continue;
    return {
      sessionId: session.sessionId,
      startedAt: session.startedAt,
      loadKg: set.loadKg,
      loadUnit: set.loadUnit,
      reps: set.repsCompleted,
    };
  }
  return null;
}

/** O exercício já apareceu (sessão concluída) mas sem série WORK concluída (só aquecimento). */
export function onlyWarmupHistory(
  sessions: readonly LastTimeSession[],
  sourceExerciseId: string,
): boolean {
  return sessions.some(
    (session) =>
      session.status === "COMPLETED" &&
      session.exercises.some(
        (exercise) =>
          exercise.sourceExerciseId === sourceExerciseId &&
          exercise.sets.length > 0 &&
          !exercise.sets.some(
            (item) =>
              item.isCompleted &&
              (item.setRole ?? "WORK") === "WORK" &&
              item.repsCompleted !== null &&
              item.repsCompleted !== undefined,
          ),
      ),
  );
}

export function formatLastTime(performance: LastPerformance): string {
  const load =
    performance.loadKg === null
      ? null
      : `${formatKg(performance.loadKg)} ${performance.loadUnit.toLowerCase()}`;
  return load === null
    ? `${LAST_TIME_LINE_PREFIX}${performance.reps} repetições`
    : `${LAST_TIME_LINE_PREFIX}${load} × ${performance.reps}`;
}

/**
 * Linha sob o nome do exercício. `historyComplete` = todas as páginas do histórico
 * foram lidas sem passar do limite fixo. Sem certeza → null (não mostrar).
 */
export function lastTimeLine(
  sessions: readonly LastTimeSession[],
  sourceExerciseId: string,
  historyComplete: boolean,
): string | null {
  const performance = findLastPerformance(sessions, sourceExerciseId);
  if (performance) return formatLastTime(performance);
  // só aquecimento (sem série WORK concluída) → não dá para dizer "primeira vez": esconde a linha
  if (onlyWarmupHistory(sessions, sourceExerciseId)) return null;
  return historyComplete ? FIRST_TIME_LINE : null;
}
