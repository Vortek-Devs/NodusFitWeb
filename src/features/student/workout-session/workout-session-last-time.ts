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
    const set = exercise.sets.find(
      (item) =>
        item.isCompleted &&
        item.repsCompleted !== null &&
        item.repsCompleted !== undefined,
    );
    if (!set || set.repsCompleted === null) continue;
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
  return historyComplete ? FIRST_TIME_LINE : null;
}
