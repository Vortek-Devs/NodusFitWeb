import { describe, expect, it, vi } from "vitest";
import {
  type ActiveSessionLookup,
  completeGate,
  confirmClose,
  createSessionQueue,
  enqueueAddSet,
  enqueueComplete,
  parseStoredQueue,
  pendingCount,
  type RemoteSession,
  retryStuck,
  type SessionQueue,
  type SessionQueueOp,
  type SyncBatchResponse,
  type SyncIo,
  type SyncResultItem,
  sameSetData,
  serializeQueue,
  stuckOp,
  syncQueue,
} from "./workout-session-queue";

function baseQueue(): SessionQueue {
  return createSessionQueue({
    studentId: "aluno-1",
    sessionId: "sess-1",
    opId: "op-create",
    assignmentId: "as-1",
    planItemId: "pi-1",
    scheduledDate: "2026-12-30",
  });
}

function addInput(n: number, overrides: Record<string, unknown> = {}) {
  return {
    opId: `op-add-${n}`,
    setLogId: `set-${n}`,
    setNumber: n,
    workoutTemplateVersionExerciseId: "ex-1",
    repsCompleted: 10,
    loadKg: 80,
    recordedAt: "2026-12-30T09:00:00.000Z",
    ...overrides,
  };
}

function withAdds(queue: SessionQueue, count: number): SessionQueue {
  let next = queue;
  for (let n = 1; n <= count; n += 1) next = enqueueAddSet(next, addInput(n));
  return next;
}

async function run(queue: SessionQueue, io: SyncIo): Promise<SessionQueue> {
  const outcome = await syncQueue(queue, io);
  if (outcome.status !== "synced") throw new Error("syncQueue ocupado");
  return outcome.queue;
}

const ok = (operationId: string, canonicalVersion: number): SyncResultItem => ({
  operationId,
  status: "applied",
  canonicalVersion,
});

const found = (session: RemoteSession): ActiveSessionLookup => ({
  status: "found",
  session,
});
const none: ActiveSessionLookup = { status: "none" };
const failed: ActiveSessionLookup = { status: "failed" };

function sentOps(fn: ReturnType<typeof vi.fn>): SessionQueueOp[][] {
  return fn.mock.calls.map((call) => call[1] as SessionQueueOp[]);
}

function remote(overrides: Partial<RemoteSession> = {}): RemoteSession {
  return {
    sessionId: "sess-1",
    workoutAssignmentId: "as-1",
    trainingPlanVersionItemId: "pi-1",
    version: 1,
    status: "IN_PROGRESS",
    exercises: [{ workoutTemplateVersionExerciseId: "ex-1", sets: [] }],
    ...overrides,
  };
}

describe("fila no aparelho", () => {
  it("toque duplo em Concluir série não cria duas séries", () => {
    let q = baseQueue();
    q = enqueueAddSet(q, addInput(1));
    const again = enqueueAddSet(
      q,
      addInput(1, { opId: "op-outro", setLogId: "set-outro" }),
    );
    expect(again).toBe(q);
    expect(again.ops.filter((op) => op.kind === "ADD_SET")).toHaveLength(1);
  });

  it("encadeia dependsOnOperationId e a versão prevista", () => {
    let q = withAdds(baseQueue(), 2);
    q = enqueueComplete(q, { opId: "op-complete", activeDurationSeconds: 1800 });
    expect(
      q.ops.map((op) => [op.kind, op.expectedVersion, op.dependsOnOperationId]),
    ).toEqual([
      ["CREATE_SESSION", null, null],
      ["ADD_SET", 1, "op-create"],
      ["ADD_SET", 2, "op-add-1"],
      ["COMPLETE_SESSION", 3, "op-add-2"],
    ]);
  });

  it("parseStoredQueue: vazia é diferente de inválida; valida serverSessionId e conflictAttempts", () => {
    expect(parseStoredQueue(null)).toEqual({ status: "empty" });
    expect(parseStoredQueue("")).toEqual({ status: "empty" });
    expect(parseStoredQueue("   ")).toEqual({ status: "empty" });
    expect(parseStoredQueue("{corrompido")).toEqual({ status: "invalid" });
    expect(parseStoredQueue('{"version":2}')).toEqual({ status: "invalid" });
    const q = withAdds(baseQueue(), 1);
    const parsed = parseStoredQueue(serializeQueue(q));
    expect(parsed.status).toBe("ok");
    if (parsed.status === "ok") expect(parsed.queue).toEqual(q);
    const semServer = { ...q } as Record<string, unknown>;
    delete semServer.serverSessionId;
    expect(parseStoredQueue(JSON.stringify(semServer))).toEqual({ status: "invalid" });
    const semTentativas = { ...q } as Record<string, unknown>;
    delete semTentativas.conflictAttempts;
    expect(parseStoredQueue(JSON.stringify(semTentativas))).toEqual({
      status: "invalid",
    });
  });

  it("encerramento: toque duplo não cria dois e série não entra depois dele", () => {
    let q = withAdds(baseQueue(), 1);
    q = enqueueComplete(q, { opId: "op-complete", activeDurationSeconds: 100 });
    const again = enqueueComplete(q, {
      opId: "op-complete-2",
      activeDurationSeconds: 100,
    });
    expect(again).toBe(q);
    expect(again.ops.filter((op) => op.kind === "COMPLETE_SESSION")).toHaveLength(1);
    const lateSet = enqueueAddSet(again, addInput(2));
    expect(lateSet).toBe(again);
    expect(q.closing).toBe(true);
  });

  it("série já aplicada e tocada de novo não vira série nova", async () => {
    const queue = withAdds(baseQueue(), 1);
    const sendBatch = vi
      .fn()
      .mockResolvedValueOnce({ results: [ok("op-create", 1), ok("op-add-1", 2)] });
    const done = await run(queue, {
      sendBatch,
      readActiveSession: async () => none,
      newId: () => "b",
    });
    expect(done.ops).toHaveLength(0);
    expect(done.appliedSetKeys).toContain("add:ex-1:1");
    const again = enqueueAddSet(
      done,
      addInput(1, { opId: "op-add-novo", setLogId: "set-novo" }),
    );
    expect(again).toBe(done);
    expect(again.ops).toHaveLength(0);
  });
});

