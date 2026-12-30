/**
 * Valores da série atual: valor inicial, passo e limites (Adendo 9).
 *
 * - O que o aluno vê nos controles CARGA / REPETIÇÕES é o que vai para o ADD_SET
 *   (`loadKg` e `repsCompleted`) — em valor único ou em faixa.
 * - Sem carga (ou repetições) conhecida o valor é `null` e a tela mostra "–"; o primeiro
 *   "+" começa a contar do 0. `null` nunca vira 0 gravado.
 * - Passo único por repositório: carga de 2,5 em 2,5 kg (0 a 1000); repetições de 1 em 1
 *   (1 a 100).
 */

export const LOAD_STEP_KG = 2.5;
export const MIN_LOAD_KG = 0;
export const MAX_LOAD_KG = 1000;
export const REP_STEP = 1;
export const MIN_REPS = 1;
export const MAX_REPS = 100;

export type SetValues = { loadKg: number | null; reps: number | null };

/** "Última vez" em números (sem a linha formatada). */
export type LastPerform = { reps: number; loadKg: number | null };

/** Série já registrada (a anterior do mesmo exercício nesta sessão). */
export type PreviousSet = { repsCompleted: number | null; loadKg: number | null };

function roundLoad(value: number): number {
  return Math.round(value * 100) / 100;
}

export function clampLoad(value: number): number {
  return Math.min(MAX_LOAD_KG, Math.max(MIN_LOAD_KG, roundLoad(value)));
}

export function clampReps(value: number): number {
  return Math.min(MAX_REPS, Math.max(MIN_REPS, Math.round(value)));
}

/**
 * Valor inicial ao chegar a uma série (o que o aluno ainda não ajustou):
 * Repetições: a série anterior do mesmo exercício; prescrição de valor único; em faixa,
 * a "Última vez" se estiver dentro da faixa; senão o mínimo da faixa.
 * Carga: a da série anterior; a sugerida na prescrição; a "Última vez"; senão null.
 */
export function initialSetValues({
  repsMin,
  repsMax,
  loadKg,
  lastPerform = null,
  previousSet = null,
}: {
  repsMin: number;
  repsMax: number;
  /** Carga sugerida na prescrição (null = carga livre). */
  loadKg: number | null;
  lastPerform?: LastPerform | null;
  previousSet?: PreviousSet | null;
}): SetValues {
  let reps: number | null;
  if (previousSet && previousSet.repsCompleted !== null) {
    reps = previousSet.repsCompleted;
  } else if (repsMin > 0 && repsMin === repsMax) {
    reps = repsMin;
  } else if (repsMin > 0) {
    const max = repsMax > 0 ? repsMax : repsMin;
    const lastReps = lastPerform?.reps;
    reps =
      lastReps !== undefined && lastReps >= repsMin && lastReps <= max
        ? lastReps
        : repsMin;
  } else if (repsMax > 0) {
    reps = repsMax;
  } else {
    reps = null;
  }

  let load: number | null;
  if (previousSet && previousSet.loadKg !== null) {
    load = previousSet.loadKg;
  } else if (loadKg !== null) {
    load = loadKg;
  } else if (lastPerform && lastPerform.loadKg !== null) {
    load = lastPerform.loadKg;
  } else {
    load = null;
  }

  return {
    reps: reps === null ? null : clampReps(reps),
    loadKg: load === null ? null : clampLoad(load),
  };
}

/** − / + da carga. Sem valor conhecido (null): "+" começa do 0; "−" fica em null. */
export function stepLoadValue(current: number | null, deltaSteps: number): number | null {
  if (current === null) {
    return deltaSteps > 0 ? clampLoad(deltaSteps * LOAD_STEP_KG) : null;
  }
  return clampLoad(current + deltaSteps * LOAD_STEP_KG);
}

/** − / + das repetições. Sem valor conhecido (null): "+" começa do 0 (mínimo 1); "−" fica em null. */
export function stepRepsValue(current: number | null, deltaSteps: number): number | null {
  if (current === null) {
    return deltaSteps > 0 ? clampReps(deltaSteps * REP_STEP) : null;
  }
  return clampReps(current + deltaSteps * REP_STEP);
}
