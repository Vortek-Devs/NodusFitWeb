import {
  applyRestAction,
  completeSet,
  formatKg,
  initialProgress,
  prescriptionText,
  type RestAction,
  restActualSeconds,
  type SessionProgress,
} from "./workout-session-logic";
import {
  completeGate,
  createSessionQueue,
  enqueueAddSet,
  enqueueComplete,
  pendingPrefix,
  retryStuck,
  type SessionQueue,
} from "./workout-session-queue";
import {
  buildWorkoutScreenModel,
  type RecordedSet,
  type ScreenExercise,
  type WorkoutScreenDraft,
  type WorkoutScreenModel,
  type WorkoutScreenNotice,
} from "./workout-session-screen";
import {
  initialSetValues,
  type LastPerform,
  stepLoadValue,
  stepRepsValue,
} from "./workout-session-set-values";

/**
 * Controlador puro do treino em andamento (B1.c): o estado da tela (progresso,
 * registros, descanso, prescrição) e as transições de "Concluir série", barra de
 * descanso, ajustes de carga/repetições, encerramento e tentar de novo. Sem React,
 * sem DOM, sem relógio próprio e sem I/O — o mesmo arquivo na Web e no App.
 */

export type PlanExercise = {
  /** Linha do exercício no treino (workoutTemplateVersionExerciseId). */
  templateExerciseId: string;
  /** Exercício de origem (para "Última vez"). */
  sourceExerciseId: string;
  name: string;
  sets: number;
  repsMin: number;
  repsMax: number;
  loadKg: number | null;
  loadUnit: "KG" | "LB";
  restSeconds: number;
  /** "Última vez: 80 kg × 10" | "Primeira vez neste exercício" | null (linha escondida). */
  lastTime: string | null;
  /** "Última vez" em números, para o valor inicial dos controles (Adendo 9). */
  lastPerform?: LastPerform | null;
};

export type WorkoutPlan = { name: string; exercises: PlanExercise[] };

export type StoredScreen = {
  version: 1;
  plan: WorkoutPlan;
  startedAtMs: number;
  progress: SessionProgress;
  /** Por índice de exercício: as séries registradas (as feitas mostram só isto). */
  recorded: RecordedSet[][];
  /**
   * Ajustes do aluno nos controles, por série ("<índice do exercício>:<número da série>"):
   * ficam guardados até concluir a série e não vazam para outro exercício (Adendo 9).
   */
  adjustments: Record<string, WorkoutScreenDraft>;
  /** Descanso real (s) do último descanso encerrado/pulado, para o próximo ADD_SET. */
  pendingRestActual: number | null;
  /** Último "Concluir série" (para o toque duplo não duplicar). */
  lastCompleteAtMs: number | null;
  finishedAtMs: number | null;
};

export type SessionState = { queue: SessionQueue; screen: StoredScreen };

export const DOUBLE_TAP_GUARD_MS = 700;

function setKey(exerciseIndex: number, setNumber: number): string {
  return `${exerciseIndex}:${setNumber}`;
}

/**
 * Valores que os controles CARGA / REPETIÇÕES mostram agora: o valor inicial da série
 * (Adendo 9: série anterior do exercício, prescrição, "Última vez") ou o ajuste que o
 * aluno fez e ainda não concluiu. `null` = sem valor conhecido (a tela mostra "–").
 */
export function currentSetValues(
  screen: StoredScreen,
): { key: string; values: WorkoutScreenDraft } | null {
  const progress = screen.progress;
  if (progress.finished || progress.rest !== null) return null;
  const index = progress.currentExerciseIndex;
  const exercise = screen.plan.exercises[index];
  const exerciseProgress = progress.exercises[index];
  if (!exercise || !exerciseProgress) return null;
  if (exerciseProgress.doneSets >= exerciseProgress.totalSets) return null;
  const setNumber = exerciseProgress.doneSets + 1;
  const recorded = screen.recorded[index] ?? [];
  const previous = recorded.length > 0 ? recorded[recorded.length - 1] : null;
  const initial = initialSetValues({
    repsMin: exercise.repsMin,
    repsMax: exercise.repsMax,
    loadKg: exercise.loadKg,
    lastPerform: exercise.lastPerform ?? null,
    previousSet: previous
      ? { repsCompleted: previous.repsCompleted, loadKg: previous.loadKg }
      : null,
  });
  const key = setKey(index, setNumber);
  const adjusted = screen.adjustments[key];
  const values: WorkoutScreenDraft = adjusted
    ? {
        loadKg: adjusted.loadKg === undefined ? initial.loadKg : adjusted.loadKg,
        reps: adjusted.reps === undefined ? initial.reps : adjusted.reps,
      }
    : initial;
  return { key, values };
}

