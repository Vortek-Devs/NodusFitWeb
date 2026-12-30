import { describe, expect, it, vi } from "vitest";
import {
  createSessionQueue,
  enqueueAddSet,
  enqueueComplete,
  parseStoredQueue,
  pendingCount,
  type RemoteSession,
  type SessionQueue,
  type SessionQueueOp,
  type SyncResultItem,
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

function withAdds(queue: SessionQueue, count: number): SessionQueue {
  let next = queue;
  for (let n = 1; n <= count; n += 1) {
    next = enqueueAddSet(next, {
      opId: `op-add-${n}`,
      setLogId: `set-${n}`,
      setNumber: n,
      workoutTemplateVersionExerciseId: "ex-1",
      repsCompleted: 10,
      loadKg: 80,
      recordedAt: "2026-12-30T09:00:00.000Z",
    });
  }
  return next;
}

const ok = (operationId: string, canonicalVersion: number): SyncResultItem => ({
  operationId,
  status: "applied",
  canonicalVersion,
});

function sentOps(fn: ReturnType<typeof vi.fn>): SessionQueueOp[][] {
  return fn.mock.calls.map((call) => call[1] as SessionQueueOp[]);
}

describe("fila no aparelho", () => {
  it("toque duplo em Concluir série não cria duas séries", () => {
    let q = baseQueue();
    const input = {
      opId: "op-add-1",
      setLogId: "set-1",
      setNumber: 1,
      workoutTemplateVersionExerciseId: "ex-1",
      repsCompleted: 10,
      loadKg: 80,
      recordedAt: "2026-12-30T09:00:00.000Z",
    };
    q = enqueueAddSet(q, input);
    const again = enqueueAddSet(q, {
      ...input,
      opId: "op-add-outro",
      setLogId: "set-outro",
    });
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

  it("arquivo de fila inválido não pode apagar a fila", () => {
    expect(parseStoredQueue("{corrompido").ok).toBe(false);
    expect(parseStoredQueue(null).ok).toBe(false);
    expect(parseStoredQueue('{"version":2}').ok).toBe(false);
    const q = withAdds(baseQueue(), 1);
    const parsed = parseStoredQueue(serializeQueue(q));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.queue).toEqual(q);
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
    const afterDrop = await syncQueue(queue, io);
    expect(afterDrop).toEqual(queue);
    expect(sendBatch).toHaveBeenCalledTimes(1);
    const afterReplay = await syncQueue(afterDrop, io);
    expect(sentOps(sendBatch)[1]).toEqual(sentOps(sendBatch)[0]);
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
      .mockResolvedValueOnce({
        results: [ok("op-add-2", 4), ok("op-add-3", 5)],
      });
    const remote: RemoteSession = {
      sessionId: "sess-1",
      workoutAssignmentId: "as-1",
      trainingPlanVersionItemId: "pi-1",
      version: 3,
      status: "IN_PROGRESS",
      exercises: [{ workoutTemplateVersionExerciseId: "ex-1", sets: [] }],
    };
    const readActiveSession = vi.fn().mockResolvedValue(remote);
    const done = await syncQueue(queue, {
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
    expect(sentOps(sendBatch)[1][0].dependsOnOperationId).toBe("op-add-1");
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
    const remote: RemoteSession = {
      sessionId: "sess-1",
      workoutAssignmentId: "as-1",
      trainingPlanVersionItemId: "pi-1",
      version: 1,
      status: "IN_PROGRESS",
      exercises: [],
    };
    const done = await syncQueue(queue, {
      sendBatch,
      readActiveSession: async () => remote,
      newId: () => "b",
      maxConflictAttempts: 2,
    });
    expect(done.ops).toHaveLength(1);
    expect(done.ops[0].opId).toBe("op-add-1");
    expect(stuckOp(done)?.code).toBe("CONFLICT_LIMIT");
    // 1 envio inicial + 2 tentativas após conflito
    expect(sendBatch).toHaveBeenCalledTimes(3);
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
    const remote: RemoteSession = {
      sessionId: "sess-1",
      workoutAssignmentId: "as-1",
      trainingPlanVersionItemId: "pi-1",
      version: 2,
      status: "IN_PROGRESS",
      exercises: [
        {
          workoutTemplateVersionExerciseId: "ex-1",
          sets: [{ setLogId: "set-1", setNumber: 1 }],
        },
      ],
    };
    const done = await syncQueue(queue, {
      sendBatch,
      readActiveSession: async () => remote,
      newId: () => "b",
    });
    expect(done.ops).toHaveLength(0);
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
    const remote: RemoteSession = {
      sessionId: "sess-1",
      workoutAssignmentId: "as-1",
      trainingPlanVersionItemId: "pi-1",
      version: 2,
      status: "IN_PROGRESS",
      exercises: [{ workoutTemplateVersionExerciseId: "ex-1", sets: [] }],
    };
    const done = await syncQueue(queue, {
      sendBatch,
      readActiveSession: async () => remote,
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
    const remote: RemoteSession = {
      sessionId: "sess-aberta",
      workoutAssignmentId: "as-1",
      trainingPlanVersionItemId: "pi-1",
      version: 2,
      status: "IN_PROGRESS",
      exercises: [
        {
          workoutTemplateVersionExerciseId: "ex-1",
          sets: [{ setLogId: "set-ja-feita", setNumber: 1 }],
        },
      ],
    };
    const done = await syncQueue(queue, {
      sendBatch,
      readActiveSession: async () => remote,
      newId: () => "b",
    });
    const second = sentOps(sendBatch)[1];
    expect(second.map((op) => op.opId)).toEqual(["op-add-2"]);
    expect(second[0].payload.workoutSessionId).toBe("sess-aberta");
    expect(second[0].expectedVersion).toBe(2);
    expect(second[0].dependsOnOperationId).toBeNull();
    expect(done.serverSessionId).toBe("sess-aberta");
    expect(done.ops).toHaveLength(0);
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
    const remote: RemoteSession = {
      sessionId: "sess-outro",
      workoutAssignmentId: "as-outro",
      trainingPlanVersionItemId: "pi-outro",
      version: 1,
      status: "IN_PROGRESS",
      exercises: [],
    };
    const done = await syncQueue(queue, {
      sendBatch,
      readActiveSession: async () => remote,
      newId: () => "b",
    });
    expect(sendBatch).toHaveBeenCalledTimes(1);
    expect(done.ops.map((op) => op.opId)).toEqual(["op-create", "op-add-1"]);
    expect(done.ops[0].state).toBe("stuck");
    expect(done.ops[0].code).toBe("OPEN_SESSION_ALREADY_EXISTS");
    expect(done.ops[1].state).toBe("pending");
    expect(done.serverSessionId).toBeNull();
  });

  it("rejeição mantém a operação guardada e para o envio", async () => {
    const queue = withAdds(baseQueue(), 2);
    const sendBatch = vi.fn().mockResolvedValueOnce({
      results: [
        ok("op-create", 1),
        { operationId: "op-add-1", status: "rejected", code: "PAYLOAD_INVALID" },
        { operationId: "op-add-2", status: "blocked", code: "DEPENDENCY_FAILED" },
      ],
    });
    const done = await syncQueue(queue, {
      sendBatch,
      readActiveSession: vi.fn(),
      newId: () => "b",
    });
    expect(sendBatch).toHaveBeenCalledTimes(1);
    expect(done.ops.map((op) => [op.opId, op.state, op.code])).toEqual([
      ["op-add-1", "stuck", "PAYLOAD_INVALID"],
      ["op-add-2", "pending", null],
    ]);
  });
});
