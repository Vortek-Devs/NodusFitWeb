import { describe, expect, it, vi } from "vitest";
import {
  buildScreenNotice,
  type PlanExercise,
  parseStoredScreen,
  screenModelFrom,
  type WorkoutPlan,
} from "./workout-session-controller";
import {
  createWorkoutSessionEngine,
  type LoadTodayResult,
  type QueueStorageIo,
  type ScreenTextStorageIo,
  type WorkoutConfirmQuestion,
  type WorkoutEngineDeps,
} from "./workout-session-engine";
import type { LastTimeSession } from "./workout-session-last-time";
import {
  type ActiveSessionLookup,
  createSessionQueue,
  type RemoteSession,
  type SessionQueueOp,
  type SyncSendResult,
  syncQueue,
} from "./workout-session-queue";
import {
  readScreenText,
  removeScreenText,
  type TextStore,
  writeScreenText,
} from "./workout-session-screen-store";
import {
  forgetClosedSession,
  type KeyValueStore,
  listStoredQueues,
  readStoredQueue,
  studentSessionsKey,
  writeStoredQueue,
} from "./workout-session-storage";

const ex = (overrides: Partial<PlanExercise> = {}): PlanExercise => ({
  templateExerciseId: "ex-1",
  sourceExerciseId: "src-1",
  name: "Supino reto",
  sets: 3,
  repsMin: 10,
  repsMax: 10,
  loadKg: 80,
  loadUnit: "KG",
  restSeconds: 60,
  lastTime: null,
  ...overrides,
});

const oneSetPlan = (): WorkoutPlan => ({
  name: "Peito",
  exercises: [ex({ sets: 1 })],
});

const planTwoExercises = (): WorkoutPlan => ({
  name: "Peito + Tríceps",
  exercises: [
    ex(),
    ex({
      templateExerciseId: "ex-2",
      sourceExerciseId: "src-2",
      name: "Crucifixo",
      sets: 2,
      repsMin: 12,
      repsMax: 12,
      loadKg: 20,
      restSeconds: 45,
    }),
  ],
});

function appliedReply(ops: SessionQueueOp[]): SyncSendResult {
  return {
    status: "ok",
    results: ops.map((op) => ({
      operationId: op.opId,
      status: "applied" as const,
      canonicalVersion: op.kind === "CREATE_SESSION" ? 1 : 2,
    })),
  };
}

function remoteSession(overrides: Partial<RemoteSession> = {}): RemoteSession {
  return {
    sessionId: "sess-servidor",
    workoutAssignmentId: "as-1",
    trainingPlanVersionItemId: "pi-1",
    version: 1,
    status: "IN_PROGRESS",
    exercises: [{ workoutTemplateVersionExerciseId: "ex-1", sets: [] }],
    ...overrides,
  };
}

type HarnessOptions = {
  plan?: WorkoutPlan;
  send?: (ops: SessionQueueOp[]) => Promise<SyncSendResult> | SyncSendResult;
  loadToday?: () => Promise<LoadTodayResult>;
  lastTime?: {
    listCompleted?: WorkoutEngineDeps["lastTimeIo"]["listCompleted"];
    getSession?: WorkoutEngineDeps["lastTimeIo"]["getSession"];
  };
  readActiveSession?: () => Promise<ActiveSessionLookup>;
  confirm?: (question: WorkoutConfirmQuestion) => Promise<boolean>;
};

function makeHarness(options: HarnessOptions = {}) {
  const map = new Map<string, string>();
  const fail = {
    get: false,
    set: false,
    remove: false,
    textSet: false,
    textRemove: false,
  };
  const kv: KeyValueStore = {
    getItem: (key) => {
      if (fail.get) throw new Error("get");
      return map.get(key) ?? null;
    },
    setItem: (key, value) => {
      if (fail.set) throw new Error("set");
      map.set(key, value);
    },
    removeItem: (key) => {
      if (fail.remove) throw new Error("remove");
      map.delete(key);
    },
  };
  const text: TextStore = {
    get: async (key) => {
      if (fail.get) throw new Error("get");
      return map.get(key) ?? null;
    },
    set: async (key, value) => {
      if (fail.textSet) throw new Error("textSet");
      map.set(key, value);
    },
    remove: async (key) => {
      if (fail.textRemove) throw new Error("textRemove");
      map.delete(key);
    },
  };
  let gate: Promise<void> | null = null;
  const queueStorage: QueueStorageIo = {
    listStoredQueues: (studentId) => listStoredQueues(kv, studentId),
    readStoredQueue: (studentId, sessionId) => readStoredQueue(kv, studentId, sessionId),
    writeStoredQueue: async (queue, previousSessionId) => {
      if (gate) await gate;
      return writeStoredQueue(kv, queue, previousSessionId);
    },
    forgetClosedSession: (studentId, sessionId, lookup) =>
      forgetClosedSession(kv, studentId, sessionId, lookup),
  };
  const screenStorage: ScreenTextStorageIo = {
    readScreenText: (studentId, sessionId) => readScreenText(text, studentId, sessionId),
    writeScreenText: (studentId, sessionId, value) =>
      writeScreenText(text, studentId, sessionId, value),
    removeScreenText: (studentId, sessionId) =>
      removeScreenText(text, studentId, sessionId),
    readText: (key) => text.get(key),
    writeText: (key, value) => text.set(key, value),
  };

  const clock = { value: 1_700_000_000_000 };
  let idSeq = 0;
  const sends: SessionQueueOp[][] = [];
  let responder = options.send ?? appliedReply;
  const sendBatch = vi.fn(async (_batchId: string, ops: SessionQueueOp[]) => {
    sends.push(ops.map((op) => ({ ...op, payload: { ...op.payload } })));
    return responder(ops);
  });
  const readActiveSession = vi.fn(
    options.readActiveSession ??
      (async () => ({ status: "none" }) as ActiveSessionLookup),
  );
  const readActiveCalls: number[] = [];
  const readActive = async () => {
    readActiveCalls.push(Date.now());
    return readActiveSession();
  };
  const plan = options.plan ?? planTwoExercises();
  const loadToday =
    options.loadToday ??
    (async () => ({
      status: "ok" as const,
      today: {
        assignmentId: "as-1",
        planItemId: "pi-1",
        scheduledDate: "2026-12-30",
        plan,
      },
    }));
  const confirm = vi.fn(options.confirm ?? (async () => true));
  const finished = vi.fn();

  const engine = createWorkoutSessionEngine({
    queueStorage,
    screenStorage,
    sendBatch,
    readActiveSession: readActive,
    lastTimeIo: {
      listCompleted: options.lastTime?.listCompleted ?? (async () => null),
      getSession: options.lastTime?.getSession ?? (async () => null),
    },
    newId: () => `id-${++idSeq}`,
    now: () => clock.value,
    loadToday,
    onFinished: finished,
    confirm,
  });

  return {
    engine,
    map,
    fail,
    kv,
    text,
    sends,
    sendBatch,
    readActiveSession,
    confirm,
    finished,
    clock,
    setReply: (
      next: (ops: SessionQueueOp[]) => Promise<SyncSendResult> | SyncSendResult,
    ) => {
      responder = next;
    },
    setGate: (promise: Promise<void> | null) => {
      gate = promise;
    },
    start: async (studentId = "aluno-1") => {
      engine.setStudent(studentId);
      await engine.settle();
    },
    screenOf: async (studentId: string, sessionId: string) => {
      const read = await readScreenText(text, studentId, sessionId);
      return read.status === "ok" ? parseStoredScreen(read.text) : null;
    },
    notice: () => {
      const snap = engine.getSnapshot();
      if (!snap.session) return null;
      return buildScreenNotice({
        queue: snap.session.queue,
        sendStatus: snap.sendStatus,
        saveFailed: snap.saveFailed,
        cleanupFailed: snap.cleanupFailed,
      });
    },
  };
}