describe("envio (Adendo 1)", () => {
  it("resposta perdida depois de aplicada: reenvia o envelope idêntico e recebe replayed", async () => {
    const queue = withAdds(baseQueue(), 1);
    const sendBatch = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        results: [
          { operationId: "op-create", status: "replayed", canonicalVersion: 1 },
          { operationId: "op-add-1", status: "replayed", canonicalVersion: 2 },
        ],
      });
    const io = { sendBatch, readActiveSession: vi.fn(), newId: () => "batch" };
    const afterDrop = await run(queue, io);
    expect(
      afterDrop.ops.map((op) => [op.opId, op.state, op.sent, op.expectedVersion]),
    ).toEqual([
      ["op-create", "pending", true, null],
      ["op-add-1", "pending", true, 1],
    ]);
    expect(sendBatch).toHaveBeenCalledTimes(1);
    const afterReplay = await run(afterDrop, io);
    const envelope = (ops: SessionQueueOp[]) =>
      ops.map((op) => ({
        opId: op.opId,
        kind: op.kind,
        resourceId: op.resourceId,
        expectedVersion: op.expectedVersion,
        dependsOnOperationId: op.dependsOnOperationId,
        payload: op.payload,
      }));
    expect(envelope(sentOps(sendBatch)[1])).toEqual(envelope(sentOps(sendBatch)[0]));
    expect(sentOps(sendBatch)[1].map((op) => op.opId)).toEqual(["op-create", "op-add-1"]);
    expect(afterReplay.ops).toHaveLength(0);
    expect(pendingCount(afterReplay)).toBe(0);
  });

  it("VERSION_CONFLICT no meio da cadeia com as seguintes blocked: recalcula a partir da versão real", async () => {
    const queue = withAdds(baseQueue(), 3);
    const sendBatch = vi
      .fn()
      .mockResolvedValueOnce({
        results: [
          ok("op-create", 1),
          ok("op-add-1", 2),
          {
            operationId: "op-add-2",
            status: "conflict",
            code: "VERSION_CONFLICT",
            canonicalVersion: 3,
          },
          { operationId: "op-add-3", status: "blocked", code: "DEPENDENCY_FAILED" },
        ],
      })
      .mockResolvedValueOnce({ results: [ok("op-add-2", 4), ok("op-add-3", 5)] });
    const readActiveSession = vi.fn().mockResolvedValue(found(remote({ version: 3 })));
    const done = await run(queue, {
      sendBatch,
      readActiveSession,
      newId: () => "b",
    });

    expect(
      sentOps(sendBatch)[1].map((op) => [op.opId, op.expectedVersion, op.resourceId]),
    ).toEqual([
      ["op-add-2", 3, "set-2"],
      ["op-add-3", 4, "set-3"],
    ]);
    // a primeira da cadeia refeita não depende de ninguém; a seguinte depende dela
    expect(sentOps(sendBatch)[1][0].dependsOnOperationId).toBeNull();
    expect(sentOps(sendBatch)[1][1].dependsOnOperationId).toBe("op-add-2");
    expect(done.ops).toHaveLength(0);
    expect(readActiveSession).toHaveBeenCalledTimes(1);
  });

  it("conflito seguido para no limite de tentativas e a série continua guardada", async () => {
    const queue = withAdds(baseQueue(), 1);
    const sendBatch = vi
      .fn()
      .mockImplementation(async (_batch: string, ops: SessionQueueOp[]) => ({
        results: ops.map((op) =>
          op.kind === "CREATE_SESSION"
            ? ok(op.opId, 1)
            : ({
                operationId: op.opId,
                status: "conflict",
                code: "VERSION_CONFLICT",
              } as SyncResultItem),
        ),
      }));
    const done = await run(queue, {
      sendBatch,
      readActiveSession: async () => found(remote({ version: 1 })),
      newId: () => "b",
      maxConflictAttempts: 2,
    });
    expect(done.ops).toHaveLength(1);
    expect(done.ops[0].opId).toBe("op-add-1");
    expect(stuckOp(done)?.code).toBe("CONFLICT_LIMIT");
    // 1 envio inicial + 2 tentativas após conflito
    expect(sendBatch).toHaveBeenCalledTimes(3);
  });

  it("conflictAttempts zera quando algo é aplicado", async () => {
    const queue = withAdds(baseQueue(), 2);
    const sendBatch = vi
      .fn()
      .mockResolvedValueOnce({
        results: [
          ok("op-create", 1),
          { operationId: "op-add-1", status: "conflict", code: "VERSION_CONFLICT" },
          { operationId: "op-add-2", status: "blocked", code: "DEPENDENCY_FAILED" },
        ],
      })
      .mockResolvedValueOnce({ results: [ok("op-add-1", 3), ok("op-add-2", 4)] });
    const done = await run(queue, {
      sendBatch,
      readActiveSession: async () => found(remote({ version: 2 })),
      newId: () => "b",
    });
    expect(done.conflictAttempts).toBe(0);
    expect(done.ops).toHaveLength(0);
  });

  it("OPERATION_PAYLOAD_CONFLICT com a série na sessão: a série entrou, sai da fila", async () => {
    const queue = withAdds(baseQueue(), 1);
    const sendBatch = vi.fn().mockResolvedValueOnce({
      results: [
        ok("op-create", 1),
        {
          operationId: "op-add-1",
          status: "conflict",
          code: "OPERATION_PAYLOAD_CONFLICT",
        },
      ],
    });
    const session = remote({
      version: 2,
      exercises: [
        {
          workoutTemplateVersionExerciseId: "ex-1",
          sets: [{ setLogId: "set-1", setNumber: 1 }],
        },
      ],
    });
    const done = await run(queue, {
      sendBatch,
      readActiveSession: async () => found(session),
      newId: () => "b",
    });
    expect(done.ops).toHaveLength(0);
    expect(done.appliedSetKeys).toContain("add:ex-1:1");
  });

  it("OPERATION_PAYLOAD_CONFLICT sem a série na sessão: mantém guardada e registra", async () => {
    const queue = withAdds(baseQueue(), 1);
    const sendBatch = vi.fn().mockResolvedValueOnce({
      results: [
        ok("op-create", 1),
        {
          operationId: "op-add-1",
          status: "conflict",
          code: "OPERATION_PAYLOAD_CONFLICT",
        },
      ],
    });
    const done = await run(queue, {
      sendBatch,
      readActiveSession: async () => found(remote({ version: 2 })),
      newId: () => "b",
    });
    expect(done.ops).toHaveLength(1);
    expect(done.ops[0].opId).toBe("op-add-1");
    expect(done.ops[0].state).toBe("stuck");
    expect(done.ops[0].code).toBe("OPERATION_PAYLOAD_CONFLICT");
    expect(sendBatch).toHaveBeenCalledTimes(1);
  });

  it("sessão aberta do mesmo treino: passa as séries ainda não enviadas para ela sem repetir série", async () => {
    const queue = withAdds(baseQueue(), 2);
    const sendBatch = vi
      .fn()
      .mockResolvedValueOnce({
        results: [
          {
            operationId: "op-create",
            status: "conflict",
            code: "OPEN_SESSION_ALREADY_EXISTS",
          },
          { operationId: "op-add-1", status: "blocked", code: "DEPENDENCY_FAILED" },
          { operationId: "op-add-2", status: "blocked", code: "DEPENDENCY_FAILED" },
        ],
      })
      .mockResolvedValueOnce({ results: [ok("op-add-2", 3)] });
    const session = remote({
      sessionId: "sess-aberta",
      version: 2,
      exercises: [
        {
          workoutTemplateVersionExerciseId: "ex-1",
          sets: [
            {
              setLogId: "set-ja-feita",
              setNumber: 1,
              repsCompleted: 10,
              loadKg: 80,
              loadUnit: "KG",
            },
          ],
        },
      ],
    });
    const done = await run(queue, {
      sendBatch,
      readActiveSession: async () => found(session),
      newId: () => "b",
    });
    const second = sentOps(sendBatch)[1];
    expect(second.map((op) => op.opId)).toEqual(["op-add-2"]);
    expect(second[0].payload.workoutSessionId).toBe("sess-aberta");
    expect(second[0].expectedVersion).toBe(2);
    expect(second[0].dependsOnOperationId).toBeNull();
    expect(done.serverSessionId).toBe("sess-aberta");
    expect(done.ops).toHaveLength(0);
    expect(done.appliedSetKeys).toContain("add:ex-1:1");
  });

  it("sessão aberta de outro treino: guarda tudo e não cancela nem encerra nada", async () => {
    const queue = withAdds(baseQueue(), 1);
    const sendBatch = vi.fn().mockResolvedValueOnce({
      results: [
        {
          operationId: "op-create",
          status: "conflict",
          code: "OPEN_SESSION_ALREADY_EXISTS",
        },
        { operationId: "op-add-1", status: "blocked", code: "DEPENDENCY_FAILED" },
      ],
    });
    const session = remote({
      sessionId: "sess-outro",
      workoutAssignmentId: "as-outro",
      trainingPlanVersionItemId: "pi-outro",
    });
    const done = await run(queue, {
      sendBatch,
      readActiveSession: async () => found(session),
      newId: () => "b",
    });
    expect(sendBatch).toHaveBeenCalledTimes(1);
    expect(done.ops.map((op) => op.opId)).toEqual(["op-create", "op-add-1"]);
    expect(done.ops[0].state).toBe("stuck");
    expect(done.ops[0].code).toBe("OPEN_SESSION_ALREADY_EXISTS");
    expect(done.ops[1].state).toBe("pending");
    expect(done.serverSessionId).toBeNull();
  });

  it("rejeição mantém a operação guardada e a seguinte segue sem depender dela", async () => {
    const queue = withAdds(baseQueue(), 2);
    const sendBatch = vi
      .fn()
      .mockResolvedValueOnce({
        results: [
          ok("op-create", 1),
          { operationId: "op-add-1", status: "rejected", code: "PAYLOAD_INVALID" },
          { operationId: "op-add-2", status: "blocked", code: "DEPENDENCY_FAILED" },
        ],
      })
      .mockImplementationOnce(async (_b: string, ops: SessionQueueOp[]) => ({
        results: ops.map((op, index) => ok(op.opId, 2 + index)),
      }));
    const done = await run(queue, {
      sendBatch,
      readActiveSession: async () => found(remote({ version: 1 })),
      newId: () => "b",
    });
    expect(sendBatch).toHaveBeenCalledTimes(2);
    expect(
      sentOps(sendBatch)[1].map((op) => [
        op.opId,
        op.expectedVersion,
        op.dependsOnOperationId,
      ]),
    ).toEqual([["op-add-2", 1, null]]);
    expect(done.ops.map((op) => [op.opId, op.state, op.code])).toEqual([
      ["op-add-1", "stuck", "PAYLOAD_INVALID"],
    ]);
  });
});