/** Exercício com 0 séries fica de fora (não trava o treino nem ganha segmento). */
export function normalizePlan(plan: WorkoutPlan): WorkoutPlan {
  return { ...plan, exercises: plan.exercises.filter((exercise) => exercise.sets > 0) };
}

export function createScreenState(plan: WorkoutPlan, now: number): StoredScreen {
  const normalized = normalizePlan(plan);
  return {
    version: 1,
    plan: normalized,
    startedAtMs: now,
    progress: initialProgress(normalized.exercises.map((exercise) => exercise.sets)),
    recorded: normalized.exercises.map(() => []),
    adjustments: {},
    pendingRestActual: null,
    lastCompleteAtMs: null,
    finishedAtMs: null,
  };
}

export function newSessionState({
  studentId,
  sessionId,
  opId,
  assignmentId,
  planItemId,
  scheduledDate,
  plan,
  now,
}: {
  studentId: string;
  sessionId: string;
  opId: string;
  assignmentId: string;
  planItemId: string;
  scheduledDate: string;
  plan: WorkoutPlan;
  now: number;
}): SessionState {
  return {
    queue: createSessionQueue({
      studentId,
      sessionId,
      opId,
      assignmentId,
      planItemId,
      scheduledDate,
      startedAt: new Date(now).toISOString(),
    }),
    screen: createScreenState(plan, now),
  };
}

