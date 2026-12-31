import { describe, expect, it } from "vitest";
import {
  adjustDraft,
  buildScreenNotice,
  completeCurrentSet,
  createScreenState,
  currentSetValues,
  endWorkout,
  hasStuck,
  missingReps,
  newSessionState,
  type PlanExercise,
  parseStoredScreen,
  pickStoredQueue,
  restTransition,
  retrySession,
  type StoredScreen,
  screenModelFrom,
  serializeScreen,
  sessionFinished,
  stuckSetNotices,
  type WorkoutPlan,
} from "./workout-session-controller";
import { enqueueAddSet } from "./workout-session-queue";

const exercise = (overrides: Partial<PlanExercise> = {}): PlanExercise => ({
  templateExerciseId: "ex-1",
  sourceExerciseId: "src-1",
  name: "Supino reto",
  sets: 2,
  repsMin: 10,
  repsMax: 10,
  loadKg: 80,
  loadUnit: "KG",
  restSeconds: 90,
  lastTime: "Última vez: 80 kg × 10",
  ...overrides,
});

const plan: WorkoutPlan = {
  name: "Peito + Tríceps",
  exercises: [
    exercise(),
    exercise({
      templateExerciseId: "ex-2",
      sourceExerciseId: "src-2",
      name: "Crucifixo inclinado",
      sets: 3,
      repsMin: 12,
      repsMax: 12,
      loadKg: 20,
      restSeconds: 60,
      lastTime: null,
    }),
  ],
};

const START = 1_000_000;

function ids() {
  let count = 0;
  return () => {
    count += 1;
    return `id-${count}`;
  };
}

function started(now = START) {
  return newSessionState({
    studentId: "aluno-1",
    sessionId: "sess-1",
    opId: "op-create",
    assignmentId: "assign-1",
    planItemId: "item-1",
    scheduledDate: "2026-12-30",
    plan,
    now,
  });
}