describe("envio (Adendo 3)", () => {
  it("1: série concluída durante a espera não se perde (junta por opId com a fila atual)", async () => {
    let stored = withAdds(baseQueue(), 1);
    let release!: (value: SyncBatchResponse) => void;
    let call = 0;
    const sendBatch = vi.fn(async (_batch: string, ops: SessionQueueOp[]) => {
      call += 1;
      if (call === 1) {
        return new Promise<SyncBatchResponse>((resolve) => {
          release = resolve;
        });
      }
      return { results: ops.map((op, index) => ok(op.opId, 3 + index)) };
    });
    const io: SyncIo = {
      sendBatch,
      readActiveSession: async () => none,
      newId: () => "b",
      readQueue: () => stored,
      saveQueue: (q) => {
        stored = structuredClone(q);
      },
    };
    const running = syncQueue(stored, io);
    await Promise.resolve();
    // cliques durante a espera: a série 2 entra na fila guardada
    stored = enqueueAddSet(stored, addInput(2));
    release({ results: [ok("op-create", 1), ok("op-add-1", 2)] });
    const outcome = await running;
    if (outcome.status !== "synced") throw new Error("ocupado");
    const done = outcome.queue;
    // a série que entrou durante a espera foi enviada na rodada seguinte e não se perdeu
    expect(sentOps(sendBatch)[1].map((op) => op.opId)).toEqual(["op-add-2"]);
    expect(done.ops).toHaveLength(0);
  });

  it("1: só um envio por vez", async () => {
    const queue = withAdds(baseQueue(), 1);
    let release!: (value: SyncBatchResponse) => void;
    const sendBatch = vi.fn(
      () =>
        new Promise<SyncBatchResponse>((resolve) => {
          release = resolve;
        }),
    );
    const io: SyncIo = {
      sendBatch,
      readActiveSession: async () => none,
      newId: () => "b",
    };
    const first = syncQueue(queue, io);
    const second = await syncQueue(queue, io);
    release({ results: [ok("op-create", 1), ok("op-add-1", 2)] });
    const outcome = await first;
    expect(second).toEqual({ status: "busy" });
    expect(sendBatch).toHaveBeenCalledTimes(1);
    expect(outcome.status).toBe("synced");
  });

  it("2: grava a fila refeita antes de reenviar", async () => {
    const queue = withAdds(baseQueue(), 2);
    const events: string[] = [];
    const saved: SessionQueue[] = [];
    const sendBatch = vi
      .fn()
      .mockImplementationOnce(async (_b: string, ops: SessionQueueOp[]) => {
        events.push("send");
        return {
          results: [
            ok("op-create", 1),
            { operationId: ops[1].opId, status: "conflict", code: "VERSION_CONFLICT" },
            { operationId: ops[2].opId, status: "blocked", code: "DEPENDENCY_FAILED" },
          ],
        };
      })
      .mockImplementationOnce(async (_b: string, ops: SessionQueueOp[]) => {
        events.push("send");
        return { results: ops.map((op, index) => ok(op.opId, 4 + index)) };
      });
    const done = await run(queue, {
      sendBatch,
      readActiveSession: async () => found(remote({ version: 3 })),
      newId: () => "b",
      saveQueue: (q) => {
        events.push("save");
        saved.push(structuredClone(q));
      },
    });
    // agora grava também o resultado do lote antes de reler a sessão (5.3)
    expect(events).toEqual(["save", "send", "save", "save", "send", "save"]);
    expect(saved[1].ops.map((op) => [op.opId, op.expectedVersion])).toEqual([
      ["op-add-1", 1],
      ["op-add-2", 2],
    ]);
    expect(saved[2].ops.map((op) => [op.opId, op.expectedVersion])).toEqual([
      ["op-add-1", 3],
      ["op-add-2", 4],
    ]);
    expect(done.ops).toHaveLength(0);
  });

  it("3: queda de rede na leitura da sessão não vira stuck: continua pending", async () => {
    const queue = withAdds(baseQueue(), 2);
    const sendBatch = vi.fn().mockResolvedValueOnce({
      results: [
        ok("op-create", 1),
        { operationId: "op-add-1", status: "conflict", code: "VERSION_CONFLICT" },
        { operationId: "op-add-2", status: "blocked", code: "DEPENDENCY_FAILED" },
      ],
    });
    const done = await run(queue, {
      sendBatch,
      readActiveSession: async () => failed,
      newId: () => "b",
    });
    expect(sendBatch).toHaveBeenCalledTimes(1);
    expect(done.ops.map((op) => [op.opId, op.state, op.code])).toEqual([
      ["op-add-1", "pending", null],
      ["op-add-2", "pending", null],
    ]);
    expect(stuckOp(done)).toBeNull();
  });

  it("4: série rejeitada não trava as seguintes: cadeia refeita sem depender dela", async () => {
    const queue = withAdds(baseQueue(), 3);
    const sendBatch = vi
      .fn()
      .mockImplementationOnce(async (_b: string, ops: SessionQueueOp[]) => ({
        results: [
          ok("op-create", 1),
          ok("op-add-1", 2),
          { operationId: ops[2].opId, status: "rejected", code: "PAYLOAD_INVALID" },
          { operationId: ops[3].opId, status: "blocked", code: "DEPENDENCY_FAILED" },
        ],
      }))
      .mockImplementationOnce(async (_b: string, ops: SessionQueueOp[]) => ({
        results: ops.map((op, index) => ok(op.opId, 3 + index)),
      }));
    const done = await run(queue, {
      sendBatch,
      readActiveSession: async () => found(remote({ version: 2 })),
      newId: () => "b",
    });
    const second = sentOps(sendBatch)[1];
    expect(
      second.map((op) => [op.opId, op.expectedVersion, op.dependsOnOperationId]),
    ).toEqual([["op-add-3", 2, null]]);
    expect(done.ops.map((op) => [op.opId, op.state, op.code])).toEqual([
      ["op-add-2", "stuck", "PAYLOAD_INVALID"],
    ]);
  });

  it("4: se quem falhou foi o início da sessão, nada segue", async () => {
    const queue = withAdds(baseQueue(), 2);
    const sendBatch = vi.fn().mockResolvedValueOnce({
      results: [
        { operationId: "op-create", status: "rejected", code: "PAYLOAD_INVALID" },
        { operationId: "op-add-1", status: "blocked", code: "DEPENDENCY_FAILED" },
        { operationId: "op-add-2", status: "blocked", code: "DEPENDENCY_FAILED" },
      ],
    });
    const readActiveSession = vi.fn();
    const done = await run(queue, {
      sendBatch,
      readActiveSession,
      newId: () => "b",
    });
    expect(sendBatch).toHaveBeenCalledTimes(1);
    expect(readActiveSession).not.toHaveBeenCalled();
    expect(done.ops.map((op) => [op.opId, op.state])).toEqual([
      ["op-create", "stuck"],
      ["op-add-1", "pending"],
      ["op-add-2", "pending"],
    ]);
    // e um novo sync não manda nada enquanto o CREATE estiver stuck
    const again = vi.fn();
    await run(done, { sendBatch: again, readActiveSession, newId: () => "b" });
    expect(again).not.toHaveBeenCalled();
  });

  it("4: retryStuck devolve stuck a pending uma vez", async () => {
    const queue = withAdds(baseQueue(), 2);
    const sendBatch = vi
      .fn()
      .mockResolvedValueOnce({
        results: [
          ok("op-create", 1),
          { operationId: "op-add-1", status: "rejected", code: "PAYLOAD_INVALID" },
          { operationId: "op-add-2", status: "rejected", code: "PAYLOAD_INVALID" },
        ],
      })
      .mockResolvedValueOnce({
        results: [
          { operationId: "op-add-1", status: "rejected", code: "PAYLOAD_INVALID" },
          ok("op-add-2", 3),
        ],
      });
    const first = await run(queue, {
      sendBatch,
      readActiveSession: async () => found(remote({ version: 2 })),
      newId: () => "b",
    });
    expect(first.ops.every((op) => op.state === "stuck")).toBe(true);
    const retried = retryStuck(first);
    expect(retried.ops.every((op) => op.state === "pending" && op.code === null)).toBe(
      true,
    );
    const second = await run(retried, {
      sendBatch,
      readActiveSession: async () => found(remote({ version: 2 })),
      newId: () => "b",
    });
    expect(second.ops.map((op) => [op.opId, op.state])).toEqual([["op-add-1", "stuck"]]);
    expect(sendBatch).toHaveBeenCalledTimes(2);
  });

  it("5: encerramento com série stuck espera; com confirmação, enfileira e mantém a série", async () => {
    const stuckQueue = withAdds(baseQueue(), 2);
    const sendBatch = vi.fn().mockResolvedValueOnce({
      results: [
        ok("op-create", 1),
        { operationId: "op-add-1", status: "rejected", code: "PAYLOAD_INVALID" },
        { operationId: "op-add-2", status: "rejected", code: "PAYLOAD_INVALID" },
      ],
    });
    const afterRetry = await run(stuckQueue, {
      sendBatch,
      readActiveSession: async () => found(remote({ version: 2 })),
      newId: () => "b",
    });
    expect(completeGate(afterRetry)).toBe("needs-confirm");
    const blocked = enqueueComplete(afterRetry, {
      opId: "op-complete",
      activeDurationSeconds: 900,
    });
    expect(blocked).toBe(afterRetry);
    const forced = enqueueComplete(
      afterRetry,
      { opId: "op-complete", activeDurationSeconds: 900 },
      { confirmStuck: true },
    );
    expect(forced.ops.filter((op) => op.kind === "COMPLETE_SESSION")).toHaveLength(1);
    expect(forced.ops.filter((op) => op.state === "stuck")).toHaveLength(2);
    const completeOp = forced.ops.find((op) => op.kind === "COMPLETE_SESSION");
    expect(completeOp?.dependsOnOperationId).toBeNull();
  });

  it("6 e 7: adoção ajusta o encerramento (resourceId, sem workoutSessionId) e a dependência", async () => {
    let queue = withAdds(baseQueue(), 3);
    queue = enqueueComplete(queue, { opId: "op-complete", activeDurationSeconds: 600 });
    const sendBatch = vi
      .fn()
      .mockResolvedValueOnce({
        results: [
          {
            operationId: "op-create",
            status: "conflict",
            code: "OPEN_SESSION_ALREADY_EXISTS",
          },
          { operationId: "op-add-1", status: "blocked", code: "DEPENDENCY_FAILED" },
          { operationId: "op-add-2", status: "blocked", code: "DEPENDENCY_FAILED" },
          { operationId: "op-add-3", status: "blocked", code: "DEPENDENCY_FAILED" },
          { operationId: "op-complete", status: "blocked", code: "DEPENDENCY_FAILED" },
        ],
      })
      .mockImplementationOnce(async (_b: string, ops: SessionQueueOp[]) => ({
        results: ops.map((op, index) => ok(op.opId, 5 + index)),
      }));
    const session = remote({
      sessionId: "sess-aberta",
      version: 4,
      exercises: [
        {
          workoutTemplateVersionExerciseId: "ex-1",
          sets: [
            {
              setLogId: "x1",
              setNumber: 1,
              repsCompleted: 10,
              loadKg: 80,
              loadUnit: "KG",
            },
            {
              setLogId: "x2",
              setNumber: 2,
              repsCompleted: 10,
              loadKg: 80,
              loadUnit: "KG",
            },
          ],
        },
      ],
    });
    const done = await run(queue, {
      sendBatch,
      readActiveSession: async () => found(session),
      newId: () => "b",
    });
    const second = sentOps(sendBatch)[1];
    expect(second.map((op) => op.opId)).toEqual(["op-add-3", "op-complete"]);
    expect(second[0].dependsOnOperationId).toBeNull();
    expect(second[1].dependsOnOperationId).toBe("op-add-3");
    expect(second[1].resourceId).toBe("sess-aberta");
    expect(second[1].payload).not.toHaveProperty("workoutSessionId");
    expect(second[0].payload.workoutSessionId).toBe("sess-aberta");
    expect(done.ops).toHaveLength(0);
  });

  it("8: adoção não descarta em silêncio: mesmo número com dados diferentes fica guardada", async () => {
    const queue = withAdds(baseQueue(), 1);
    const sendBatch = vi
      .fn()
      .mockResolvedValueOnce({
        results: [
          {
            operationId: "op-create",
            status: "conflict",
            code: "OPEN_SESSION_ALREADY_EXISTS",
          },
          { operationId: "op-add-1", status: "blocked", code: "DEPENDENCY_FAILED" },
        ],
      })
      .mockResolvedValueOnce({
        results: [
          { operationId: "op-add-1", status: "conflict", code: "DUPLICATE_SET_NUMBER" },
        ],
      });
    const session = remote({
      sessionId: "sess-aberta",
      version: 2,
      exercises: [
        {
          workoutTemplateVersionExerciseId: "ex-1",
          sets: [
            {
              setLogId: "outro-log",
              setNumber: 1,
              repsCompleted: 12,
              loadKg: 90,
              loadUnit: "KG",
            },
          ],
        },
      ],
    });
    const done = await run(queue, {
      sendBatch,
      readActiveSession: async () => found(session),
      newId: () => "b",
    });
    expect(sentOps(sendBatch)[1].map((op) => op.opId)).toEqual(["op-add-1"]);
    expect(done.ops).toHaveLength(1);
    expect(done.ops[0].state).toBe("stuck");
    expect(done.ops[0].code).toBe("DUPLICATE_SET_NUMBER");
  });

  it("11: resposta sem item reconhecido para a rodada e mantém tudo pending", async () => {
    const queue = withAdds(baseQueue(), 1);
    const sendBatch = vi.fn().mockResolvedValueOnce({
      results: [{ operationId: "op-desconhecido", status: "applied" }],
    });
    const done = await run(queue, {
      sendBatch,
      readActiveSession: async () => none,
      newId: () => "b",
    });
    expect(sendBatch).toHaveBeenCalledTimes(1);
    expect(done.ops.map((op) => [op.opId, op.state])).toEqual([
      ["op-create", "pending"],
      ["op-add-1", "pending"],
    ]);
  });
});