export function serializeScreen(screen: StoredScreen): string {
  return JSON.stringify(screen);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Lê o estado guardado; qualquer coisa fora do formato → null (não é sobrescrito em silêncio). */
export function parseStoredScreen(raw: string | null | undefined): StoredScreen | null {
  if (raw === null || raw === undefined || raw === "") return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(value) || value.version !== 1) return null;
  const plan = value.plan;
  const progress = value.progress;
  if (
    !isRecord(plan) ||
    typeof plan.name !== "string" ||
    !Array.isArray(plan.exercises)
  ) {
    return null;
  }
  for (const rawExercise of plan.exercises) {
    if (!isRecord(rawExercise)) return null;
    const ok =
      typeof rawExercise.templateExerciseId === "string" &&
      typeof rawExercise.sourceExerciseId === "string" &&
      typeof rawExercise.name === "string" &&
      typeof rawExercise.sets === "number" &&
      typeof rawExercise.repsMin === "number" &&
      typeof rawExercise.repsMax === "number" &&
      (rawExercise.loadKg === null || typeof rawExercise.loadKg === "number") &&
      (rawExercise.loadUnit === "KG" || rawExercise.loadUnit === "LB") &&
      typeof rawExercise.restSeconds === "number" &&
      (rawExercise.lastTime === null || typeof rawExercise.lastTime === "string");
    if (!ok) return null;
  }
  if (!isRecord(progress) || !Array.isArray(progress.exercises)) return null;
  if (
    typeof progress.currentExerciseIndex !== "number" ||
    typeof progress.finished !== "boolean"
  ) {
    return null;
  }
  if (plan.exercises.length === 0) return null;
  if (progress.exercises.length !== plan.exercises.length) return null;
  for (const rawItem of progress.exercises) {
    if (!isRecord(rawItem)) return null;
    const total = rawItem.totalSets;
    const done = rawItem.doneSets;
    if (typeof total !== "number" || typeof done !== "number") return null;
    if (!Number.isInteger(total) || !Number.isInteger(done)) return null;
    if (total < 1 || done < 0 || done > total) return null;
  }
  const currentIndex = progress.currentExerciseIndex;
  if (
    !Number.isInteger(currentIndex) ||
    currentIndex < 0 ||
    currentIndex >= plan.exercises.length
  ) {
    return null;
  }
  if (progress.rest !== null && progress.rest !== undefined) {
    if (!isRecord(progress.rest)) return null;
    for (const field of [
      "ownerExerciseIndex",
      "nextExerciseIndex",
      "nextSetNumber",
      "totalMs",
      "remainingWhenPausedMs",
      "startedAtMs",
      "pausedTotalMs",
    ]) {
      if (typeof progress.rest[field] !== "number") return null;
    }
    const endsAt = progress.rest.endsAtMs;
    const pausedAt = progress.rest.pausedAtMs;
    if (endsAt !== null && typeof endsAt !== "number") return null;
    if (pausedAt !== null && typeof pausedAt !== "number") return null;
  }
  if (typeof value.startedAtMs !== "number") return null;
  if (!Array.isArray(value.recorded)) return null;
  if (value.recorded.length !== plan.exercises.length) return null;
  if (
    value.draft !== null &&
    value.draft !== undefined &&
    (!isRecord(value.draft) ||
      (value.draft.loadKg !== null && typeof value.draft.loadKg !== "number") ||
      (value.draft.reps !== null && typeof value.draft.reps !== "number"))
  ) {
    return null;
  }
  const recorded: RecordedSet[][] = [];
  for (const rawList of value.recorded) {
    if (!Array.isArray(rawList)) return null;
    const list: RecordedSet[] = [];
    for (const rawSet of rawList) {
      if (!isRecord(rawSet)) return null;
      if (typeof rawSet.setNumber !== "number") return null;
      list.push({
        setNumber: rawSet.setNumber,
        repsCompleted:
          typeof rawSet.repsCompleted === "number" ? rawSet.repsCompleted : null,
        loadKg: typeof rawSet.loadKg === "number" ? rawSet.loadKg : null,
        loadUnit: rawSet.loadUnit === "LB" ? "LB" : "KG",
      });
    }
    recorded.push(list);
  }
  const adjustments: Record<string, WorkoutScreenDraft> = {};
  if (isRecord(value.adjustments)) {
    for (const [key, rawAdjustment] of Object.entries(value.adjustments)) {
      if (!isRecord(rawAdjustment)) continue;
      adjustments[key] = {
        loadKg: typeof rawAdjustment.loadKg === "number" ? rawAdjustment.loadKg : null,
        reps: typeof rawAdjustment.reps === "number" ? rawAdjustment.reps : null,
      };
    }
  }
  const screen = value as unknown as StoredScreen;
  const { draft: _legacyDraft, ...rest } = screen as StoredScreen & { draft?: unknown };
  return {
    ...rest,
    plan: plan as unknown as WorkoutPlan,
    progress: progress as unknown as SessionProgress,
    recorded,
    adjustments,
    pendingRestActual:
      typeof value.pendingRestActual === "number" ? value.pendingRestActual : null,
    lastCompleteAtMs:
      typeof value.lastCompleteAtMs === "number" ? value.lastCompleteAtMs : null,
    finishedAtMs: typeof value.finishedAtMs === "number" ? value.finishedAtMs : null,
  };
}

/**
 * A série atual está com as repetições em "–" (sem valor conhecido)? A API recusa
 * ADD_SET sem repetições (`WorkoutSession.cs:231-235`, "REPS_LOAD exige repsCompleted"),
 * então "Concluir série" não grava nem abre descanso: a tela pede para informar as
 * repetições (Adendo 10).
 */
export function missingReps(state: SessionState): boolean {
  const progress = state.screen.progress;
  if (progress.finished || progress.rest !== null) return false;
  const current = currentSetValues(state.screen);
  return current !== null && current.values.reps === null;
}

/**
 * Qual fila guardada a tela retoma: a aberta; senão uma encerrada que ainda tem envio
 * pendente. Encerrada só com série stuck fica guardada mas não prende o aluno (ele
 * começa o treino do dia normalmente).
 */