describe("controlador do treino em andamento (B1.c)", () => {
  it("Concluir série enfileira ADD_SET, marca a feita com o registrado e abre o descanso", () => {
    const state = completeCurrentSet(started(), { now: START + 1000, newId: ids() });
    expect(state.queue.ops.map((op) => op.kind)).toEqual(["CREATE_SESSION", "ADD_SET"]);
    const add = state.queue.ops[1];
    expect(add.payload).toMatchObject({
      setNumber: 1,
      workoutTemplateVersionExerciseId: "ex-1",
      measurementKind: "REPS_LOAD",
      setRole: "WORK",
      repsCompleted: 10,
      loadKg: 80,
    });
    expect(add.resourceId).toBe(add.opId === "id-2" ? "id-3" : add.resourceId);
    expect(state.screen.progress.exercises[0].doneSets).toBe(1);
    expect(state.screen.recorded[0]).toEqual([
      { setNumber: 1, repsCompleted: 10, loadKg: 80, loadUnit: "KG" },
    ]);
    expect(state.screen.progress.rest?.ownerExerciseIndex).toBe(0);
    const model = screenModelFrom(state.screen, { now: START + 1000, contentWidth: 350 });
    expect(model.rows[0]).toEqual({
      number: 1,
      state: "done",
      status: "done",
      detail: "80 kg × 10",
    });
    expect(model.rest?.timeText).toBe("01:30");
  });

  it("toque duplo não duplica: segunda chamada logo em seguida devolve o mesmo estado", () => {
    const first = completeCurrentSet(started(), { now: START + 1000, newId: ids() });
    const second = completeCurrentSet(first, { now: START + 1200, newId: ids() });
    expect(second).toBe(first);
    expect(second.queue.ops.filter((op) => op.kind === "ADD_SET")).toHaveLength(1);
    expect(second.screen.progress.exercises[0].doneSets).toBe(1);
    // e depois do descanso, no tempo normal, a próxima série entra
    const afterRest = restTransition(first, "skip", START + 3000);
    const third = completeCurrentSet(afterRest, { now: START + 60_000, newId: ids() });
    expect(third.queue.ops.filter((op) => op.kind === "ADD_SET")).toHaveLength(2);
  });

  it("toque duplo com descanso ativo: segunda chamada 4 s depois não entra (guarda do progress.rest)", () => {
    const first = completeCurrentSet(started(), { now: START + 1000, newId: ids() });
    const second = completeCurrentSet(first, { now: START + 5000, newId: ids() });
    expect(second).toBe(first);
    expect(second.queue.ops.filter((op) => op.kind === "ADD_SET")).toHaveLength(1);
  });

  it("toque duplo logo depois de pular o descanso: a guarda de 700 ms segura a série seguinte", () => {
    const first = completeCurrentSet(started(), { now: START + 1000, newId: ids() });
    const skipped = restTransition(first, "skip", START + 1100);
    const second = completeCurrentSet(skipped, { now: START + 1200, newId: ids() });
    expect(second).toBe(skipped);
    expect(second.queue.ops.filter((op) => op.kind === "ADD_SET")).toHaveLength(1);
  });

  it("série feita mostra o registrado (75 kg × 8), também depois de reabrir", () => {
    let state = started();
    state = adjustDraft(state, "load", -2);
    state = adjustDraft(state, "reps", -2);
    expect(currentSetValues(state.screen)?.values).toEqual({ loadKg: 75, reps: 8 });
    state = completeCurrentSet(state, { now: START + 1000, newId: ids() });
    const reopened = parseStoredScreen(serializeScreen(state.screen));
    expect(reopened).not.toBeNull();
    const model = screenModelFrom(reopened as NonNullable<typeof reopened>, {
      now: START + 5000,
      contentWidth: 350,
    });
    expect(model.exercise.prescription).toBe("2 séries × 10 repetições · 80 kg");
    expect(model.rows[0]).toEqual({
      number: 1,
      state: "done",
      status: "done",
      detail: "75 kg × 8",
    });
  });

  it("reabrir no meio do descanso: o tempo continua correndo pelo horário de término", () => {
    const state = completeCurrentSet(started(), { now: START + 1000, newId: ids() });
    const reopened = parseStoredScreen(serializeScreen(state.screen));
    if (!reopened) throw new Error("esperava estado guardado");
    const halfway = screenModelFrom(reopened, { now: START + 31_000, contentWidth: 350 });
    expect(halfway.rest).toMatchObject({
      eyebrow: "DESCANSO",
      timeText: "01:00",
      paused: false,
    });
    expect(halfway.rest?.fraction).toBeCloseTo(60 / 90, 5);
    // relógio passou do término enquanto o aparelho estava fora
    const expired = restTransition(
      { queue: state.queue, screen: reopened },
      "tick",
      START + 200_000,
    );
    expect(expired.screen.progress.rest).toBeNull();
    expect(expired.screen.progress.exercises[0].doneSets).toBe(1);
    const model = screenModelFrom(expired.screen, {
      now: START + 200_000,
      contentWidth: 350,
    });
    expect(model.rows.map((row) => row.state)).toEqual(["done", "current"]);
    expect(model.primary).toEqual({ kind: "complete-set", label: "Concluir série 2" });
  });

  it("pausar/retomar, ±15 s e pular; o tempo real do descanso vai para a próxima série", () => {
    let state = completeCurrentSet(started(), { now: START + 1000, newId: ids() });
    state = restTransition(state, "toggle-pause", START + 11_000);
    // pausado 10 s: o restante fica parado
    expect(
      screenModelFrom(state.screen, { now: START + 91_000, contentWidth: 350 }).rest,
    ).toMatchObject({ eyebrow: "DESCANSO PAUSADO", timeText: "01:20", paused: true });
    state = restTransition(state, "toggle-pause", START + 21_000);
    state = restTransition(state, "minus", START + 21_000);
    expect(
      screenModelFrom(state.screen, { now: START + 21_000, contentWidth: 350 }).rest
        ?.timeText,
    ).toBe("01:05");
    state = restTransition(state, "plus", START + 21_000);
    expect(
      screenModelFrom(state.screen, { now: START + 21_000, contentWidth: 350 }).rest
        ?.timeText,
    ).toBe("01:20");
    // pular 40 s depois de começar (10 s pausado): 30 s de descanso de verdade
    state = restTransition(state, "skip", START + 41_000);
    expect(state.screen.progress.rest).toBeNull();
    expect(state.screen.pendingRestActual).toBe(30);
    const next = completeCurrentSet(state, { now: START + 50_000, newId: ids() });
    const add = next.queue.ops.filter((op) => op.kind === "ADD_SET").at(-1);
    expect(add?.payload.restSecondsActual).toBe(30);
    expect(next.screen.pendingRestActual).toBeNull();
  });

  it("último descanso do exercício: só avança ao acabar ou pular, com o rascunho do próximo", () => {
    let state = started();
    state = completeCurrentSet(state, { now: START + 1000, newId: ids() });
    state = restTransition(state, "skip", START + 2000);
    state = completeCurrentSet(state, { now: START + 60_000, newId: ids() });
    const resting = screenModelFrom(state.screen, {
      now: START + 60_000,
      contentWidth: 350,
    });
    expect(resting.exercise.name).toBe("Supino reto");
    expect(resting.rows.map((row) => row.state)).toEqual(["done", "done"]);
    expect(resting.next).toBeNull();
    expect(resting.rest).toMatchObject({
      nextTitle: "Crucifixo inclinado",
      nextDetail: "Série 1 · 20 kg × 12",
    });
    const after = restTransition(state, "skip", START + 70_000);
    const model = screenModelFrom(after.screen, {
      now: START + 70_000,
      contentWidth: 350,
    });
    expect(model.counter).toBe("Exercício 2 de 2");
    expect(model.exercise.name).toBe("Crucifixo inclinado");
    expect(model.exercise.lastTime).toBeNull();
    expect(model.activeSet).toEqual({ loadKg: 20, loadUnit: "KG", reps: 12 });
    const next = completeCurrentSet(after, { now: START + 80_000, newId: ids() });
    const add = next.queue.ops.filter((op) => op.kind === "ADD_SET").at(-1);
    expect(add?.payload).toMatchObject({
      workoutTemplateVersionExerciseId: "ex-2",
      setNumber: 1,
      repsCompleted: 12,
      loadKg: 20,
    });
  });

  it("última série do último exercício: sem descanso, Encerrar treino; encerrar não duplica", () => {
    let state = started();
    for (let index = 0; index < 5; index += 1) {
      state = completeCurrentSet(state, {
        now: START + 1000 + index * 10_000,
        newId: ids(),
      });
      state = restTransition(state, "skip", START + 2000 + index * 10_000);
    }
    const model = screenModelFrom(state.screen, {
      now: START + 50_000,
      contentWidth: 350,
    });
    expect(model.primary).toEqual({ kind: "finish-workout", label: "Encerrar treino" });
    expect(model.rest).toBeNull();
    const first = endWorkout(state, { now: START + 55_000, newId: ids() });
    expect(first.needsConfirm).toBe(false);
    expect(first.state.queue.closing).toBe(true);
    const complete = first.state.queue.ops.at(-1);
    expect(complete?.kind).toBe("COMPLETE_SESSION");
    expect(complete?.payload.activeDurationSeconds).toBe(55);
    const again = endWorkout(first.state, { now: START + 56_000, newId: ids() });
    expect(again.state).toBe(first.state);
    expect(
      again.state.queue.ops.filter((op) => op.kind === "COMPLETE_SESSION"),
    ).toHaveLength(1);
    expect(sessionFinished(first.state.queue)).toBe(false);
  });

  it("encerrar com série stuck: espera confirmação; confirmada, encerra e guarda closeConfirmed", () => {
    let state = completeCurrentSet(started(), { now: START + 1000, newId: ids() });
    // servidor recusou a série: stuck
    state = {
      ...state,
      queue: {
        ...state.queue,
        ops: state.queue.ops.map((op) =>
          op.kind === "ADD_SET"
            ? { ...op, state: "stuck" as const, code: "SERIES_REJECTED" }
            : op,
        ),
      },
    };
    expect(hasStuck(state.queue)).toBe(true);
    const waiting = endWorkout(state, { now: START + 5000, newId: ids() });
    expect(waiting.needsConfirm).toBe(true);
    expect(waiting.state).toBe(state);
    expect(waiting.state.queue.ops.some((op) => op.kind === "COMPLETE_SESSION")).toBe(
      false,
    );
    const confirmed = endWorkout(state, {
      now: START + 5000,
      newId: ids(),
      confirm: true,
    });
    expect(confirmed.needsConfirm).toBe(false);
    expect(confirmed.state.queue.closeConfirmed).toBe(true);
    expect(confirmed.state.queue.ops.some((op) => op.kind === "COMPLETE_SESSION")).toBe(
      true,
    );
    // tentar de novo devolve a série a pending uma vez
    const retried = retrySession(state);
    expect(retried.queue.ops.find((op) => op.kind === "ADD_SET")?.state).toBe("pending");
    expect(retried.queue.conflictAttempts).toBe(0);
  });

  it("ajustes de carga e repetições: passos e mínimos", () => {
    let state = started();
    state = adjustDraft(state, "load", 1);
    expect(currentSetValues(state.screen)?.values.loadKg).toBe(82.5);
    state = adjustDraft(state, "load", -3);
    expect(currentSetValues(state.screen)?.values.loadKg).toBe(75);
    state = adjustDraft(state, "reps", -20);
    expect(currentSetValues(state.screen)?.values.reps).toBe(1);
    state = adjustDraft(state, "reps", 2);
    expect(currentSetValues(state.screen)?.values.reps).toBe(3);
    // 0 séries não entra no plano
    const zero = createScreenState(
      { name: "X", exercises: [exercise({ sets: 0 }), exercise({ sets: 2 })] },
      START,
    );
    expect(zero.plan.exercises).toHaveLength(1);
    expect(zero.progress.exercises).toHaveLength(1);
  });
});