describe("Adendo 4 — Etapa 3.2", () => {
  it("1: COMPLETE não é enviado enquanto houver série stuck sem confirmação; confirmação grava e envia", async () => {
    const queue = enqueueComplete(withAdds(baseQueue(), 1), {
      opId: "op-complete",
      activeDurationSeconds: 100,
    });
    const sendBatch = vi
      .fn()
      .mockResolvedValueOnce({
        results: [
          ok("op-create", 1),
          { operationId: "op-add-1", status: "rejected", code: "PAYLOAD_INVALID" },
          { operationId: "op-complete", status: "blocked", code: "DEPENDENCY_FAILED" },
        ],
      })
      .mockImplementationOnce(async (_b: string, ops: SessionQueueOp[]) => ({
        results: ops.map((op, index) => ok(op.opId, 5 + index)),
      }));
    const readActiveSession = vi.fn().mockResolvedValue(found(remote({ version: 2 })));
    const first = await run(queue, { sendBatch, readActiveSession, newId: () => "b" });
    expect(sendBatch).toHaveBeenCalledTimes(1);
    expect(first.ops.map((op) => [op.opId, op.state])).toEqual([
      ["op-add-1", "stuck"],
      ["op-complete", "pending"],
    ]);
    expect(completeGate(first)).toBe("needs-confirm");
    // confirmar pelo enqueueComplete (confirmStuck) grava a confirmação sem criar outro encerramento
    const confirmed = enqueueComplete(
      first,
      { opId: "op-complete-2", activeDurationSeconds: 100 },
      { confirmStuck: true },
    );
    expect(confirmed.ops.filter((op) => op.kind === "COMPLETE_SESSION")).toHaveLength(1);
    expect(confirmed.closeConfirmed).toBe(true);
    expect(completeGate(confirmed)).toBe("already-closing");
    expect(completeGate(confirmClose(first))).toBe("already-closing");
    const second = await run(confirmed, {
      sendBatch,
      readActiveSession,
      newId: () => "b",
    });
    expect(sentOps(sendBatch)[1].map((op) => op.opId)).toEqual(["op-complete"]);
    expect(second.ops.map((op) => op.opId)).toEqual(["op-add-1"]);
  });

  it("2: série concluída durante a leitura da sessão não se perde", async () => {
    let stored = withAdds(baseQueue(), 2);
    let stage = 0;
    const sendBatch = vi.fn(
      async (_b: string, ops: SessionQueueOp[]): Promise<SyncBatchResponse> => {
        stage += 1;
        if (stage === 1) {
          return {
            results: [
              ok("op-create", 1),
              { operationId: "op-add-1", status: "conflict", code: "VERSION_CONFLICT" },
              { operationId: "op-add-2", status: "blocked", code: "DEPENDENCY_FAILED" },
            ],
          };
        }
        return { results: ops.map((op, index) => ok(op.opId, 10 + index)) };
      },
    );
    const io: SyncIo = {
      sendBatch,
      readActiveSession: async () => {
        // durante a leitura da sessão, o aluno conclui a série 3
        stored = enqueueAddSet(stored, addInput(3));
        return found(remote({ version: 2 }));
      },
      newId: () => "b",
      readQueue: () => stored,
      saveQueue: (q) => {
        stored = structuredClone(q);
      },
    };
    const done = await run(stored, io);
    expect(sentOps(sendBatch)[1].map((op) => op.opId)).toContain("op-add-3");
    expect(done.ops).toHaveLength(0);
  });

  it("4: troca de conta no meio do envio para na hora: nenhum envio nem gravação a mais", async () => {
    const queue = withAdds(baseQueue(), 2);
    let stored: SessionQueue = queue;
    let saves = 0;
    const sendBatch = vi.fn(async () => {
      stored = { ...structuredClone(queue), studentId: "aluno-2" };
      return {
        results: [ok("op-create", 1), ok("op-add-1", 2), ok("op-add-2", 3)],
      };
    });
    const io: SyncIo = {
      sendBatch,
      readActiveSession: async () => none,
      newId: () => "b",
      readQueue: () => stored,
      saveQueue: () => {
        saves += 1;
      },
    };
    const outcome = await syncQueue(queue, io);
    expect(outcome).toEqual({ status: "stopped" });
    expect(saves).toBe(1);
    expect(sendBatch).toHaveBeenCalledTimes(1);
  });

  it("2: fila guardada sumiu durante o envio (saída da conta) → stopped, sem gravar", async () => {
    const queue = withAdds(baseQueue(), 1);
    let stored: SessionQueue | null = queue;
    let saves = 0;
    const sendBatch = vi.fn(async () => {
      stored = null;
      return { results: [ok("op-create", 1), ok("op-add-1", 2)] };
    });
    const io: SyncIo = {
      sendBatch,
      readActiveSession: async () => none,
      newId: () => "b",
      readQueue: () => stored,
      saveQueue: () => {
        saves += 1;
      },
    };
    const outcome = await syncQueue(queue, io);
    expect(outcome).toEqual({ status: "stopped" });
    expect(saves).toBe(1);
    expect(sendBatch).toHaveBeenCalledTimes(1);
  });

  it("3: sessão aberta é outra → séries guardadas como SESSION_CLOSED, sem tocar na outra", async () => {
    const queue = withAdds(baseQueue(), 1);
    const sendBatch = vi.fn().mockResolvedValueOnce({
      results: [
        ok("op-create", 1),
        { operationId: "op-add-1", status: "conflict", code: "VERSION_CONFLICT" },
      ],
    });
    const outra = remote({ sessionId: "sess-outra", version: 1 });
    const done = await run(queue, {
      sendBatch,
      readActiveSession: async () => found(outra),
      newId: () => "b",
    });
    expect(sendBatch).toHaveBeenCalledTimes(1);
    expect(done.ops.map((op) => [op.opId, op.state, op.code])).toEqual([
      ["op-add-1", "stuck", "SESSION_CLOSED"],
    ]);
    expect(done.serverSessionId).toBe("sess-1");
  });

  it("4: retryStuck tocado durante um envio não se perde na junção das filas", async () => {
    let base = withAdds(baseQueue(), 2);
    base = {
      ...base,
      ops: base.ops.map((op, index) =>
        index === 2 ? { ...op, state: "stuck" as const, code: "PAYLOAD_INVALID" } : op,
      ),
    };
    let stored: SessionQueue = base;
    let release!: (value: SyncBatchResponse) => void;
    let calls = 0;
    const sendBatch = vi.fn(async (_b: string, ops: SessionQueueOp[]) => {
      calls += 1;
      if (calls === 1) {
        return new Promise<SyncBatchResponse>((resolve) => {
          release = resolve;
        });
      }
      return { results: ops.map((op, index) => ok(op.opId, 3 + index)) };
    });
    const io: SyncIo = {
      sendBatch,
      readActiveSession: async () => none,
      newId: () => "b",
      readQueue: () => stored,
      saveQueue: (q) => {
        stored = structuredClone(q);
      },
    };
    const running = syncQueue(stored, io);
    await Promise.resolve();
    // durante o envio, o aluno toca em "tentar de novo": a série stuck volta a pending
    stored = retryStuck(stored);
    release({ results: [ok("op-create", 1), ok("op-add-1", 2)] });
    const outcome = await running;
    if (outcome.status !== "synced") throw new Error("ocupado");
    // a série 2 (stuck → pending pelo retry durante o envio) foi enviada na volta seguinte
    expect(sentOps(sendBatch)[1].map((op) => op.opId)).toEqual(["op-add-2"]);
    expect(outcome.queue.ops).toHaveLength(0);
  });

  it("5: retryStuck zera conflictAttempts", () => {
    const base = withAdds(baseQueue(), 1);
    const stuckQueue: SessionQueue = {
      ...base,
      conflictAttempts: 3,
      ops: base.ops.map((op, index) =>
        index === 1 ? { ...op, state: "stuck" as const, code: "VERSION_CONFLICT" } : op,
      ),
    };
    const retried = retryStuck(stuckQueue);
    expect(retried.conflictAttempts).toBe(0);
    expect(retried.ops[1].state).toBe("pending");
  });

  it("6: série em sessão fechada em outro aparelho vira stuck SESSION_CLOSED", async () => {
    const queue = withAdds(baseQueue(), 2);
    const sendBatch = vi.fn().mockResolvedValueOnce({
      results: [
        ok("op-create", 1),
        {
          operationId: "op-add-1",
          status: "conflict",
          code: "INVALID_SESSION_TRANSITION",
        },
        {
          operationId: "op-add-2",
          status: "conflict",
          code: "INVALID_SESSION_TRANSITION",
        },
      ],
    });
    const done = await run(queue, {
      sendBatch,
      readActiveSession: async () => found(remote()),
      newId: () => "b",
    });
    expect(sendBatch).toHaveBeenCalledTimes(1);
    expect(done.ops.map((op) => [op.opId, op.state, op.code])).toEqual([
      ["op-add-1", "stuck", "SESSION_CLOSED"],
      ["op-add-2", "stuck", "SESSION_CLOSED"],
    ]);
  });

  it("6: CREATE aplicado e leitura sem sessão aberta guarda as séries como SESSION_CLOSED", async () => {
    const queue = withAdds(baseQueue(), 1);
    const sendBatch = vi.fn().mockResolvedValueOnce({
      results: [
        ok("op-create", 1),
        { operationId: "op-add-1", status: "conflict", code: "VERSION_CONFLICT" },
      ],
    });
    const done = await run(queue, {
      sendBatch,
      readActiveSession: async () => none,
      newId: () => "b",
    });
    expect(sendBatch).toHaveBeenCalledTimes(1);
    expect(done.ops.map((op) => [op.opId, op.state, op.code])).toEqual([
      ["op-add-1", "stuck", "SESSION_CLOSED"],
    ]);
  });

  it("6: COMPLETE com sessão já fechada e sem séries restantes é tratado como encerrado", async () => {
    let queue = withAdds(baseQueue(), 1);
    const sendBatch = vi
      .fn()
      .mockResolvedValueOnce({ results: [ok("op-create", 1), ok("op-add-1", 2)] });
    queue = await run(queue, {
      sendBatch,
      readActiveSession: async () => none,
      newId: () => "b",
    });
    queue = enqueueComplete(queue, { opId: "op-complete", activeDurationSeconds: 300 });
    sendBatch.mockResolvedValueOnce({
      results: [
        {
          operationId: "op-complete",
          status: "conflict",
          code: "INVALID_SESSION_TRANSITION",
        },
      ],
    });
    const done = await run(queue, {
      sendBatch,
      readActiveSession: async () => none,
      newId: () => "b",
    });
    expect(done.ops).toHaveLength(0);
    expect(done.closing).toBe(true);
  });

  it("7: confirmStuck depois de já encerrado não cria segundo encerramento", async () => {
    let queue = withAdds(baseQueue(), 1);
    const sendBatch = vi
      .fn()
      .mockResolvedValueOnce({ results: [ok("op-create", 1), ok("op-add-1", 2)] })
      .mockResolvedValueOnce({ results: [ok("op-complete", 3)] });
    queue = await run(queue, {
      sendBatch,
      readActiveSession: async () => none,
      newId: () => "b",
    });
    queue = enqueueComplete(queue, { opId: "op-complete", activeDurationSeconds: 60 });
    const closed = await run(queue, {
      sendBatch,
      readActiveSession: async () => none,
      newId: () => "b",
    });
    expect(closed.ops).toHaveLength(0);
    const again = enqueueComplete(
      closed,
      { opId: "op-complete-2", activeDurationSeconds: 60 },
      { confirmStuck: true },
    );
    expect(again).toBe(closed);
    expect(again.ops).toHaveLength(0);
  });
});