export function pickStoredQueue(queues: SessionQueue[]): SessionQueue | null {
  // Encerrada só é retomada se houver operação que o envio realmente mandaria agora
  // (pendingPrefix): COMPLETE_SESSION retido por série recusada não conta (o aviso da
  // aba Hoje cuida dessa fila e o aluno pode começar outro treino).
  return (
    queues.find((queue) => !queue.closing) ??
    queues.find((queue) => queue.closing && pendingPrefix(queue).length > 0) ??
    null
  );
}

/** Série recusada (stuck) guardada na fila: texto com exercício, série, carga e repetições. */
export type StuckSetNotice = {
  opId: string;
  exerciseId: string;
  setNumber: number;
  text: string;
};

export function stuckSetNotices(
  queue: SessionQueue,
  exerciseName: (templateExerciseId: string) => string | null,
): StuckSetNotice[] {
  const notices: StuckSetNotice[] = [];
  for (const op of queue.ops) {
    if (op.kind !== "ADD_SET" || op.state !== "stuck") continue;
    const exerciseId =
      typeof op.payload.workoutTemplateVersionExerciseId === "string"
        ? op.payload.workoutTemplateVersionExerciseId
        : "";
    const name = exerciseName(exerciseId) ?? "Exercício";
    const rawSetNumber = op.payload.setNumber;
    if (
      typeof rawSetNumber !== "number" ||
      !Number.isInteger(rawSetNumber) ||
      rawSetNumber < 1
    ) {
      continue; // sem número de série válido: nunca mostrar "Série NaN"
    }
    const setNumber = rawSetNumber;
    const reps =
      typeof op.payload.repsCompleted === "number" ? op.payload.repsCompleted : null;
    const unit = op.payload.loadUnit === "LB" ? "lb" : "kg";
    const load =
      typeof op.payload.loadKg === "number"
        ? `${formatKg(op.payload.loadKg)} ${unit}`
        : null;
    const detail =
      load !== null && reps !== null
        ? `${load} × ${reps}`
        : (load ?? (reps !== null ? `${reps} repetições` : "–"));
    notices.push({
      opId: op.opId,
      exerciseId,
      setNumber,
      text: `${name} · Série ${setNumber} · ${detail}`,
    });
  }
  return notices;
}

export function planToScreenExercises(plan: WorkoutPlan): ScreenExercise[] {
  return plan.exercises.map((exercise) => ({
    name: exercise.name,
    prescription: prescriptionText({
      sets: exercise.sets,
      repsMin: exercise.repsMin,
      repsMax: exercise.repsMax,
      loadKg: exercise.loadKg,
      loadUnit: exercise.loadUnit,
    }),
    lastTime: exercise.lastTime,
    sets: exercise.sets,
    repsMin: exercise.repsMin,
    repsMax: exercise.repsMax,
    loadKg: exercise.loadKg,
    loadUnit: exercise.loadUnit,
  }));
}

/** Modelo da tela a partir do estado guardado (o mesmo desenho na Web e no App). */
export function screenModelFrom(
  screen: StoredScreen,
  {
    now,
    contentWidth,
    queue = null,
    unsavedSetNumber = null,
  }: {
    now: number;
    contentWidth: number;
    /** Fila: séries stuck do exercício atual aparecem como "Recusada" na linha. */
    queue?: SessionQueue | null;
    /** Série que falhou ao gravar no aparelho ("Não gravada"). */
    unsavedSetNumber?: number | null;
  },
): WorkoutScreenModel {
  const end = screen.finishedAtMs ?? now;
  const elapsedSeconds = Math.max(0, Math.floor((end - screen.startedAtMs) / 1000));
  const current = currentSetValues(screen);
  const index = screen.progress.currentExerciseIndex;
  const exercise = screen.plan.exercises[index];
  const rowStatuses: Record<number, "unsaved" | "rejected"> = {};
  if (queue && exercise) {
    for (const op of queue.ops) {
      if (op.kind !== "ADD_SET" || op.state !== "stuck") continue;
      if (op.dedupeKey === `add:${exercise.templateExerciseId}:${op.payload.setNumber}`) {
        rowStatuses[Number(op.payload.setNumber)] = "rejected";
      }
    }
  }
  if (unsavedSetNumber !== null) rowStatuses[unsavedSetNumber] = "unsaved";
  const model = buildWorkoutScreenModel({
    workoutName: screen.plan.name,
    exercises: planToScreenExercises(screen.plan),
    progress: screen.progress,
    elapsedSeconds,
    contentWidth,
    now,
    recorded: screen.recorded[index] ?? [],
    draft: current ? current.values : null,
    rowStatuses,
  });
  return model;
}