describe("aviso da tela (Adendo 7)", () => {
  const base = () => started().queue;
  const withOp = (state: "pending" | "stuck", code: string | null) => {
    const queue = base();
    const op = queue.ops[0];
    return { ...queue, ops: [{ ...op, state, code }] };
  };

  it("não guardou no aparelho nunca diz 'Série guardada no aparelho'", () => {
    const notice = buildScreenNotice({
      queue: withOp("pending", null),
      sendStatus: "retry",
      saveFailed: true,
    });
    expect(notice?.tone).toBe("danger");
    expect(notice?.title).toBe("Não foi possível guardar no aparelho.");
    expect(notice?.title).not.toContain("Série guardada");
  });

  it("sem internet de verdade: Série guardada no aparelho + Enviaremos quando a internet voltar", () => {
    const notice = buildScreenNotice({
      queue: withOp("pending", null),
      sendStatus: "retry",
      saveFailed: false,
    });
    expect(notice).toEqual({
      tone: "info",
      title: "Série guardada no aparelho.",
      body: "Enviaremos quando a internet voltar.",
    });
    expect(
      buildScreenNotice({
        queue: {
          ...base(),
          ops: [
            ...base().ops,
            { ...base().ops[0], opId: "op-2", kind: "ADD_SET", dedupeKey: "add:ex-1:1" },
          ],
        },
        sendStatus: "idle",
        saveFailed: false,
      })?.title,
    ).toBe("Série guardada no aparelho.");
  });

  it("401/403 pede para entrar de novo; outro 4xx avisa que não foi aceita", () => {
    const relogin = buildScreenNotice({
      queue: withOp("pending", null),
      sendStatus: "relogin",
      saveFailed: false,
    });
    expect(relogin?.tone).toBe("warning");
    expect(relogin?.title).toContain("Entre de novo");
    expect(relogin?.body).not.toContain("internet");
    const refused = buildScreenNotice({
      queue: withOp("pending", null),
      sendStatus: "refused",
      saveFailed: false,
    });
    expect(refused?.tone).toBe("danger");
    expect(refused?.title).toContain("não foram aceitas");
    expect(refused?.body).not.toContain("internet");
  });

  it("série stuck (recusada ou sessão fechada em outro aparelho) avisa e continua guardada", () => {
    const rejected = buildScreenNotice({
      queue: withOp("stuck", "SERIES_REJECTED"),
      sendStatus: "ok",
      saveFailed: false,
    });
    expect(rejected?.title).toBe("Série não aceita pelo servidor.");
    const closed = buildScreenNotice({
      queue: withOp("stuck", "SESSION_CLOSED"),
      sendStatus: "ok",
      saveFailed: false,
    });
    expect(closed?.title).toContain("encerrado ou cancelado em outro aparelho");
    expect(closed?.title).not.toContain("internet");
  });

  it("envio em dia sem pendência não mostra aviso nenhum", () => {
    expect(
      buildScreenNotice({ queue: base(), sendStatus: "ok", saveFailed: false }),
    ).toBeNull();
    const done = { ...base(), closing: true, ops: [] };
    expect(sessionFinished(done)).toBe(true);
    expect(sessionFinished(base())).toBe(false);
  });
});