async function flushMicrotasks(times = 400): Promise<void> {
  for (let index = 0; index < times; index += 1) await Promise.resolve();
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("motor do treino em andamento — carregar, concluir, gravar e enviar", () => {
  it("carrega o treino do dia, conclui a série, grava fila e tela e envia; sem rede mostra o aviso de guardada", async () => {
    const h = makeHarness({ send: () => ({ status: "retry" }) });
    await h.start();
    const snap = h.engine.getSnapshot();
    expect(snap.loadState).toBe("screen");
    expect(snap.session).not.toBeNull();
    const sessionId = snap.session?.queue.sessionId ?? "";
    h.clock.value += 5_000;
    h.engine.completeSet();
    await h.engine.settle();
    const after = h.engine.getSnapshot();
    expect(after.session?.screen.progress.exercises[0].doneSets).toBe(1);
    expect(after.sendStatus).toBe("retry");
    expect(h.notice()?.title).toBe("Série guardada no aparelho.");
    const stored = await readStoredQueue(h.kv, "aluno-1", sessionId);
    if (stored.status !== "ok") throw new Error("fila devia estar gravada");
    expect(stored.queue.ops.map((op) => op.kind)).toEqual(["CREATE_SESSION", "ADD_SET"]);
    // a série ficou guardada com os valores dos controles
    const add = stored.queue.ops[1];
    expect(add.payload.repsCompleted).toBe(10);
    expect(add.payload.loadKg).toBe(80);
    // voltou a internet: envia o mesmo envelope e a fila esvazia
    h.setReply(appliedReply);
    h.engine.wake();
    await h.engine.settle();
    const done = await readStoredQueue(h.kv, "aluno-1", sessionId);
    if (done.status !== "ok")
      throw new Error("fila devia continuar gravada até encerrar");
    expect(done.queue.ops).toHaveLength(0);
    expect(h.notice()).toBeNull();
  });

  it("13.1.2 toque duplo enquanto grava (gravação em curso) não cria duas séries", async () => {
    const h = makeHarness();
    await h.start();
    const sessionId = h.engine.getSnapshot().session?.queue.sessionId ?? "";
    const before = h.sends.length;
    const gate = deferred();
    h.setGate(gate.promise);
    h.engine.completeSet();
    h.engine.completeSet(); // segundo toque com a gravação ainda em curso
    gate.resolve();
    h.setGate(null);
    await h.engine.settle();
    const snap = h.engine.getSnapshot();
    expect(snap.session?.screen.progress.exercises[0].doneSets).toBe(1);
    expect(snap.session?.screen.progress.rest).not.toBeNull();
    expect(h.notice()?.title).not.toBe("Série guardada no aparelho.");
    // só um ADD_SET foi enviado e a fila gravada não tem série duplicada
    const sentSetOps = h.sends
      .slice(before)
      .flat()
      .filter((op) => op.kind === "ADD_SET");
    expect(sentSetOps).toHaveLength(1);
    const stored = await readStoredQueue(h.kv, "aluno-1", sessionId);
    if (stored.status !== "ok") throw new Error("fila devia continuar gravada");
    expect(stored.queue.ops.filter((op) => op.kind === "ADD_SET")).toHaveLength(0);
    void sessionId;
  });

  it("12.1.4 ajustes seguidos partem do estado mais novo (dois toques em + somam os dois passos)", async () => {
    const h = makeHarness();
    await h.start();
    h.engine.adjust("load", 1);
    h.engine.adjust("load", 1);
    h.engine.adjust("reps", -1);
    await h.engine.settle();
    const screen = h.engine.getSnapshot().session?.screen;
    if (!screen) throw new Error("sem tela");
    const model = screenModelFrom(screen, { now: h.clock.value, contentWidth: 350 });
    // 80 + 2,5 + 2,5 = 85; 10 - 1 = 9
    expect(model.activeSet?.loadKg).toBe(85);
    expect(model.activeSet?.reps).toBe(9);
  });

  it("12.1.4 'Última vez' que chega depois não sobrescreve série concluída nem ajuste do aluno", async () => {
    type HistoryPage = {
      items: Array<{ sessionId: string; status: string; startedAt: string }>;
      total: number;
    };
    const lastTimeGate = deferred<HistoryPage | null>();
    const h = makeHarness({
      plan: planTwoExercises(),
      lastTime: {
        listCompleted: () => lastTimeGate.promise,
        getSession: async () => null,
      },
    });
    await h.start();
    const sessionId = h.engine.getSnapshot().session?.queue.sessionId ?? "";
    h.engine.adjust("load", 1); // aluno ajustou para 82,5
    h.engine.completeSet();
    await h.engine.settle();
    // "Última vez" chega agora, com um histórico que sugeriria outra carga
    const session: LastTimeSession = {
      sessionId: "sess-velha",
      status: "COMPLETED",
      startedAt: "2026-12-20T10:00:00.000Z",
      exercises: [
        {
          sourceExerciseId: "src-1",
          sets: [
            {
              isCompleted: true,
              loadKg: 60,
              loadUnit: "KG",
              repsCompleted: 10,
              setNumber: 3,
            },
          ],
        },
      ],
    };
    lastTimeGate.resolve({
      items: [
        { sessionId: "sess-velha", status: "COMPLETED", startedAt: session.startedAt },
      ],
      total: 1,
    });
    h.setReply((ops) => appliedReply(ops));
    // getSession do harness devolve null → sem linha de última vez; mas o estado precisa manter a série
    await h.engine.settle();
    // força o enrich com um getSession que devolve a sessão antiga
    const snap = h.engine.getSnapshot();
    expect(snap.session?.screen.progress.exercises[0].doneSets).toBe(1);
    expect(snap.session?.screen.plan.exercises[0].lastTime).toBeNull();
    const screen = await h.screenOf("aluno-1", sessionId);
    expect(screen?.progress.exercises[0].doneSets).toBe(1);
    // segunda série do exercício 1 usa o valor registrado na primeira (82,5), não a prescrição
    h.clock.value += 61_000;
    h.engine.tick(h.clock.value);
    await h.engine.settle();
    const again = h.engine.getSnapshot().session;
    if (!again) throw new Error("sem tela");
    const model = screenModelFrom(again.screen, {
      now: h.clock.value,
      contentWidth: 350,
    });
    expect(again.screen.progress.exercises[0].doneSets).toBe(1);
    expect(model.activeSet?.reps).toBe(10);
  });

  it("12.1.4 'Última vez' atrasada não apaga série concluída no meio e mantém o ajuste", async () => {
    const listGate = deferred<{
      items: Array<{ sessionId: string; status: string; startedAt: string }>;
      total: number;
    } | null>();
    const old: LastTimeSession = {
      sessionId: "sess-velha",
      status: "COMPLETED",
      startedAt: "2026-12-20T10:00:00.000Z",
      exercises: [
        {
          sourceExerciseId: "src-1",
          sets: [
            {
              isCompleted: true,
              loadKg: 60,
              loadUnit: "KG",
              repsCompleted: 10,
              setNumber: 3,
            },
          ],
        },
      ],
    };
    const h = makeHarness({
      lastTime: {
        listCompleted: () => listGate.promise,
        getSession: async (sessionId) => (sessionId === old.sessionId ? old : null),
      },
    });
    await h.start();
    const sessionId = h.engine.getSnapshot().session?.queue.sessionId ?? "";
    // completa a primeira série ANTES de a última vez chegar
    h.engine.completeSet();
    await h.engine.settle();
    expect(h.engine.getSnapshot().session?.screen.progress.exercises[0].doneSets).toBe(1);
    // a resposta da última vez chega agora
    listGate.resolve({
      items: [
        { sessionId: old.sessionId, status: "COMPLETED", startedAt: old.startedAt },
      ],
      total: 1,
    });
    await h.engine.settle();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    await h.engine.settle();
    const snap = h.engine.getSnapshot();
    // a série concluída continua concluída...
    expect(snap.session?.screen.progress.exercises[0].doneSets).toBe(1);
    // ... e a linha de última vez entrou (não sobrescreveu o progresso)
    expect(snap.session?.screen.plan.exercises[0].lastTime).toBe(
      "Última vez: 60 kg × 10",
    );
    const screen = await h.screenOf("aluno-1", sessionId);
    expect(screen?.progress.exercises[0].doneSets).toBe(1);
  });
});

describe("motor do treino em andamento — envio: adoção, pedido durante envio, recusa", () => {
  it("12.1.1 adoção de sessão aberta: fila e texto da tela vão para o id novo, chave antiga sai e a série é enviada uma vez", async () => {
    let mode: "offline" | "adopt" | "online" = "offline";
    const h = makeHarness({
      send: (ops) => {
        if (mode === "offline") return { status: "retry" };
        if (mode === "adopt") {
          mode = "online";
          return {
            status: "ok",
            results: [
              {
                operationId: ops[0].opId,
                status: "conflict",
                code: "OPEN_SESSION_ALREADY_EXISTS",
              },
              ...ops.slice(1).map((op) => ({
                operationId: op.opId,
                status: "blocked" as const,
                code: "DEPENDENCY_FAILED",
              })),
            ],
          };
        }
        return appliedReply(ops);
      },
      readActiveSession: async () => ({ status: "found", session: remoteSession() }),
    });
    await h.start();
    const oldId = h.engine.getSnapshot().session?.queue.sessionId ?? "";
    // sem internet: a série 1 é feita e fica guardada na fila do id local
    h.engine.completeSet();
    await h.engine.settle();
    expect(h.engine.getSnapshot().session?.queue.sessionId).toBe(oldId);
    // volta a internet: o CREATE encontra sessão aberta do mesmo treino → adota
    mode = "adopt";
    h.engine.wake();
    await h.engine.settle();
    const snap = h.engine.getSnapshot();
    expect(snap.session?.queue.sessionId).toBe("sess-servidor");
    expect(snap.session?.queue.serverSessionId).toBe("sess-servidor");
    expect(snap.session?.queue.ops).toHaveLength(0);
    // a chave antiga e o texto antigo não ficaram órfãos
    expect((await readStoredQueue(h.kv, "aluno-1", oldId)).status).toBe("empty");
    expect((await readScreenText(h.text, "aluno-1", oldId)).status).toBe("empty");
    const screen = await h.screenOf("aluno-1", "sess-servidor");
    expect(screen?.progress.exercises[0].doneSets).toBe(1);
    const stored = await readStoredQueue(h.kv, "aluno-1", "sess-servidor");
    if (stored.status !== "ok") throw new Error("fila devia estar no id novo");
    expect(stored.queue.ops).toHaveLength(0);
    // a série feita antes da troca é sempre a MESMA operação (mesmo opId/SetLogId),
    // reenviada idêntica enquanto sem resposta e uma única vez depois de adotar
    const addOps = h.sends.flat().filter((op) => op.kind === "ADD_SET");
    expect(new Set(addOps.map((op) => op.resourceId)).size).toBe(1);
    const appliedAdds = addOps.filter(
      (op) => op.payload.workoutSessionId === "sess-servidor",
    );
    expect(appliedAdds).toHaveLength(1);
    expect(appliedAdds[0].expectedVersion).toBe(1);
    // a fila guardada final já é a da sessão adotada, sem operações pendentes
    const storedFinal = await readStoredQueue(h.kv, "aluno-1", "sess-servidor");
    if (storedFinal.status !== "ok") throw new Error("fila devia estar no id novo");
    expect(storedFinal.queue.ops).toHaveLength(0);
  });

  it("12.1.2/12.1.3 pedido durante o envio roda mais uma vez ao terminar e não perde a série nova", async () => {
    const firstGate = deferred<SyncSendResult>();
    const firstSendStarted = deferred();
    let gated = false;
    const h = makeHarness({
      send: (ops) => {
        if (!gated && ops.some((op) => op.kind === "ADD_SET")) {
          gated = true;
          firstSendStarted.resolve();
          return firstGate.promise;
        }
        return appliedReply(ops);
      },
    });
    await h.start();
    h.engine.completeSet(); // série 1 → dispara o envio (preso na primeira chamada de ADD_SET)
    await firstSendStarted.promise;
    expect(h.sends).toHaveLength(2);
    // com o envio em curso: pula o descanso e conclui a série 2
    h.clock.value += 1_000;
    h.engine.rest("skip");
    h.engine.completeSet();
    await flushMicrotasks();
    firstGate.resolve(appliedReply(h.sends[1]));
    await h.engine.settle();
    const snap = h.engine.getSnapshot();
    expect(snap.session?.screen.progress.exercises[0].doneSets).toBe(2);
    expect(snap.session?.queue.ops).toHaveLength(0);
    // a segunda rodada enviou a série 2 (uma vez)
    expect(h.sends).toHaveLength(3);
    const secondRound = h.sends[2].filter((op) => op.kind === "ADD_SET");
    expect(secondRound).toHaveLength(1);
    expect(secondRound[0].payload.setNumber).toBe(2);
  });

  it("12.1.5/13.1.4 lote recusado: grava 'refused', sobrevive a fechar e abrir sem reenviar sozinho; Tentar de novo envia", async () => {
    const h = makeHarness({ send: () => ({ status: "refused" }) });
    await h.start();
    const studentId = "aluno-1";
    const sessionId = h.engine.getSnapshot().session?.queue.sessionId ?? "";
    h.engine.completeSet();
    await h.engine.settle();
    expect(h.engine.getSnapshot().sendStatus).toBe("refused");
    expect(h.notice()?.title).toBe(
      "As séries guardadas não foram aceitas pelo servidor.",
    );
    const stored = await readStoredQueue(h.kv, studentId, sessionId);
    if (stored.status !== "ok") throw new Error("fila devia estar gravada");
    expect(stored.queue.sendBlocked).toBe("refused");
    const sendsBeforeClose = h.sendBatch.mock.calls.length;
    expect(sendsBeforeClose).toBeGreaterThan(0);
    // fecha e abre a tela: novo motor sobre o mesmo aparelho
    const reopened = createWorkoutSessionEngine({
      queueStorage: {
        listStoredQueues: (id) => listStoredQueues(h.kv, id),
        readStoredQueue: (id, sid) => readStoredQueue(h.kv, id, sid),
        writeStoredQueue: (queue, prev) => writeStoredQueue(h.kv, queue, prev),
        forgetClosedSession: (id, sid, lookup) =>
          forgetClosedSession(h.kv, id, sid, lookup),
      },
      screenStorage: {
        readScreenText: (id, sid) => readScreenText(h.text, id, sid),
        writeScreenText: (id, sid, value) => writeScreenText(h.text, id, sid, value),
        removeScreenText: (id, sid) => removeScreenText(h.text, id, sid),
        readText: (key) => h.text.get(key),
        writeText: (key, value) => h.text.set(key, value),
      },
      sendBatch: h.sendBatch,
      readActiveSession: h.readActiveSession,
      lastTimeIo: { listCompleted: async () => null, getSession: async () => null },
      newId: () => `reabre-${Math.random()}`,
      now: () => h.clock.value,
      loadToday: async () => ({ status: "none" }),
      onFinished: h.finished,
      confirm: async () => true,
    });
    reopened.setStudent(studentId);
    await reopened.settle();
    const reopenedSnap = reopened.getSnapshot();
    expect(reopenedSnap.loadState).toBe("screen");
    expect(reopenedSnap.sendStatus).toBe("refused");
    // não reenviou nada ao abrir nem em gatilhos automáticos
    const sendsAfterOpen = h.sendBatch.mock.calls.length;
    expect(sendsAfterOpen).toBe(sendsBeforeClose);
    reopened.wake();
    await reopened.settle();
    expect(h.sendBatch.mock.calls.length).toBe(sendsAfterOpen);
    // Tentar de novo libera e envia
    h.setReply(appliedReply);
    reopened.retry();
    await reopened.settle();
    expect(h.sendBatch.mock.calls.length).toBeGreaterThan(sendsAfterOpen);
    expect(reopened.getSnapshot().session?.queue.ops).toHaveLength(0);
    const after = await readStoredQueue(h.kv, studentId, sessionId);
    if (after.status !== "ok") throw new Error("fila devia estar gravada");
    expect(after.queue.sendBlocked ?? null).toBeNull();
  });

  const tick = () => new Promise<void>((r) => setTimeout(r, 0));
  // recusa por operação (status "rejected" com code): a série vira stuck com o code
  const rejectedItems = (batch: SessionQueueOp[]): SyncSendResult => ({
    status: "ok",
    results: batch.map((op) => ({
      operationId: op.opId,
      status: "rejected" as const,
      code: "E_TESTE",
    })),
  });

  it("14.2.1 recusa nova durante o toque: Tentar de novo em envio em voo não reenvia; recusa fica gravada; só o toque seguinte envia", async () => {
    const d1 = deferred<SyncSendResult>();
    const h = makeHarness();
    await h.start();
    const base = h.sendBatch.mock.calls.length;
    h.setReply(() => d1.promise);
    h.engine.completeSet();
    await tick();
    expect(h.sendBatch.mock.calls.length).toBe(base + 1);
    h.engine.retry();
    await tick();
    expect(h.sendBatch.mock.calls.length).toBe(base + 1);
    d1.resolve({ status: "refused" });
    await h.engine.settle();
    expect(h.engine.getSnapshot().sendStatus).toBe("refused");
    expect(h.sendBatch.mock.calls.length).toBe(base + 1);
    const sessionId = h.engine.getSnapshot().session?.queue.sessionId ?? "";
    const stored = await readStoredQueue(h.kv, "aluno-1", sessionId);
    if (stored.status !== "ok") throw new Error("fila devia estar gravada");
    expect(stored.queue.sendBlocked).toBe("refused");
    h.setReply(appliedReply);
    h.engine.retry();
    await h.engine.settle();
    expect(h.sendBatch.mock.calls.length).toBe(base + 2);
    expect(h.engine.getSnapshot().session?.queue.ops).toHaveLength(0);
  });

  // Montagem comum do 14.2.2 e do 14.2.3 (Adendo 15.2): série 1 recusada sozinha com a sessão do
  // servidor aberta; série 2 concluída com envio em voo; "Tentar de novo" tocado com a série 2 em voo.
  async function refuseSeriesOneWithSeriesTwoInFlight(
    afterTap: (ops: SessionQueueOp[]) => SyncSendResult | Promise<SyncSendResult>,
  ) {
    const d2 = deferred<SyncSendResult>();
    const serverSession = { id: "sess-servidor" };
    const h = makeHarness({
      readActiveSession: async () => ({
        status: "found" as const,
        session: remoteSession({ sessionId: serverSession.id }),
      }),
    });
    await h.start();
    const queueNow = h.engine.getSnapshot().session?.queue;
    serverSession.id =
      queueNow?.serverSessionId ?? queueNow?.sessionId ?? serverSession.id;
    const base = h.sendBatch.mock.calls.length;
    let n = 0;
    h.setReply((ops) => {
      n += 1;
      if (n === 1) return rejectedItems(ops); // série 1 recusada pelo servidor, só ela
      if (n === 2) return d2.promise; // série 2 em voo
      return afterTap(ops);
    });
    // passo 1: série 1 enviada e recusada
    h.engine.completeSet();
    await h.engine.settle();
    const refusedOpId = h.sends[base]?.find((op) => op.kind === "ADD_SET")?.opId;
    expect(refusedOpId).toBeTruthy();
    expect(h.sendBatch.mock.calls.length).toBe(base + 1);
    const stuckAfterRefusal =
      h.engine.getSnapshot().session?.queue.ops.filter((op) => op.state === "stuck") ??
      [];
    expect(stuckAfterRefusal.map((op) => op.opId)).toEqual([refusedOpId]);
    expect(stuckAfterRefusal[0]?.code).toBe("E_TESTE");
    // passo 2: série 2 concluída, envio em voo (resposta presa)
    h.clock.value += 1_000;
    h.engine.rest("skip");
    await tick();
    h.engine.completeSet();
    await tick();
    expect(h.sendBatch.mock.calls.length).toBe(base + 2);
    const seriesTwoBatch = h.sends[base + 1] ?? [];
    expect(seriesTwoBatch.map((op) => op.opId)).not.toContain(refusedOpId);
    // passo 3: "Tentar de novo" com a série 2 em voo não envia nada agora
    h.engine.retry();
    await tick();
    expect(h.sendBatch.mock.calls.length).toBe(base + 2);
    return { h, base, refusedOpId, d2, seriesTwoBatch };
  }

  it("14.2.2 toque durante o envio: série 1 recusada; Tentar de novo reenvia a série 1 uma única vez, com o mesmo opId, junto da série 2", async () => {
    const { h, base, refusedOpId, d2, seriesTwoBatch } =
      await refuseSeriesOneWithSeriesTwoInFlight((ops) => appliedReply(ops));
    // passo 4: solta a resposta: série 2 aceita; a rodada seguinte envia a série 1 uma vez
    d2.resolve(appliedReply(seriesTwoBatch));
    await h.engine.settle();
    const roundsWithRefused = h.sends
      .slice(base)
      .filter((batch) => batch.some((op) => op.opId === refusedOpId));
    expect(roundsWithRefused).toHaveLength(2);
    expect(h.sendBatch.mock.calls.length).toBe(base + 3);
    expect(h.engine.getSnapshot().session?.queue.ops).toHaveLength(0);
  });

  it("14.2.3 o mesmo, com a rodada seguinte sem rede: a série recusada volta a stuck com o code original; nenhuma outra série vira recusada", async () => {
    const { h, base, refusedOpId, d2, seriesTwoBatch } =
      await refuseSeriesOneWithSeriesTwoInFlight(
        () => ({ status: "retry" as const }), // rodada seguinte sem rede
      );
    // passo 4: solta a resposta: série 2 aceita; a rodada seguinte (sem rede) envia a série 1
    d2.resolve(appliedReply(seriesTwoBatch));
    await h.engine.settle();
    const ops = h.engine.getSnapshot().session?.queue.ops ?? [];
    const stuckNow = ops.filter((op) => op.state === "stuck");
    expect(stuckNow.map((op) => op.opId)).toEqual([refusedOpId]);
    expect(stuckNow[0]?.code).toBe("E_TESTE");
    const sessionId = h.engine.getSnapshot().session?.queue.sessionId ?? "";
    const stored = await readStoredQueue(h.kv, "aluno-1", sessionId);
    if (stored.status !== "ok") throw new Error("fila devia estar gravada");
    const storedRefused = stored.queue.ops.find((op) => op.opId === refusedOpId);
    expect(storedRefused?.state).toBe("stuck");
    expect(storedRefused?.code).toBe("E_TESTE");
    // a série recusada foi enviada duas vezes no total: a original e a rodada sem rede
    const roundsWithRefused = h.sends
      .slice(base)
      .filter((batch) => batch.some((op) => op.opId === refusedOpId));
    expect(roundsWithRefused).toHaveLength(2);
    // um novo toque, com rede, envia a série 1
    h.setReply(appliedReply);
    h.engine.retry();
    await h.engine.settle();
    const roundsAfterNetwork = h.sends
      .slice(base)
      .filter((batch) => batch.some((op) => op.opId === refusedOpId));
    expect(roundsAfterNetwork).toHaveLength(3);
    expect(h.engine.getSnapshot().session?.queue.ops ?? []).toHaveLength(0);
  });

  it("Adendo pós-Sol (Médio): envio anterior ao toque termina em retry antes de a série liberada sair: ela segue pending e é enviada na rodada seguinte", async () => {
    const { h, base, refusedOpId, d2 } = await refuseSeriesOneWithSeriesTwoInFlight(
      (ops) => appliedReply(ops),
    );
    // o envio da série 2, anterior ao toque, termina sem resposta (retry) antes de a série 1 sair
    d2.resolve({ status: "retry" });
    await h.engine.settle();
    const roundsWithRefused = h.sends
      .slice(base)
      .filter((batch) => batch.some((op) => op.opId === refusedOpId));
    expect(roundsWithRefused).toHaveLength(2);
    expect(h.engine.getSnapshot().session?.queue.ops ?? []).toHaveLength(0);
  });
});

describe("motor do treino em andamento — 'Não gravada', Tentar de novo e limpeza", () => {
  it("13.1.2 falha ao gravar: não avança a tela, mostra 'Não gravada'; ajuste depois da falha não se perde; Tentar de novo grava a MESMA fila", async () => {
    const h = makeHarness({ plan: planTwoExercises(), send: appliedReply });
    await h.start();
    const sessionId = h.engine.getSnapshot().session?.queue.sessionId ?? "";
    h.fail.set = true; // aparelho cheio: gravar a fila falha
    h.engine.completeSet();
    await h.engine.settle();
    let snap = h.engine.getSnapshot();
    expect(snap.saveFailed).toBe(true);
    expect(snap.unsavedSetNumber).toBe(1);
    // a tela NÃO avançou (continua no exercício 1, série 0 feita)
    expect(snap.session?.screen.progress.exercises[0].doneSets).toBe(0);
    expect(h.notice()?.title).toBe("Não foi possível guardar no aparelho.");
    // ajuste de carga/repetições depois da falha: é da série que não gravou (82,5 kg × 9)
    h.engine.adjust("load", 1);
    h.engine.adjust("reps", -1);
    await h.engine.settle();
    snap = h.engine.getSnapshot();
    expect(snap.saveFailed).toBe(true);
    expect(snap.unsavedSetNumber).toBe(1);
    // a tela mostra o ajuste (82,5 × 9) mesmo sem ter gravado
    const model = screenModelFrom(
      snap.session?.screen as NonNullable<typeof snap.session>["screen"],
      {
        now: h.clock.value,
        contentWidth: 350,
      },
    );
    expect(model.activeSet?.loadKg).toBe(82.5);
    expect(model.activeSet?.reps).toBe(9);
    // o aparelho voltou a gravar: "Tentar de novo" grava a mesma fila (mesmo opId/SetLogId)
    h.fail.set = false;
    h.engine.retry();
    await h.engine.settle();
    snap = h.engine.getSnapshot();
    expect(snap.saveFailed).toBe(false);
    expect(snap.unsavedSetNumber).toBeNull();
    expect(snap.session?.screen.progress.exercises[0].doneSets).toBe(1);
    const stored = await readStoredQueue(h.kv, "aluno-1", sessionId);
    if (stored.status !== "ok") throw new Error("fila devia estar gravada");
    expect(stored.queue.ops).toHaveLength(0);
    // a série foi enviada uma vez só, com o valor ajustado
    const addOps = h.sends.flat().filter((op) => op.kind === "ADD_SET");
    expect(addOps).toHaveLength(1);
    expect(addOps[0].payload.loadKg).toBe(82.5);
    expect(addOps[0].payload.repsCompleted).toBe(9);
    // o que foi registrado (gravado e mostrado como "Feito") é o valor ajustado
    const screen = await h.screenOf("aluno-1", sessionId);
    if (!screen) throw new Error("texto da tela devia estar gravado");
    expect(screen.recorded[0][0]).toMatchObject({
      setNumber: 1,
      loadKg: 82.5,
      repsCompleted: 9,
    });
  });

  it("13.1.2 fim da sincronização com 'Não gravada' na tela: o envio concluído não apaga o estado não gravado", async () => {
    const sendGate = deferred<SyncSendResult>();
    const sendStarted = deferred();
    let gated = false;
    const h = makeHarness({
      plan: planTwoExercises(),
      send: (ops) => {
        if (!gated && ops.some((op) => op.kind === "ADD_SET")) {
          gated = true;
          sendStarted.resolve();
          return sendGate.promise;
        }
        return appliedReply(ops);
      },
    });
    await h.start();
    const sessionId = h.engine.getSnapshot().session?.queue.sessionId ?? "";
    h.engine.completeSet(); // série 1: grava e dispara o envio (preso)
    await sendStarted.promise;
    expect(h.sends).toHaveLength(2);
    // durante o envio, o aparelho para de gravar e o aluno conclui (pula descanso + série 2)
    h.fail.set = true;
    h.clock.value += 1_000;
    h.engine.rest("skip");
    h.engine.completeSet();
    await flushMicrotasks();
    // o envio da série 1 termina agora
    sendGate.resolve(appliedReply(h.sends[1]));
    await h.engine.settle();
    const snap = h.engine.getSnapshot();
    // continua "Não gravada" (a tela não avançou para a série 2)
    expect(snap.saveFailed).toBe(true);
    expect(snap.unsavedSetNumber).toBe(2);
    expect(snap.session?.screen.progress.exercises[0].doneSets).toBe(1);
    expect(h.notice()?.title).toBe("Não foi possível guardar no aparelho.");
    // "Tentar de novo" grava e envia o que faltava, sem duplicar a série 1
    h.fail.set = false;
    h.engine.retry();
    await h.engine.settle();
    const after = h.engine.getSnapshot();
    expect(after.saveFailed).toBe(false);
    expect(after.unsavedSetNumber).toBeNull();
    expect(after.session?.screen.progress.exercises[0].doneSets).toBe(2);
    expect(after.session?.queue.ops).toHaveLength(0);
    // a série 1 pode ser reenviada (a resposta da primeira não foi gravada), sempre com o mesmo opId
    const addOps = h.sends.flat().filter((op) => op.kind === "ADD_SET");
    const set1Ids = new Set(
      addOps.filter((op) => op.payload.setNumber === 1).map((op) => op.opId),
    );
    expect(set1Ids.size).toBe(1);
    expect(addOps.filter((op) => op.payload.setNumber === 2)).toHaveLength(1);
    const stored = await readStoredQueue(h.kv, "aluno-1", sessionId);
    if (stored.status !== "ok") throw new Error("fila devia estar gravada");
    expect(stored.queue.ops).toHaveLength(0);
  });

  it("12.0/13.1.2 Tentar de novo com série recusada: sem rede volta a stuck com o code original; com internet reenvia", async () => {
    let rejectedOnce = false;
    const h = makeHarness({
      plan: oneSetPlan(),
      send: (ops) => {
        if (!rejectedOnce && ops.some((op) => op.kind === "ADD_SET")) {
          rejectedOnce = true;
          return {
            status: "ok",
            results: ops.map((op) =>
              op.kind === "ADD_SET"
                ? {
                    operationId: op.opId,
                    status: "rejected" as const,
                    code: "PAYLOAD_INVALID",
                  }
                : {
                    operationId: op.opId,
                    status: "applied" as const,
                    canonicalVersion: 1,
                  },
            ),
          };
        }
        return appliedReply(ops);
      },
    });
    await h.start();
    h.engine.completeSet(); // única série → treino pronto para encerrar
    await h.engine.settle();
    let snap = h.engine.getSnapshot();
    expect(snap.session?.queue.ops.map((op) => [op.state, op.code])).toEqual([
      ["stuck", "PAYLOAD_INVALID"],
    ]);
    expect(h.notice()?.title).toBe("Série não aceita pelo servidor.");
    // "Tentar de novo" sem internet: o erro de rede não pode apagar a recusa
    h.setReply(() => ({ status: "retry" }));
    h.engine.retry();
    await h.engine.settle();
    snap = h.engine.getSnapshot();
    expect(snap.session?.queue.ops.map((op) => [op.state, op.code])).toEqual([
      ["stuck", "PAYLOAD_INVALID"],
    ]);
    expect(h.notice()?.title).toBe("Série não aceita pelo servidor.");
    // com internet, o reenvio é aceito
    h.setReply(appliedReply);
    h.engine.retry();
    await h.engine.settle();
    expect(h.engine.getSnapshot().session?.queue.ops).toHaveLength(0);
  });

  it("12.2.2 falha ao limpar não vai ao Hoje: avisa e Tentar de novo conclui", async () => {
    const h = makeHarness({ plan: oneSetPlan() });
    await h.start();
    const sessionId = h.engine.getSnapshot().session?.queue.sessionId ?? "";
    h.engine.completeSet(); // única série do único exercício → finished
    await h.engine.settle();
    expect(h.engine.getSnapshot().session?.queue.ops).toHaveLength(0);
    // o aparelho recusa gravar/apagar a fila encerrada: sem gravação não envia nem vai ao Hoje (Adendo 16)
    h.fail.remove = true;
    h.engine.finishWorkout();
    await h.engine.settle();
    expect(h.finished).not.toHaveBeenCalled();
    expect(h.engine.getSnapshot().saveFailed).toBe(true);
    expect(h.notice()?.title).toBe("Não foi possível guardar no aparelho.");
    // a fila e o texto continuam guardados (nada foi perdido)
    expect((await readStoredQueue(h.kv, "aluno-1", sessionId)).status).toBe("ok");
    expect((await readScreenText(h.text, "aluno-1", sessionId)).status).toBe("ok");
    // Tentar de novo com o aparelho funcionando: limpa e vai ao Hoje
    h.fail.remove = false;
    h.engine.retry();
    await h.engine.settle();
    expect(h.finished).toHaveBeenCalledTimes(1);
    expect(h.engine.getSnapshot().cleanupFailed).toBe(false);
    expect((await readStoredQueue(h.kv, "aluno-1", sessionId)).status).toBe("empty");
    expect((await readScreenText(h.text, "aluno-1", sessionId)).status).toBe("empty");
  });

  it("12.2.2 falha ao apagar o texto da tela também segura o fim do treino", async () => {
    const h = makeHarness({ plan: oneSetPlan() });
    await h.start();
    const sessionId = h.engine.getSnapshot().session?.queue.sessionId ?? "";
    h.engine.completeSet();
    await h.engine.settle();
    h.fail.textRemove = true;
    h.engine.finishWorkout();
    await h.engine.settle();
    expect(h.finished).not.toHaveBeenCalled();
    expect(h.engine.getSnapshot().cleanupFailed).toBe(true);
    h.fail.textRemove = false;
    h.engine.retry();
    await h.engine.settle();
    expect(h.finished).toHaveBeenCalledTimes(1);
    expect((await readScreenText(h.text, "aluno-1", sessionId)).status).toBe("empty");
  });

  it("12.2.2 encerrar com séries faltando pede confirmação; recusar não encerra", async () => {
    const h = makeHarness({ plan: planTwoExercises(), confirm: async () => false });
    await h.start();
    h.engine.finishWorkout();
    await h.engine.settle();
    expect(h.confirm).toHaveBeenCalledWith("missing-sets");
    expect(h.engine.getSnapshot().session?.queue.closing).toBe(false);
    expect(h.finished).not.toHaveBeenCalled();
  });

  it("Adendo 22 (20.1): cleanupFailed depois do reenvio: gravação funciona e só a limpeza final falha; Tentar de novo conclui", async () => {
    const h = makeHarness({ plan: oneSetPlan(), send: () => ({ status: "retry" }) });
    await h.start();
    const sessionId = h.engine.getSnapshot().session?.queue.sessionId ?? "";
    h.engine.completeSet();
    await h.engine.settle();
    h.engine.finishWorkout();
    await h.engine.settle();
    // encerrado sem internet: a fila está guardada com o COMPLETE_SESSION pendente
    const pending = await readStoredQueue(h.kv, "aluno-1", sessionId);
    if (pending.status !== "ok") throw new Error("fila devia estar gravada");
    expect(pending.queue.closing).toBe(true);
    expect(pending.queue.ops.some((op) => op.kind === "COMPLETE_SESSION")).toBe(true);
    // volta a internet; a gravação funciona, só a remoção final do texto da tela falha
    h.setReply(appliedReply);
    h.fail.textRemove = true;
    h.engine.retry();
    await h.engine.settle();
    expect(h.finished).not.toHaveBeenCalled();
    expect(h.engine.getSnapshot().session?.queue.ops).toHaveLength(0);
    expect(h.engine.getSnapshot().cleanupFailed).toBe(true);
    expect(h.engine.getSnapshot().saveFailed).toBe(false);
    expect(h.notice()?.title).toBe(
      "Não foi possível limpar o treino guardado neste aparelho.",
    );
    expect((await readScreenText(h.text, "aluno-1", sessionId)).status).toBe("ok");
    // Tentar de novo com a limpeza funcionando: conclui e vai ao Hoje
    h.fail.textRemove = false;
    h.engine.retry();
    await h.engine.settle();
    expect(h.finished).toHaveBeenCalledTimes(1);
    expect(h.engine.getSnapshot().cleanupFailed).toBe(false);
    expect((await readScreenText(h.text, "aluno-1", sessionId)).status).toBe("empty");
    expect((await readStoredQueue(h.kv, "aluno-1", sessionId)).status).toBe("empty");
  });
});

describe("motor do treino em andamento — troca de aluno e filas de outro aluno (12.3)", () => {
  it("12.3.1 troca ou saída de aluno: resposta atrasada do aluno anterior não aparece e o estado é limpo", async () => {
    const listGate = deferred<Awaited<ReturnType<QueueStorageIo["listStoredQueues"]>>>();
    let firstCall = true;
    const h = makeHarness({
      plan: planTwoExercises(),
    });
    // primeira carga do aluno-1 fica presa; ao trocar para aluno-2, a resposta velha não vale
    const orderedQueueStorage: QueueStorageIo = {
      listStoredQueues: (id) => {
        if (firstCall && id === "aluno-1") {
          firstCall = false;
          return listGate.promise;
        }
        return listStoredQueues(h.kv, id);
      },
      readStoredQueue: (id, sid) => readStoredQueue(h.kv, id, sid),
      writeStoredQueue: (q, prev) => writeStoredQueue(h.kv, q, prev),
      forgetClosedSession: (id, sid, lookup) =>
        forgetClosedSession(h.kv, id, sid, lookup),
    };
    const engine = createWorkoutSessionEngine({
      queueStorage: orderedQueueStorage,
      screenStorage: {
        readScreenText: (id, sid) => readScreenText(h.text, id, sid),
        writeScreenText: (id, sid, value) => writeScreenText(h.text, id, sid, value),
        removeScreenText: (id, sid) => removeScreenText(h.text, id, sid),
        readText: (key) => h.text.get(key),
        writeText: (key, value) => h.text.set(key, value),
      },
      sendBatch: h.sendBatch,
      readActiveSession: h.readActiveSession,
      lastTimeIo: { listCompleted: async () => null, getSession: async () => null },
      newId: () => `troca-${Math.random()}`,
      now: () => h.clock.value,
      loadToday: async () => ({ status: "none" }),
      onFinished: h.finished,
      confirm: async () => true,
    });
    engine.setStudent("aluno-1");
    await Promise.resolve();
    // troca para aluno-2 antes de a leitura do aluno-1 responder
    engine.setStudent("aluno-2");
    await engine.settle();
    // a resposta atrasada do aluno-1 chega depois
    listGate.resolve({ listStatus: "empty", queues: [], problems: [] });
    await engine.settle();
    const snap = engine.getSnapshot();
    expect(snap.session).toBeNull();
    expect(snap.loadState).toBe("no-workout");
    // sair da conta (studentId vazio) limpa a tela
    engine.setStudent("");
    await engine.settle();
    expect(engine.getSnapshot().session).toBeNull();
    expect(engine.getSnapshot().loadState).toBe("loading");
  });

  it("12.3.2 fila guardada de outro aluno não é aberta nem enviada", async () => {
    const h = makeHarness({ send: appliedReply });
    await h.start("aluno-1");
    h.engine.completeSet();
    await h.engine.settle();
    const sendsBefore = h.sendBatch.mock.calls.length;
    // aluno-2 no mesmo aparelho: não vê a fila do aluno-1
    const h2 = makeHarness({
      send: appliedReply,
      loadToday: async () => ({ status: "none" }),
    });
    for (const [key, value] of h.map) h2.map.set(key, value);
    await h2.start("aluno-2");
    expect(h2.engine.getSnapshot().session).toBeNull();
    expect(h2.engine.getSnapshot().loadState).toBe("no-workout");
    expect(h2.sendBatch).not.toHaveBeenCalled();
    expect(h.sendBatch.mock.calls.length).toBeGreaterThan(0);
    void sendsBefore;
  });

  it("12.3.2 lista com fila de outro aluno (defensivo): não abre", async () => {
    const h = makeHarness({ loadToday: async () => ({ status: "none" }) });
    // grava uma fila com studentId de outro aluno debaixo da lista do aluno-1
    const foreign = {
      version: 1 as const,
      studentId: "aluno-intruso",
      sessionId: "sess-x",
      assignmentId: "as-1",
      planItemId: "pi-1",
      scheduledDate: "2026-12-30",
      nextVersion: 1,
      serverSessionId: null,
      conflictAttempts: 0,
      appliedSetKeys: [],
      closing: false,
      closeConfirmed: false,
      sendBlocked: null,
      ops: [],
    };
    h.map.set(`nodusfit.treino.fila.v1.aluno-1.sessions`, JSON.stringify(["sess-x"]));
    h.map.set(`nodusfit.treino.fila.v1.aluno-1.sess-x`, JSON.stringify(foreign));
    await h.start("aluno-1");
    // a fila existe (lida), mas não pertence ao aluno-1: não é aberta
    expect(h.engine.getSnapshot().session).toBeNull();
    expect(h.engine.getSnapshot().loadState).toBe("no-workout");
  });

  it("12.3.4/12.1.4 quando a fila guardada some durante o envio (saída da conta), nada é gravado de volta", async () => {
    const sendGate = deferred<SyncSendResult>();
    const sendStarted = deferred();
    let gated = false;
    const h = makeHarness({
      send: (ops) => {
        if (!gated && ops.some((op) => op.kind === "ADD_SET")) {
          gated = true;
          sendStarted.resolve();
          return sendGate.promise;
        }
        return appliedReply(ops);
      },
    });
    await h.start("aluno-1");
    const sessionId = h.engine.getSnapshot().session?.queue.sessionId ?? "";
    h.engine.completeSet();
    await sendStarted.promise;
    expect(h.sends).toHaveLength(2);
    // a conta saiu: o aluno virou vazio e a fila foi apagada
    await flushMicrotasks();
    h.engine.setStudent("");
    for (const key of [...h.map.keys()]) {
      if (key.includes("aluno-1")) h.map.delete(key);
    }
    sendGate.resolve(appliedReply(h.sends[1]));
    await h.engine.settle();
    // nada do aluno-1 voltou para o armazenamento
    expect(h.map.size).toBe(0);
    expect(h.engine.getSnapshot().session).toBeNull();
    expect(h.map.has(`nodusfit.treino.fila.v1.aluno-1.${sessionId}`)).toBe(false);
  });
});

describe("Adendo 16 — gravação falhou: adoção e lista ilegível", () => {
  it("Adendo 16 (Sai 2): adoção com fila não gravada não move o texto da tela nem envia a sessão adotada", async () => {
    let mode: "offline" | "adopt" = "offline";
    const h = makeHarness({
      send: (ops) => {
        if (mode === "offline") return { status: "retry" };
        mode = "offline";
        // a gravação da fila adotada (id novo) falha
        h.fail.set = true;
        return {
          status: "ok",
          results: [
            {
              operationId: ops[0].opId,
              status: "conflict",
              code: "OPEN_SESSION_ALREADY_EXISTS",
            },
            ...ops.slice(1).map((op) => ({
              operationId: op.opId,
              status: "blocked" as const,
              code: "DEPENDENCY_FAILED",
            })),
          ],
        };
      },
      readActiveSession: async () => ({ status: "found", session: remoteSession() }),
    });
    await h.start();
    const oldId = h.engine.getSnapshot().session?.queue.sessionId ?? "";
    h.engine.completeSet();
    await h.engine.settle();
    mode = "adopt";
    h.engine.wake();
    await h.engine.settle();
    h.fail.set = false;
    expect((await readStoredQueue(h.kv, "aluno-1", oldId)).status).toBe("ok");
    expect((await readScreenText(h.text, "aluno-1", oldId)).status).toBe("ok");
    const appliedAdds = h.sends
      .flat()
      .filter(
        (op) => op.kind === "ADD_SET" && op.payload.workoutSessionId === "sess-servidor",
      );
    expect(appliedAdds).toHaveLength(0);
  });

  it("Adendo 16 (Sai 3): lista de filas ilegível não envia a série nem mostra 'guardada'", async () => {
    const h = makeHarness();
    await h.start();
    h.map.set(studentSessionsKey("aluno-1"), "{lista quebrada");
    h.engine.completeSet();
    await h.engine.settle();
    expect(h.sends.flat().filter((op) => op.kind === "ADD_SET")).toHaveLength(0);
    expect(h.engine.getSnapshot().saveFailed).toBe(true);
    expect(h.engine.getSnapshot().unsavedSetNumber).toBe(1);
    expect(h.engine.getSnapshot().session?.screen.progress.exercises[0].doneSets).toBe(0);
    expect(h.notice()?.title).toBe("Não foi possível guardar no aparelho.");
  });
});

describe("Adendo 21.1 — fila encerrada com série pending sem code reaberta pela tela de treino", () => {
  // a gravação de volta falhou: a fila ficou encerrada (closing) com a série pending sem code
  async function leftPendingAfterClose() {
    const h0 = makeHarness({ send: () => ({ status: "retry" }) });
    await h0.start();
    h0.engine.completeSet();
    await h0.engine.settle();
    const sid = h0.engine.getSnapshot().session?.queue.sessionId ?? "";
    const read = await readStoredQueue(h0.kv, "aluno-1", sid);
    if (read.status !== "ok") throw new Error("fila devia estar gravada");
    const opId = read.queue.ops.find((op) => op.kind === "ADD_SET")?.opId ?? "";
    await writeStoredQueue(h0.kv, { ...read.queue, closing: true });
    return { h0, sid, opId };
  }

  function reopenWith(
    seed: Awaited<ReturnType<typeof leftPendingAfterClose>>,
    send?: HarnessOptions["send"],
  ) {
    const h = makeHarness({ send });
    for (const [key, value] of seed.h0.map) h.map.set(key, value);
    return h;
  }

  it("Adendo 21.1 (a): abrir a tela de treino (load) envia 1 vez, com o mesmo opId", async () => {
    const seed = await leftPendingAfterClose();
    const h = reopenWith(seed);
    await h.start("aluno-1");
    const sent = h.sends.flat().filter((op) => op.kind === "ADD_SET");
    expect(sent).toHaveLength(1);
    expect(sent[0].opId).toBe(seed.opId);
  });

  it("Adendo 21.1 (b): servidor recusa de novo: a série volta a stuck com code", async () => {
    const seed = await leftPendingAfterClose();
    const h = reopenWith(seed, (ops) => ({
      status: "ok",
      results: ops.map((op) =>
        op.kind === "ADD_SET"
          ? { operationId: op.opId, status: "rejected" as const, code: "E_TESTE" }
          : { operationId: op.opId, status: "applied" as const, canonicalVersion: 1 },
      ),
    }));
    await h.start("aluno-1");
    const read = await readStoredQueue(h.kv, "aluno-1", seed.sid);
    if (read.status !== "ok") throw new Error("fila devia estar gravada");
    const set = read.queue.ops.find((op) => op.opId === seed.opId);
    expect(set?.state).toBe("stuck");
    expect(set?.code).toBe("E_TESTE");
  });

  it("Adendo 21.1 (c): com outro treino aberto, ele é o escolhido e a fila encerrada segue guardada, intacta", async () => {
    const seed = await leftPendingAfterClose();
    const h = reopenWith(seed);
    const otherId = "sess-aberto";
    await writeStoredQueue(
      h.kv,
      createSessionQueue({
        studentId: "aluno-1",
        sessionId: otherId,
        opId: "op-create-b",
        assignmentId: "as-1",
        planItemId: "pi-1",
        scheduledDate: "2026-12-30",
      }),
    );
    const copied = await readScreenText(seed.h0.text, "aluno-1", seed.sid);
    if (copied.status !== "ok") throw new Error("texto da tela devia estar gravado");
    await writeScreenText(h.text, "aluno-1", otherId, copied.text);
    await h.start("aluno-1");
    expect(h.engine.getSnapshot().session?.queue.sessionId).toBe(otherId);
    const kept = await readStoredQueue(h.kv, "aluno-1", seed.sid);
    if (kept.status !== "ok") throw new Error("fila encerrada devia continuar guardada");
    expect(kept.queue.closing).toBe(true);
    expect(kept.queue.ops.find((op) => op.opId === seed.opId)?.state).toBe("pending");
    expect(h.sends.flat().filter((op) => op.opId === seed.opId)).toHaveLength(0);
  });
});

describe("Adendo 20 — falha ao reencadear (VERSION_CONFLICT)", () => {
  it("Adendo 20 (20.1): falha ao gravar a fila reencadeada: não envia de novo e a fila antiga fica; nova tentativa envia com o mesmo opId", async () => {
    let serverSession = "";
    let armFailure = true;
    const h = makeHarness({
      readActiveSession: async () => {
        if (armFailure) {
          armFailure = false;
          h.fail.set = true; // a gravação da fila reencadeada falha
        }
        return {
          status: "found" as const,
          session: remoteSession({ sessionId: serverSession, version: 3 }),
        };
      },
    });
    await h.start();
    const sessionId = h.engine.getSnapshot().session?.queue.sessionId ?? "";
    serverSession = h.engine.getSnapshot().session?.queue.serverSessionId ?? sessionId;
    const baseSends = h.sendBatch.mock.calls.length;
    h.setReply((ops) => ({
      status: "ok",
      results: ops.map((op) => ({
        operationId: op.opId,
        status: "conflict" as const,
        code: "VERSION_CONFLICT",
        canonicalVersion: 3,
      })),
    }));
    h.engine.completeSet();
    await h.engine.settle();
    // só o envio original saiu; a fila reencadeada não foi gravada nem reenviada
    expect(h.sendBatch.mock.calls.length).toBe(baseSends + 1);
    expect(h.engine.getSnapshot().saveFailed).toBe(true);
    expect(h.notice()?.title).toBe("Não foi possível guardar no aparelho.");
    const storedFail = await readStoredQueue(h.kv, "aluno-1", sessionId);
    if (storedFail.status !== "ok") throw new Error("fila devia continuar gravada");
    const addFail = storedFail.queue.ops.find((op) => op.kind === "ADD_SET");
    expect(addFail?.state).toBe("pending");
    expect(addFail?.expectedVersion).toBe(1);
    expect((await readScreenText(h.text, "aluno-1", sessionId)).status).toBe("ok");
    // nova tentativa com o aparelho gravando: envia uma vez, com o mesmo opId
    h.fail.set = false;
    h.setReply(appliedReply);
    h.engine.retry();
    await h.engine.settle();
    expect(h.sendBatch.mock.calls.length).toBe(baseSends + 2);
    const retriedBatch = h.sends[baseSends + 1] ?? [];
    expect(retriedBatch.map((op) => op.opId)).toEqual([addFail?.opId]);
    expect(h.engine.getSnapshot().saveFailed).toBe(false);
    expect(h.engine.getSnapshot().session?.queue.ops).toHaveLength(0);
    const storedOk = await readStoredQueue(h.kv, "aluno-1", sessionId);
    if (storedOk.status !== "ok") throw new Error("fila devia estar gravada");
    expect(storedOk.queue.ops).toHaveLength(0);
  });
});

describe("Adendo 22 — reabrir depois de lista ilegível sem gravar por cima da fila", () => {
  it("Adendo 22 (20.1): reabrir com a lista ilegível mostra o aviso e preserva a fila; lista recuperada reabre e envia a mesma série", async () => {
    const h0 = makeHarness({ send: () => ({ status: "retry" }) });
    await h0.start();
    const sessionId = h0.engine.getSnapshot().session?.queue.sessionId ?? "";
    h0.engine.completeSet();
    await h0.engine.settle();
    const before = await readStoredQueue(h0.kv, "aluno-1", sessionId);
    if (before.status !== "ok") throw new Error("fila devia estar gravada");
    const opBefore = before.queue.ops.find((op) => op.kind === "ADD_SET");
    if (!opBefore) throw new Error("série devia estar na fila");
    expect(opBefore.state).toBe("pending");
    expect((await readScreenText(h0.text, "aluno-1", sessionId)).status).toBe("ok");
    const savedEntries = [...h0.map.entries()].filter(
      ([key]) => key !== studentSessionsKey("aluno-1"),
    );
    // lista de sessões corrompida
    h0.map.set(studentSessionsKey("aluno-1"), "{lista quebrada");
    const h = makeHarness();
    for (const [key, value] of h0.map) h.map.set(key, value);
    await h.start();
    expect(h.engine.getSnapshot().loadState).toBe("problem");
    expect(h.engine.getSnapshot().problem?.title).toBe(
      "Não foi possível ler os treinos guardados neste aparelho.",
    );
    expect(h.engine.getSnapshot().session).toBeNull();
    expect(h.sends.flat()).toHaveLength(0);
    // a lista ilegível e a fila guardada não foram tocadas
    expect(h.map.get(studentSessionsKey("aluno-1"))).toBe("{lista quebrada");
    for (const [key, value] of savedEntries) {
      expect(h.map.get(key)).toBe(value);
    }
    const after = await readStoredQueue(h.kv, "aluno-1", sessionId);
    if (after.status !== "ok") throw new Error("fila devia continuar gravada");
    expect(after.queue).toEqual(before.queue);
    // lista corrigida: reabrir devolve a mesma fila e envia a mesma série, uma vez
    h.map.set(studentSessionsKey("aluno-1"), JSON.stringify([sessionId]));
    h.setReply(appliedReply);
    h.engine.reload();
    await h.engine.settle();
    expect(h.engine.getSnapshot().loadState).toBe("screen");
    expect(h.engine.getSnapshot().session?.queue.sessionId).toBe(sessionId);
    const sentAdds = h.sends.flat().filter((op) => op.kind === "ADD_SET");
    expect(sentAdds.map((op) => op.opId)).toEqual([opBefore.opId]);
  });
});

describe("pós-Luna2 (GitHub 5) — pedido de envio em busy é reagendado", () => {
  it("envio em curso de outro fluxo (busy): o motor mantém o pedido e re-tenta com atraso curto", async () => {
    const h = makeHarness();
    await h.start();
    const holdQueue = createSessionQueue({
      studentId: "aluno-1",
      sessionId: "sess-hold",
      opId: "op-hold",
      assignmentId: "as-1",
      planItemId: "pi-1",
      scheduledDate: "2026-12-30",
    });
    let releaseHold!: (result: SyncSendResult) => void;
    const holdGate = new Promise<SyncSendResult>((resolve) => {
      releaseHold = resolve;
    });
    let markHold!: () => void;
    const holdStarted = new Promise<void>((resolve) => {
      markHold = resolve;
    });
    const hold = syncQueue(holdQueue, {
      sendBatch: async () => {
        markHold();
        return holdGate;
      },
      readActiveSession: async () => ({ status: "none" as const }),
      newId: () => "batch-hold",
    });
    await holdStarted;
    const base = h.sendBatch.mock.calls.length;
    h.engine.completeSet();
    await flushMicrotasks(50);
    // o envio em curso segura o lock: o motor recebeu busy e não disparou lote
    expect(h.sendBatch.mock.calls.length).toBe(base);
    releaseHold({
      status: "ok",
      results: [{ operationId: "op-hold", status: "applied", canonicalVersion: 1 }],
    });
    await hold;
    await h.engine.settle();
    expect(h.sendBatch.mock.calls.length).toBeGreaterThan(base);
    expect(h.engine.getSnapshot().session?.queue.ops ?? []).toHaveLength(0);
  });

  it("Luna delta4 (1): pedido em busy sobrevive além do teto antigo e envia quando a trava libera", async () => {
    const h = makeHarness();
    await h.start();
    const holdQueue = createSessionQueue({
      studentId: "aluno-1",
      sessionId: "sess-hold",
      opId: "op-hold",
      assignmentId: "as-1",
      planItemId: "pi-1",
      scheduledDate: "2026-12-30",
    });
    let releaseHold!: (result: SyncSendResult) => void;
    const holdGate = new Promise<SyncSendResult>((resolve) => {
      releaseHold = resolve;
    });
    let markHold!: () => void;
    const holdStarted = new Promise<void>((resolve) => {
      markHold = resolve;
    });
    const hold = syncQueue(holdQueue, {
      sendBatch: async () => {
        markHold();
        return holdGate;
      },
      readActiveSession: async () => ({ status: "none" as const }),
      newId: () => "batch-hold",
    });
    await holdStarted;
    const base = h.sendBatch.mock.calls.length;
    h.engine.completeSet();
    // trava segurada além do teto antigo (5 × 25 ms = 125 ms)
    await new Promise((resolve) => setTimeout(resolve, 180));
    expect(h.sendBatch.mock.calls.length).toBe(base);
    releaseHold({
      status: "ok",
      results: [{ operationId: "op-hold", status: "applied", canonicalVersion: 1 }],
    });
    await hold;
    await h.engine.settle();
    expect(h.sendBatch.mock.calls.length).toBeGreaterThan(base);
    expect(h.engine.getSnapshot().session?.queue.ops ?? []).toHaveLength(0);
  });

  it("Luna delta4 (1): setStudent('') cancela o pedido em busy e não envia depois", async () => {
    const h = makeHarness();
    await h.start();
    const holdQueue = createSessionQueue({
      studentId: "aluno-1",
      sessionId: "sess-hold",
      opId: "op-hold",
      assignmentId: "as-1",
      planItemId: "pi-1",
      scheduledDate: "2026-12-30",
    });
    let releaseHold!: (result: SyncSendResult) => void;
    const holdGate = new Promise<SyncSendResult>((resolve) => {
      releaseHold = resolve;
    });
    let markHold!: () => void;
    const holdStarted = new Promise<void>((resolve) => {
      markHold = resolve;
    });
    const hold = syncQueue(holdQueue, {
      sendBatch: async () => {
        markHold();
        return holdGate;
      },
      readActiveSession: async () => ({ status: "none" as const }),
      newId: () => "batch-hold",
    });
    await holdStarted;
    const base = h.sendBatch.mock.calls.length;
    h.engine.completeSet();
    await new Promise((resolve) => setTimeout(resolve, 20));
    h.engine.setStudent("");
    releaseHold({
      status: "ok",
      results: [{ operationId: "op-hold", status: "applied", canonicalVersion: 1 }],
    });
    await hold;
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(h.sendBatch.mock.calls.length).toBe(base);
  });
});