describe("Adendo 9 — repetição/carga sem valor (null)", () => {
  it("repsCompleted null: campo fica de fora do envelope; comparação trata null e ausente como iguais", () => {
    const queue = enqueueAddSet(baseQueue(), {
      ...addInput(1),
      repsCompleted: null,
      loadKg: null,
    });
    const op = queue.ops[queue.ops.length - 1];
    expect("repsCompleted" in op.payload).toBe(false);
    expect("loadKg" in op.payload).toBe(false);
    expect(
      sameSetData(op, {
        setLogId: "set-1",
        setNumber: 1,
        repsCompleted: null,
        loadKg: null,
      }),
    ).toBe(true);
    expect(sameSetData(op, { setLogId: "set-1", setNumber: 1 })).toBe(true);
    expect(sameSetData(op, { setLogId: "set-1", setNumber: 1, repsCompleted: 5 })).toBe(
      false,
    );
    const withValues = enqueueAddSet(baseQueue(), {
      ...addInput(2),
      repsCompleted: 10,
      loadKg: 80,
    });
    const opValues = withValues.ops[withValues.ops.length - 1];
    expect(opValues.payload.repsCompleted).toBe(10);
    expect(opValues.payload.loadKg).toBe(80);
    expect(
      sameSetData(opValues, {
        setLogId: "set-2",
        setNumber: 2,
        repsCompleted: 10,
        loadKg: 80,
        loadUnit: "KG",
      }),
    ).toBe(true);
    expect(
      sameSetData(opValues, {
        setLogId: "set-2",
        setNumber: 2,
        repsCompleted: 10,
        loadKg: null,
        loadUnit: "KG",
      }),
    ).toBe(false);
  });
});