describe("Adendo 9 — controles CARGA e REPETIÇÕES na B1.c", () => {
  const rangePlan: WorkoutPlan = {
    name: "Peito",
    exercises: [
      exercise({
        templateExerciseId: "ex-1",
        sourceExerciseId: "src-1",
        name: "Supino reto",
        sets: 2,
        repsMin: 8,
        repsMax: 12,
        loadKg: 20,
        lastTime: "Última vez: 25 kg × 11",
        lastPerform: { reps: 11, loadKg: 25 },
      }),
      exercise({
        templateExerciseId: "ex-2",
        sourceExerciseId: "src-2",
        name: "Crucifixo",
        sets: 2,
        repsMin: 8,
        repsMax: 12,
        loadKg: null,
        lastTime: null,
      }),
    ],
  };

  function startedRange(now = START) {
    return newSessionState({
      studentId: "aluno-1",
      sessionId: "sess-1",
      opId: "op-create",
      assignmentId: "assign-1",
      planItemId: "item-1",
      scheduledDate: "2026-12-30",
      plan: rangePlan,
      now,
    });
  }

  it("faixa 8–12 com Última vez dentro: controles começam em 11 e na carga sugerida (20)", () => {
    const state = startedRange();
    expect(currentSetValues(state.screen)?.values).toEqual({ loadKg: 20, reps: 11 });
    const model = screenModelFrom(state.screen, { now: START, contentWidth: 350 });
    expect(model.activeSet).toEqual({ loadKg: 20, loadUnit: "KG", reps: 11 });
  });

  it("grava o que está nos controles (faixa incluída) e a série seguinte repete a anterior", () => {
    let state = startedRange();
    state = adjustDraft(state, "load", 1);
    state = adjustDraft(state, "reps", -1);
    expect(currentSetValues(state.screen)?.values).toEqual({ loadKg: 22.5, reps: 10 });
    state = completeCurrentSet(state, { now: START + 1000, newId: ids() });
    const first = state.queue.ops.filter((op) => op.kind === "ADD_SET").at(-1);
    expect(first?.payload).toMatchObject({ repsCompleted: 10, loadKg: 22.5 });
    state = restTransition(state, "skip", START + 2000);
    // série 2 do mesmo exercício: parte da série 1 (22,5 kg × 10) e aceita ajuste
    state = adjustDraft(state, "reps", 2);
    expect(currentSetValues(state.screen)?.values).toEqual({ loadKg: 22.5, reps: 12 });
    state = completeCurrentSet(state, { now: START + 60_000, newId: ids() });
    const second = state.queue.ops.filter((op) => op.kind === "ADD_SET").at(-1);
    expect(second?.payload).toMatchObject({
      setNumber: 2,
      repsCompleted: 12,
      loadKg: 22.5,
    });
  });

  it("sem carga conhecida: controles em null (tela mostra –), grava loadKg null; primeiro + começa do 0", () => {
    let state = startedRange();
    for (const step of [1000, 60_000, 61_000]) {
      state = completeCurrentSet(state, { now: START + step, newId: ids() });
      state = restTransition(state, "skip", START + step + 500);
    }
    // exercício 2 (Crucifixo): carga livre, sem Última vez
    expect(state.screen.progress.currentExerciseIndex).toBe(1);
    expect(currentSetValues(state.screen)?.values).toEqual({ loadKg: null, reps: 8 });
    const model = screenModelFrom(state.screen, {
      now: START + 70_000,
      contentWidth: 350,
    });
    expect(model.activeSet).toEqual({ loadKg: null, loadUnit: "KG", reps: 8 });
    // "−" em null fica null; primeiro "+" começa do 0
    expect(adjustDraft(state, "load", -1)).toBe(state);
    const plus = adjustDraft(state, "load", 1);
    expect(currentSetValues(plus.screen)?.values.loadKg).toBe(2.5);
    const completed = completeCurrentSet(plus, { now: START + 80_000, newId: ids() });
    const add = completed.queue.ops.filter((op) => op.kind === "ADD_SET").at(-1);
    expect(add?.payload.loadKg).toBe(2.5);
    // sem ajuste nenhum, o ADD_SET sai sem carga (null), nunca 0
    const noLoad = completeCurrentSet(state, { now: START + 80_000, newId: ids() });
    const raw = noLoad.queue.ops.filter((op) => op.kind === "ADD_SET").at(-1);
    expect(raw?.payload.loadKg).toBeUndefined();
    expect(raw?.payload.workoutTemplateVersionExerciseId).toBe("ex-2");
  });

  it("o ajuste não se perde ao reabrir, não vaza para outro exercício e Última vez tardia não o troca", () => {
    let state = startedRange();
    state = adjustDraft(state, "load", 2); // 20 + 5 = 25
    state = adjustDraft(state, "reps", 3); // 11 + 3 = 14 (acima da faixa: o aluno mandou)
    expect(currentSetValues(state.screen)?.values).toEqual({ loadKg: 25, reps: 14 });
    // fecha e reabre antes de concluir
    const reopened = parseStoredScreen(serializeScreen(state.screen));
    if (!reopened) throw new Error("esperava estado guardado");
    expect(currentSetValues(reopened)?.values).toEqual({ loadKg: 25, reps: 14 });
    const model = screenModelFrom(reopened, { now: START + 5000, contentWidth: 350 });
    expect(model.activeSet).toEqual({ loadKg: 25, loadUnit: "KG", reps: 14 });
    // "Última vez" que chega depois não troca o valor ajustado
    const withLastTime: StoredScreen = {
      ...reopened,
      plan: {
        ...reopened.plan,
        exercises: reopened.plan.exercises.map((item, index) =>
          index === 0 ? { ...item, lastPerform: { reps: 9, loadKg: 30 } } : item,
        ),
      },
    };
    expect(currentSetValues(withLastTime)?.values).toEqual({ loadKg: 25, reps: 14 });
    // conclui a série 1 e pula o descanso: a série 2 parte da série 1 registrada
    const next = restTransition(
      completeCurrentSet(state, { now: START + 1000, newId: ids() }),
      "skip",
      START + 2000,
    );
    expect(currentSetValues(next.screen)?.values).toEqual({ loadKg: 25, reps: 14 });
    const adjustedSecond = adjustDraft(next, "reps", -1);
    expect(currentSetValues(adjustedSecond.screen)?.values).toEqual({
      loadKg: 25,
      reps: 13,
    });
    // e o exercício seguinte não herda o ajuste do primeiro
    let finishedFirst = completeCurrentSet(adjustedSecond, {
      now: START + 60_000,
      newId: ids(),
    });
    finishedFirst = restTransition(finishedFirst, "skip", START + 61_000);
    expect(finishedFirst.screen.progress.currentExerciseIndex).toBe(1);
    expect(currentSetValues(finishedFirst.screen)?.values).toEqual({
      loadKg: null,
      reps: 8,
    });
  });
});