/** "Concluir série": enfileira a série (opId/SetLogId novos) e abre o descanso. */
export function completeCurrentSet(
  state: SessionState,
  { now, newId }: { now: number; newId: () => string },
): SessionState {
  const { queue, screen } = state;
  const progress = screen.progress;
  if (progress.finished || progress.rest !== null) return state;
  if (
    screen.lastCompleteAtMs !== null &&
    Math.abs(now - screen.lastCompleteAtMs) < DOUBLE_TAP_GUARD_MS
  ) {
    return state;
  }
  const index = progress.currentExerciseIndex;
  const exercise = screen.plan.exercises[index];
  const exerciseProgress = progress.exercises[index];
  if (!exercise || !exerciseProgress) return state;
  if (exerciseProgress.doneSets >= exerciseProgress.totalSets) return state;

  const setNumber = exerciseProgress.doneSets + 1;
  const current = currentSetValues(screen);
  if (!current) return state;
  // repetições em "–": não grava a série nem começa o descanso (Adendo 10, 5.1)
  if (current.values.reps === null) return state;
  const repsCompleted = current.values.reps;
  const loadKg = current.values.loadKg;
  // A fila e a tela são gravadas em sequência: se o app morreu entre as duas, a chave
  // da série já está na fila mas o progresso ainda não. Nesse caso NÃO cria outra
  // operação — só avança a tela (senão "Concluir série" ficaria sem efeito para sempre).
  const dedupeKey = `add:${exercise.templateExerciseId}:${setNumber}`;
  const alreadyQueued =
    queue.appliedSetKeys.includes(dedupeKey) ||
    queue.ops.some((op) => op.kind === "ADD_SET" && op.dedupeKey === dedupeKey);
  const nextQueue = enqueueAddSet(queue, {
    opId: newId(),
    setLogId: newId(),
    setNumber,
    workoutTemplateVersionExerciseId: exercise.templateExerciseId,
    repsCompleted,
    loadKg,
    loadUnit: exercise.loadUnit,
    restSecondsActual: screen.pendingRestActual,
    recordedAt: new Date(now).toISOString(),
  });
  if (nextQueue === queue && !alreadyQueued) return state; // encerrando: nada muda
  if (nextQueue === queue && queue.closing) return state;

  const nextProgress = completeSet(progress, { restSeconds: exercise.restSeconds, now });
  const recorded = screen.recorded.map((list, itemIndex) =>
    itemIndex === index
      ? [
          ...list,
          {
            setNumber,
            repsCompleted,
            loadKg,
            loadUnit: exercise.loadUnit,
          },
        ]
      : list,
  );
  const { [current.key]: _concluded, ...remainingAdjustments } = screen.adjustments;
  return {
    queue: nextQueue,
    screen: {
      ...screen,
      progress: nextProgress,
      recorded,
      adjustments: remainingAdjustments,
      pendingRestActual: null,
      lastCompleteAtMs: now,
    },
  };
}

/**
 * Ações da barra de descanso: "minus" (−15 s), "plus" (+15 s), "toggle-pause"
 * (Pausar/Retomar), "skip" (Pular) e "tick" (relógio / volta do segundo plano).
 * O exercício só avança quando o descanso acaba ou é pulado; o tempo real do
 * descanso fica para o próximo ADD_SET (`restSecondsActual`).
 */