describe("Adendo 10 — série sem repetições já na fila (dado antigo)", () => {
  it("volta rejected PAYLOAD_INVALID, fica guardada e a seguinte segue com a cadeia refeita", async () => {
    const queue = enqueueAddSet(baseQueue(), {
      ...addInput(1),
      repsCompleted: null,
      loadKg: null,
    });
    const withNext = enqueueAddSet(queue, addInput(2, { setNumber: 2 }));
    expect(withNext.ops[1].payload.repsCompleted).toBeUndefined();
    const sendBatch = vi
      .fn()
      .mockImplementationOnce(async () => ({
        results: [
          ok("op-create", 1),
          { operationId: "op-add-1", status: "rejected", code: "PAYLOAD_INVALID" },
          { operationId: "op-add-2", status: "blocked", code: "DEPENDENCY_FAILED" },
        ],
      }))
      .mockImplementationOnce(async (_b: string, ops: SessionQueueOp[]) => ({
        results: ops.map((op) => ok(op.opId, 2)),
      }));
    const done = await run(withNext, {
      sendBatch,
      readActiveSession: async () => found(remote({ version: 1 })),
      newId: () => "b",
    });
    expect(done.ops.map((op) => [op.opId, op.state, op.code])).toEqual([
      ["op-add-1", "stuck", "PAYLOAD_INVALID"],
    ]);
    expect(sentOps(sendBatch)[1].map((op) => op.opId)).toEqual(["op-add-2"]);
  });
});