describe("Adendo 10 (5.1) — repetições sem valor", () => {
  const noReps: WorkoutPlan = {
    name: "Prancha",
    exercises: [
      exercise({
        templateExerciseId: "ex-1",
        sourceExerciseId: "src-1",
        name: "Prancha",
        sets: 2,
        repsMin: 0,
        repsMax: 0,
        loadKg: null,
        lastTime: null,
      }),
    ],
  };
  const stateNoReps = () =>
    newSessionState({
      studentId: "aluno-1",
      sessionId: "sess-1",
      opId: "op-create",
      assignmentId: "assign-1",
      planItemId: "item-1",
      scheduledDate: "2026-12-30",
      plan: noReps,
      now: START,
    });

  it("repetições em –: Concluir série não grava, não entra na fila e o descanso não começa", () => {
    const state = stateNoReps();
    expect(currentSetValues(state.screen)?.values).toEqual({ loadKg: null, reps: null });
    expect(missingReps(state)).toBe(true);
    const blocked = completeCurrentSet(state, { now: START + 1000, newId: ids() });
    expect(blocked).toBe(state);
    expect(blocked.queue.ops.filter((op) => op.kind === "ADD_SET")).toHaveLength(0);
    expect(blocked.screen.progress.rest).toBeNull();
    expect(blocked.screen.progress.exercises[0].doneSets).toBe(0);
    expect(blocked.screen.recorded[0]).toEqual([]);
  });

  it("primeiro + começa em 1: o aviso some e a série grava com o valor informado", () => {
    const state = stateNoReps();
    const minus = adjustDraft(state, "reps", -1);
    expect(minus).toBe(state);
    const plus = adjustDraft(state, "reps", 1);
    expect(currentSetValues(plus.screen)?.values).toEqual({ loadKg: null, reps: 1 });
    expect(missingReps(plus)).toBe(false);
    const done = completeCurrentSet(plus, { now: START + 2000, newId: ids() });
    const add = done.queue.ops.filter((op) => op.kind === "ADD_SET").at(-1);
    expect(add?.payload.repsCompleted).toBe(1);
    expect(add?.payload.loadKg).toBeUndefined();
    expect(done.screen.progress.rest).not.toBeNull();
    expect(done.screen.progress.exercises[0].doneSets).toBe(1);
  });

  it("série sem repetições já na fila (dado antigo): recusada com o aviso existente, não some nem trava", () => {
    const state = stateNoReps();
    const queued = enqueueAddSet(state.queue, {
      opId: "op-add-antiga",
      setLogId: "set-antiga",
      setNumber: 1,
      workoutTemplateVersionExerciseId: "ex-1",
      repsCompleted: null,
      loadKg: null,
      recordedAt: "2026-12-29T09:00:00.000Z",
    });
    const op = queued.ops.find((item) => item.opId === "op-add-antiga");
    expect(op?.payload.repsCompleted).toBeUndefined();
    // API respondeu rejected/PAYLOAD_INVALID: fica stuck, guardada
    const stuck = {
      ...queued,
      ops: queued.ops.map((item) =>
        item.opId === "op-add-antiga"
          ? { ...item, state: "stuck" as const, code: "PAYLOAD_INVALID" }
          : item,
      ),
    };
    expect(stuck.ops.some((item) => item.opId === "op-add-antiga")).toBe(true);
    expect(
      buildScreenNotice({ queue: stuck, sendStatus: "ok", saveFailed: false }),
    ).toEqual({
      tone: "danger",
      title: "Série não aceita pelo servidor.",
      body: "Ela continua guardada no aparelho e não será reenviada sozinha.",
    });
  });
});