export function restTransition(
  state: SessionState,
  action: RestAction,
  now: number,
): SessionState {
  const progress = state.screen.progress;
  const rest = progress.rest;
  if (rest === null) return state;
  const nextProgress = applyRestAction(progress, action, now);
  if (nextProgress === progress) return state;
  const ended = nextProgress.rest === null;
  return {
    queue: state.queue,
    screen: {
      ...state.screen,
      progress: nextProgress,
      pendingRestActual: ended
        ? restActualSeconds(rest, now)
        : state.screen.pendingRestActual,
    },
  };
}

/**
 * − + da série atual (Adendo 9): carga de 2,5 em 2,5 kg (0..1000), repetições de 1 em 1
 * (1..100). O ajuste fica guardado por série até concluir e não vaza para outro exercício.
 */
export function adjustDraft(
  state: SessionState,
  kind: "load" | "reps",
  deltaSteps: number,
): SessionState {
  const current = currentSetValues(state.screen);
  if (!current) return state;
  const next: WorkoutScreenDraft =
    kind === "load"
      ? {
          loadKg: stepLoadValue(current.values.loadKg, deltaSteps),
          reps: current.values.reps,
        }
      : {
          loadKg: current.values.loadKg,
          reps: stepRepsValue(current.values.reps, deltaSteps),
        };
  if (next.loadKg === current.values.loadKg && next.reps === current.values.reps) {
    return state;
  }
  return {
    ...state,
    screen: {
      ...state.screen,
      adjustments: { ...state.screen.adjustments, [current.key]: next },
    },
  };
}

/**
 * Ajuste de carga/repetições com a série concluída ainda NÃO gravada no aparelho
 * ("Não gravada", 13.1.2): o valor ajustado vai para o registro da série e para o
 * ADD_SET pendente correspondente (mesma operação, mesmo opId/SetLogId) — nunca cria
 * outra série. `committed` é o estado gravado exibido na tela (que define qual série é).
 */
export function adjustUnsavedSet(
  state: SessionState,
  committed: StoredScreen,
  values: WorkoutScreenDraft,
): SessionState {
  const exerciseIndex = committed.progress.currentExerciseIndex;
  const exercise = state.screen.plan.exercises[exerciseIndex];
  const committedExercise = committed.progress.exercises[exerciseIndex];
  if (!exercise || !committedExercise) return state;
  const setNumber = committedExercise.doneSets + 1;
  const dedupeKey = `add:${exercise.templateExerciseId}:${setNumber}`;
  let changed = false;
  const recorded = state.screen.recorded.map((list, index) => {
    if (index !== exerciseIndex) return list;
    return list.map((set) => {
      if (set.setNumber !== setNumber) return set;
      if (set.loadKg === values.loadKg && set.repsCompleted === values.reps) return set;
      changed = true;
      return { ...set, loadKg: values.loadKg, repsCompleted: values.reps };
    });
  });
  const ops = state.queue.ops.map((op) => {
    if (op.kind !== "ADD_SET" || op.dedupeKey !== dedupeKey) return op;
    const sameLoad = (op.payload.loadKg ?? null) === values.loadKg;
    const sameReps = (op.payload.repsCompleted ?? null) === values.reps;
    if (sameLoad && sameReps) return op;
    changed = true;
    const payload: Record<string, unknown> = { ...op.payload };
    if (values.loadKg === null) delete payload.loadKg;
    else payload.loadKg = values.loadKg;
    if (values.reps === null) delete payload.repsCompleted;
    else payload.repsCompleted = values.reps;
    return { ...op, payload };
  });
  if (!changed) return state;
  return {
    queue: { ...state.queue, ops },
    screen: { ...state.screen, recorded },
  };
}