describe("5.3 — fila gravada de verdade (readQueue + saveQueue): recusada fica stuck e não volta", () => {
  it("série rejeitada fica stuck, não é reenviada; a seguinte entra com a cadeia refeita", async () => {
    const queue = withAdds(baseQueue(), 2);
    let stored: SessionQueue = structuredClone(queue);
    const sendBatch = vi
      .fn()
      .mockImplementationOnce(async () => ({
        results: [
          ok("op-create", 1),
          { operationId: "op-add-1", status: "rejected", code: "PAYLOAD_INVALID" },
          { operationId: "op-add-2", status: "blocked", code: "DEPENDENCY_FAILED" },
        ],
      }))
      .mockImplementationOnce(async (_b: string, ops: SessionQueueOp[]) => ({
        results: ops.map((op, index) => ok(op.opId, 2 + index)),
      }));
    const done = await run(queue, {
      sendBatch,
      readActiveSession: async () => found(remote({ version: 1 })),
      newId: () => "b",
      saveQueue: (current) => {
        stored = structuredClone(current);
      },
      readQueue: async () => structuredClone(stored),
    });
    expect(done.ops.map((op) => [op.opId, op.state, op.code])).toEqual([
      ["op-add-1", "stuck", "PAYLOAD_INVALID"],
    ]);
    const calls = sentOps(sendBatch);
    expect(calls).toHaveLength(2);
    expect(
      calls[1].map((op) => [op.opId, op.expectedVersion, op.dependsOnOperationId]),
    ).toEqual([["op-add-2", 1, null]]);
  });
});