describe("5.4 (revisão) — retomada, crash entre gravações e estado guardado inválido", () => {
  it("pickStoredQueue: prefere a fila aberta; encerrada só com stuck não prende o aluno", () => {
    const open = started().queue;
    const closedStuck = {
      ...open,
      sessionId: "sess-2",
      closing: true,
      ops: open.ops.map((op) => ({
        ...op,
        state: "stuck" as const,
        code: "PAYLOAD_INVALID",
      })),
    };
    const closedPending = {
      ...open,
      sessionId: "sess-3",
      closing: true,
    };
    expect(pickStoredQueue([])).toBeNull();
    expect(pickStoredQueue([closedStuck])).toBeNull();
    expect(pickStoredQueue([closedStuck, closedPending])?.sessionId).toBe("sess-3");
    expect(pickStoredQueue([closedStuck, open])?.sessionId).toBe("sess-1");
  });

  it("crash entre gravar a fila e a tela: Concluir série avança a tela sem criar outra operação", () => {
    const state = started();
    const withOp = completeCurrentSet(state, { now: START + 1000, newId: ids() });
    // simula a queda: a fila já tem a chave da série 1, a tela ainda está como antes
    const crashed = { queue: withOp.queue, screen: state.screen };
    const before = crashed.queue.ops.length;
    const healed = completeCurrentSet(crashed, { now: START + 5000, newId: ids() });
    expect(healed.queue.ops).toHaveLength(before); // nenhuma operação nova
    expect(healed.queue).toEqual(withOp.queue);
    expect(healed.screen.progress.exercises[0].doneSets).toBe(1);
    expect(healed.screen.recorded[0]).toEqual([
      { setNumber: 1, repsCompleted: 10, loadKg: 80, loadUnit: "KG" },
    ]);
    expect(healed.screen.progress.rest).not.toBeNull();
    // e o toque duplo em seguida continua sem duplicar
    expect(completeCurrentSet(healed, { now: START + 5200, newId: ids() })).toBe(healed);
  });

  it("parseStoredScreen recusa estado incoerente (não derruba a tela)", () => {
    const screen = createScreenState(plan, START);
    const good = JSON.parse(serializeScreen(screen));
    expect(parseStoredScreen(JSON.stringify(good))).not.toBeNull();
    const wrongCount = {
      ...good,
      progress: { ...good.progress, exercises: good.progress.exercises.slice(1) },
    };
    expect(parseStoredScreen(JSON.stringify(wrongCount))).toBeNull();
    const wrongIndex = {
      ...good,
      progress: { ...good.progress, currentExerciseIndex: 9 },
    };
    expect(parseStoredScreen(JSON.stringify(wrongIndex))).toBeNull();
    const wrongRecorded = { ...good, recorded: [] };
    expect(parseStoredScreen(JSON.stringify(wrongRecorded))).toBeNull();
    const wrongDone = {
      ...good,
      progress: {
        ...good.progress,
        exercises: [{ totalSets: 2, doneSets: 5 }, good.progress.exercises[1]],
      },
    };
    expect(parseStoredScreen(JSON.stringify(wrongDone))).toBeNull();
  });
});