/** Encerrar treino: espera confirmação se houver série stuck; toque duplo não cria dois. */
export function endWorkout(
  state: SessionState,
  {
    now,
    newId,
    confirm = false,
  }: { now: number; newId: () => string; confirm?: boolean },
): { state: SessionState; needsConfirm: boolean } {
  const gate = completeGate(state.queue);
  if (gate === "needs-confirm" && !confirm) return { state, needsConfirm: true };
  if (gate === "already-closing") return { state, needsConfirm: false };
  const nextQueue = enqueueComplete(
    state.queue,
    {
      opId: newId(),
      activeDurationSeconds: Math.max(
        0,
        Math.floor((now - state.screen.startedAtMs) / 1000),
      ),
    },
    { confirmStuck: confirm },
  );
  if (nextQueue === state.queue) return { state, needsConfirm: false };
  return {
    state: {
      queue: nextQueue,
      screen: { ...state.screen, finishedAtMs: state.screen.finishedAtMs ?? now },
    },
    needsConfirm: false,
  };
}

/** "Tentar de novo": séries stuck voltam a pending uma vez (a fila continua guardada). */
export function retrySession(state: SessionState): SessionState {
  const queue = retryStuck(state.queue);
  return queue === state.queue ? state : { ...state, queue };
}

/** Classe do modelo que o controlador não vê: usado só para o teste/documentação. */
export type ScreenNoticeInput = {
  queue: SessionQueue;
  sendStatus: "idle" | "retry" | "relogin" | "refused" | "ok";
  saveFailed: boolean;
  /** A limpeza do treino encerrado no aparelho falhou (12.2.2): não ir ao Hoje. */
  cleanupFailed?: boolean;
};

/**
 * Aviso da tela (Adendo 7 / prancha 05):
 * - não guardou no aparelho → aviso de falha (nunca "Série guardada");
 * - série guardada que o servidor não aceitou (stuck) → avisa e fica guardada;
 * - 401/403 → pede para entrar de novo; outro 4xx → avisa que não foi aceita;
 * - "Enviaremos quando a internet voltar" SÓ em falha de rede de verdade (ou ainda não enviado).
 */
export function buildScreenNotice({
  queue,
  sendStatus,
  saveFailed,
  cleanupFailed = false,
}: ScreenNoticeInput): WorkoutScreenNotice | null {
  if (cleanupFailed) {
    return {
      tone: "danger",
      title: "Não foi possível limpar o treino guardado neste aparelho.",
      body: "Toque em Tentar de novo para concluir.",
    };
  }
  if (saveFailed) {
    return {
      tone: "danger",
      title: "Não foi possível guardar no aparelho.",
      body: "A série não foi gravada. Toque em Tentar de novo para gravar a mesma série.",
    };
  }
  if (queue.ops.some((op) => op.state === "stuck")) {
    const closed = queue.ops.some(
      (op) => op.state === "stuck" && op.code === "SESSION_CLOSED",
    );
    return closed
      ? {
          tone: "danger",
          title:
            "Série não aceita: o treino foi encerrado ou cancelado em outro aparelho.",
          body: "A série continua guardada no aparelho.",
        }
      : {
          tone: "danger",
          title: "Série não aceita pelo servidor.",
          body: "Ela continua guardada no aparelho e não será reenviada sozinha.",
        };
  }
  if (sendStatus === "relogin" && queue.ops.length > 0) {
    return {
      tone: "warning",
      title: "Entre de novo na sua conta para enviar as séries.",
      body: "As séries continuam guardadas neste aparelho.",
    };
  }
  if (sendStatus === "refused" || queue.sendBlocked === "refused") {
    return {
      tone: "danger",
      title: "As séries guardadas não foram aceitas pelo servidor.",
      body: "Elas continuam guardadas neste aparelho.",
    };
  }
  const pending = queue.ops.some((op) => op.state === "pending");
  if (pending && (sendStatus === "retry" || sendStatus === "idle")) {
    return {
      tone: "info",
      title: "Série guardada no aparelho.",
      body: "Enviaremos quando a internet voltar.",
    };
  }
  return null;
}

/** O treino terminou e já saiu do aparelho: hora de voltar para a aba Hoje. */
export function sessionFinished(queue: SessionQueue): boolean {
  return queue.closing && queue.ops.length === 0;
}

/** Há série stuck (o encerramento precisa de confirmação; a série continua guardada). */
export function hasStuck(queue: SessionQueue): boolean {
  return queue.ops.some((op) => op.state === "stuck");
}