describe("Adendo 11 — séries recusadas / não gravadas na linha e aviso da aba Hoje", () => {
  it("stuckSetNotices: exercício, número da série, carga e repetições", () => {
    const state = started();
    const withAdds = completeCurrentSet(state, { now: START + 1000, newId: ids() });
    const rejected: typeof withAdds.queue = {
      ...withAdds.queue,
      ops: withAdds.queue.ops.map((op) =>
        op.kind === "ADD_SET"
          ? { ...op, state: "stuck" as const, code: "PAYLOAD_INVALID" }
          : op,
      ),
    };
    const notices = stuckSetNotices(rejected, (id) =>
      id === "ex-1" ? "Supino reto" : null,
    );
    expect(notices).toHaveLength(1);
    expect(notices[0].text).toBe("Supino reto · Série 1 · 80 kg × 10");
    expect(notices[0].setNumber).toBe(1);
    // carga nula e sem nome conhecido
    const noLoad = {
      ...rejected,
      ops: rejected.ops.map((op) =>
        op.kind === "ADD_SET"
          ? {
              ...op,
              payload: { ...op.payload, loadKg: undefined },
              dedupeKey: op.dedupeKey,
            }
          : op,
      ),
    };
    expect(stuckSetNotices(noLoad, () => null)[0].text).toBe(
      "Exercício · Série 1 · 10 repetições",
    );
    // operação pendente não entra
    expect(stuckSetNotices(withAdds.queue, () => "Supino reto")).toEqual([]);
  });

  it("screenModelFrom: linha vira Recusada (fila stuck) ou Não gravada (falhou no aparelho)", () => {
    const state = completeCurrentSet(started(), { now: START + 1000, newId: ids() });
    const resting = restTransition(state, "skip", START + 2000);
    const rejected = {
      ...resting.queue,
      ops: resting.queue.ops.map((op) =>
        op.kind === "ADD_SET"
          ? { ...op, state: "stuck" as const, code: "PAYLOAD_INVALID" }
          : op,
      ),
    };
    const model = screenModelFrom(resting.screen, {
      now: START + 3000,
      contentWidth: 350,
      queue: rejected,
    });
    expect(model.rows[0]).toMatchObject({ number: 1, state: "done", status: "rejected" });
    const unsaved = screenModelFrom(resting.screen, {
      now: START + 3000,
      contentWidth: 350,
      queue: resting.queue,
      unsavedSetNumber: 2,
    });
    expect(unsaved.rows[0].status).toBe("done");
    expect(unsaved.rows[1]).toMatchObject({
      number: 2,
      state: "current",
      status: "unsaved",
    });
  });
});

describe("12.5.3 — aviso de série recusada nunca mostra Série NaN", () => {
  it("ignora operação ADD_SET stuck sem setNumber válido", () => {
    const base = started().queue;
    const bad = {
      ...base,
      ops: base.ops.map((op) =>
        op.kind === "ADD_SET"
          ? {
              ...op,
              state: "stuck" as const,
              code: "PAYLOAD_INVALID",
              payload: { ...op.payload, setNumber: undefined },
            }
          : op,
      ),
    };
    expect(stuckSetNotices(bad, () => "Supino reto")).toEqual([]);
    const wrongType = {
      ...base,
      ops: base.ops.map((op) =>
        op.kind === "ADD_SET"
          ? {
              ...op,
              state: "stuck" as const,
              code: "PAYLOAD_INVALID",
              payload: { ...op.payload, setNumber: "abc" },
            }
          : op,
      ),
    };
    expect(stuckSetNotices(wrongType, () => "Supino reto")).toEqual([]);
  });
});
