import { afterEach, describe, expect, it, vi } from "vitest";
import { completeCurrentSet, newSessionState } from "./workout-session-controller";
import {
  createSessionQueue,
  enqueueAddSet,
  retryStuck,
  serializeQueue,
} from "./workout-session-queue";
import {
  forgetClosedSession,
  type KeyValueStore,
  listStoredQueues,
  listStoredSessions,
  queueStorageKey,
  readStoredQueue,
  type StoredQueueRead,
  studentSessionsKey,
  writeStoredQueue,
} from "./workout-session-storage";

function memoryStore(): KeyValueStore & { data: Map<string, string>; log: string[] } {
  const data = new Map<string, string>();
  const log: string[] = [];
  return {
    data,
    log,
    getItem: (key) => {
      log.push(`get:${key}`);
      return data.has(key) ? (data.get(key) as string) : null;
    },
    setItem: async (key, value) => {
      await Promise.resolve();
      log.push(`set:${key}`);
      data.set(key, value);
    },
    removeItem: async (key) => {
      await Promise.resolve();
      log.push(`del:${key}`);
      data.delete(key);
    },
  };
}

function queue(sessionId = "sess-1", studentId = "aluno-1") {
  return createSessionQueue({
    studentId,
    sessionId,
    opId: "op-create",
    assignmentId: "as-1",
    planItemId: "pi-1",
    scheduledDate: "2026-12-30",
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("armazenamento da fila (Web)", () => {
  it("lê: vazia, inválida e ok; inválida não é apagada nem sobrescrita", async () => {
    const store = memoryStore();
    expect(await readStoredQueue(store, "aluno-1", "sess-1")).toEqual({
      status: "empty",
    });
    const key = queueStorageKey("aluno-1", "sess-1");
    store.data.set(key, "{quebrado");
    const read = await readStoredQueue(store, "aluno-1", "sess-1");
    expect(read.status).toBe("invalid");
    // a leitura não apaga nem sobrescreve o arquivo inválido
    expect(store.data.get(key)).toBe("{quebrado");
    expect(
      store.log.filter((entry) => entry.startsWith("set:") || entry.startsWith("del:")),
    ).toEqual([]);

    // chave inválida não é sobrescrita (item 6): para gravar, a chave precisa estar livre
    store.data.delete(key);
    const good = queue();
    await writeStoredQueue(store, good);
    const ok = await readStoredQueue(store, "aluno-1", "sess-1");
    expect(ok.status).toBe("ok");
    if (ok.status === "ok") {
      const parsed = ok as Extract<StoredQueueRead, { status: "ok" }>;
      expect(parsed.queue).toEqual(good);
    }
  });

  it("uma chave por aluno: a fila de um aluno não aparece para o outro", async () => {
    const store = memoryStore();
    await writeStoredQueue(store, queue("sess-1", "aluno-1"));
    expect((await readStoredQueue(store, "aluno-2", "sess-1")).status).toBe("empty");
    expect((await readStoredQueue(store, "aluno-1", "sess-1")).status).toBe("ok");
  });

  it("adoção de sessão: grava na chave nova e remove a antiga (sem órfã nem duplicada)", async () => {
    const store = memoryStore();
    const oldQueue = queue("sess-local");
    await writeStoredQueue(store, oldQueue);
    const adopted = queue("sess-aberta");
    await writeStoredQueue(store, adopted, "sess-local");

    expect(store.data.has(queueStorageKey("aluno-1", "sess-local"))).toBe(false);
    expect(store.data.has(queueStorageKey("aluno-1", "sess-aberta"))).toBe(true);
    const read = await readStoredQueue(store, "aluno-1", "sess-aberta");
    expect(read.status).toBe("ok");
    const queueKeys = [...store.data.keys()].filter(
      (key) => !key.endsWith(".sessions") && !key.endsWith(".closed"),
    );
    expect(queueKeys).toEqual([queueStorageKey("aluno-1", "sess-aberta")]);
  });

  it("gravações em sequência, uma de cada vez, e a última vence", async () => {
    const store = memoryStore();
    const first = queue("sess-1");
    const second = enqueueAddSet(first, {
      opId: "op-add-1",
      setLogId: "set-1",
      setNumber: 1,
      workoutTemplateVersionExerciseId: "ex-1",
      repsCompleted: 10,
      loadKg: 80,
      recordedAt: "2026-12-30T09:00:00.000Z",
    });
    await Promise.all([writeStoredQueue(store, first), writeStoredQueue(store, second)]);
    const key = queueStorageKey("aluno-1", "sess-1");
    const sets = store.log.filter((entry) => entry === `set:${key}`);
    expect(sets).toEqual([`set:${key}`, `set:${key}`]);
    expect(store.data.get(key)).toBe(serializeQueue(second));
  });

  it("erro de leitura do aparelho → failed (não vira fila vazia)", async () => {
    const store: KeyValueStore = {
      getItem: () => {
        throw new Error("storage indisponível");
      },
      setItem: () => {},
    };
    expect(await readStoredQueue(store, "aluno-1", "sess-1")).toEqual({
      status: "failed",
    });
  });
});

describe("Adendo 5, ponto 1 — lista de sessões por aluno (reabrir offline)", () => {
  it("fechar offline no meio e reabrir offline volta ao mesmo ponto", async () => {
    const store = memoryStore();
    const q = queue("sess-1");
    await writeStoredQueue(store, q);
    // reabriu offline: não sabe o sessionId, descobre pela lista do aluno
    const list = await listStoredSessions(store, "aluno-1");
    expect(list.status).toBe("ok");
    const queues = (await listStoredQueues(store, "aluno-1")).queues;
    expect(queues).toHaveLength(1);
    expect(queues[0]).toEqual(q);
  });

  it("duas sessões pendentes do mesmo aluno aparecem as duas", async () => {
    const store = memoryStore();
    await writeStoredQueue(store, queue("sess-1"));
    await writeStoredQueue(store, queue("sess-2"));
    const queues = (await listStoredQueues(store, "aluno-1")).queues;
    expect(queues.map((item) => item.sessionId).sort()).toEqual(["sess-1", "sess-2"]);
  });

  it("aluno B não vê a lista do aluno A", async () => {
    const store = memoryStore();
    await writeStoredQueue(store, queue("sess-1", "aluno-1"));
    expect((await listStoredSessions(store, "aluno-2")).status).toBe("empty");
    expect(await listStoredQueues(store, "aluno-2")).toEqual({
      listStatus: "empty",
      queues: [],
      problems: [],
    });
  });

  it("adoção tira a sessão antiga e põe a nova; fila esvaziada sai da lista", async () => {
    const store = memoryStore();
    await writeStoredQueue(store, queue("sess-local"));
    const adopted = queue("sess-aberta");
    await writeStoredQueue(store, adopted, "sess-local");
    const afterAdopt = await listStoredSessions(store, "aluno-1");
    expect(afterAdopt).toEqual({ status: "ok", sessionIds: ["sess-aberta"] });
    // treino ABERTO que já enviou tudo (ops vazio, closing false) CONTINUA na lista
    await writeStoredQueue(store, { ...queue("sess-aberta"), ops: [] });
    expect(await listStoredSessions(store, "aluno-1")).toEqual({
      status: "ok",
      sessionIds: ["sess-aberta"],
    });
    // só o ENCERRADO que já enviou tudo (ops vazio E closing) sai da lista e apaga a fila
    await writeStoredQueue(store, { ...queue("sess-aberta"), ops: [], closing: true });
    expect(await listStoredSessions(store, "aluno-1")).toEqual({
      status: "ok",
      sessionIds: [],
    });
    expect(store.data.has(queueStorageKey("aluno-1", "sess-aberta"))).toBe(false);
  });
});

describe("Adendo 6 (B0)", () => {
  it("2: forgetClosedSession — servidor confirma fechada e fila sem operações sai da lista; com operação fica; failed não confirma", async () => {
    const store = memoryStore();
    const closed = { ...queue("sess-1"), ops: [] };
    await writeStoredQueue(store, closed);
    expect(
      await forgetClosedSession(store, "aluno-1", "sess-1", { status: "failed" }),
    ).toBe("notSaved");
    expect((await listStoredSessions(store, "aluno-1")).status).toBe("ok");
    expect(
      await forgetClosedSession(store, "aluno-1", "sess-1", { status: "none" }),
    ).toBe("saved");
    expect(await listStoredSessions(store, "aluno-1")).toEqual({
      status: "ok",
      sessionIds: [],
    });
    expect(store.data.has(queueStorageKey("aluno-1", "sess-1"))).toBe(false);

    const withOps = queue("sess-2");
    await writeStoredQueue(store, withOps);
    expect(
      await forgetClosedSession(store, "aluno-1", "sess-2", { status: "none" }),
    ).toBe("notSaved");
    const stillThere = await listStoredSessions(store, "aluno-1");
    expect(stillThere.status === "ok" ? stillThere.sessionIds : []).toEqual(["sess-2"]);
  });

  it("pós-Luna2 (d): usa navigator.locks quando disponível e mantém fallback sem ele", async () => {
    const request = vi.fn((_name: string, callback: () => Promise<unknown>) =>
      callback(),
    );
    vi.stubGlobal("navigator", { locks: { request } });
    const store = memoryStore();
    await writeStoredQueue(store, queue("sess-1"));
    expect(request).toHaveBeenCalledWith("nodusfit-treino-fila", expect.any(Function));
    expect((await readStoredQueue(store, "aluno-1", "sess-1")).status).toBe("ok");
    vi.unstubAllGlobals();
    const fallbackStore = memoryStore();
    await writeStoredQueue(fallbackStore, queue("sess-1"));
    expect((await readStoredQueue(fallbackStore, "aluno-1", "sess-1")).status).toBe("ok");
  });

  it("Luna delta4 (2): duas abas a partir de Q0 preservam opA e opB (snapshot antigo não sobrescreve)", async () => {
    const store = memoryStore();
    await writeStoredQueue(store, queue("sess-1"));
    const baseRead = await readStoredQueue(store, "aluno-1", "sess-1");
    if (baseRead.status !== "ok") throw new Error("Q0 devia estar gravada");
    // duas abas leem o mesmo snapshot Q0 antes de qualquer escrita
    const snapA = structuredClone(baseRead.queue);
    const snapB = structuredClone(baseRead.queue);
    const add = (q: typeof snapA, opId: string, setLogId: string, setNumber: number) =>
      enqueueAddSet(q, {
        opId,
        setLogId,
        setNumber,
        workoutTemplateVersionExerciseId: "ex-1",
        repsCompleted: 10,
        loadKg: 20,
        recordedAt: "2026-12-30T10:00:00.000Z",
      });
    const withA = add(snapA, "op-add-a", "set-a", 1);
    const withB = add(snapB, "op-add-b", "set-b", 2);
    await writeStoredQueue(store, withA);
    await writeStoredQueue(store, withB);
    const both = await readStoredQueue(store, "aluno-1", "sess-1");
    if (both.status !== "ok") throw new Error("fila final devia existir");
    expect(both.queue.ops.map((op) => op.opId)).toEqual(
      expect.arrayContaining(["op-add-a", "op-add-b"]),
    );
    // snapshot antigo puro (Q0 sem as novas) também não apaga nenhuma das duas
    await writeStoredQueue(store, snapA);
    const afterOld = await readStoredQueue(store, "aluno-1", "sess-1");
    if (afterOld.status !== "ok")
      throw new Error("fila após snapshot antigo devia existir");
    expect(afterOld.queue.ops.map((op) => op.opId)).toEqual(
      expect.arrayContaining(["op-add-a", "op-add-b"]),
    );
  });

  it("delta5 r2 (1): fechar com snapshot vazio não apaga op pendente de outra aba", async () => {
    const store = memoryStore();
    const base = queue("sess-1");
    await writeStoredQueue(store, base);
    const withA = enqueueAddSet(base, {
      opId: "op-add-a",
      setLogId: "set-a",
      setNumber: 1,
      workoutTemplateVersionExerciseId: "ex-1",
      repsCompleted: 10,
      loadKg: 20,
      recordedAt: "2026-12-30T10:00:00.000Z",
    });
    await writeStoredQueue(store, withA);
    // snapshot stale de B: encerrado/vazio, sem conhecer op-add-a
    await writeStoredQueue(store, { ...base, ops: [], closing: true });
    const read = await readStoredQueue(store, "aluno-1", "sess-1");
    expect(read.status).toBe("ok");
    if (read.status === "ok") {
      expect(read.queue.ops.map((op) => op.opId)).toContain("op-add-a");
      expect(read.queue.closing).toBe(true);
    }
  });

  it("delta5 r2 (1): snapshot não-encerrado depois da chave apagada não ressuscita a sessão", async () => {
    const store = memoryStore();
    const base = queue("sess-1");
    await writeStoredQueue(store, base);
    // treino aberto que já enviou tudo (ops vazio) e depois o fechamento legítimo: apaga a chave
    await writeStoredQueue(store, { ...base, ops: [] });
    await writeStoredQueue(store, { ...base, ops: [], closing: true });
    expect((await readStoredQueue(store, "aluno-1", "sess-1")).status).toBe("empty");
    // snapshot antigo (não-encerrado) atrasado após a exclusão
    const stale = enqueueAddSet(base, {
      opId: "op-stale",
      setLogId: "set-stale",
      setNumber: 2,
      workoutTemplateVersionExerciseId: "ex-1",
      repsCompleted: 8,
      loadKg: 20,
      recordedAt: "2026-12-30T10:00:00.000Z",
    });
    await writeStoredQueue(store, stale);
    expect(store.data.has(queueStorageKey("aluno-1", "sess-1"))).toBe(false);
    expect((await readStoredQueue(store, "aluno-1", "sess-1")).status).toBe("empty");
  });

  it("delta5 r2 (2): snapshot stale não libera stuck/sendBlocked; retry tocado libera", async () => {
    const store = memoryStore();
    const base = enqueueAddSet(queue("sess-1"), {
      opId: "op-add-1",
      setLogId: "set-1",
      setNumber: 1,
      workoutTemplateVersionExerciseId: "ex-1",
      repsCompleted: 10,
      loadKg: 20,
      recordedAt: "2026-12-30T10:00:00.000Z",
    });
    await writeStoredQueue(store, base);
    const refused = structuredClone(base);
    refused.ops = refused.ops.map((op) =>
      op.kind === "ADD_SET" ? { ...op, state: "stuck" as const, code: "E_TESTE" } : op,
    );
    refused.sendBlocked = "refused";
    await writeStoredQueue(store, refused);
    // snapshot antigo de Q0 (pending/sem recusa) chega atrasado
    await writeStoredQueue(store, structuredClone(base));
    let read = await readStoredQueue(store, "aluno-1", "sess-1");
    if (read.status !== "ok") throw new Error("fila devia existir");
    expect(read.queue.sendBlocked).toBe("refused");
    expect(read.queue.ops.find((op) => op.opId === "op-add-1")).toMatchObject({
      state: "stuck",
      code: "E_TESTE",
    });
    // retry de verdade (tocado sobre o estado recusado) libera
    await writeStoredQueue(store, retryStuck(read.queue));
    read = await readStoredQueue(store, "aluno-1", "sess-1");
    if (read.status !== "ok") throw new Error("fila devia existir após retry");
    expect(read.queue.sendBlocked).toBeNull();
    expect(read.queue.ops.find((op) => op.opId === "op-add-1")).toMatchObject({
      state: "pending",
      code: null,
    });
  });

  it("delta5 r2 (2): appliedSetKeys é terminal/monotônico (não readiciona série já aplicada)", async () => {
    const store = memoryStore();
    const base = enqueueAddSet(queue("sess-1"), {
      opId: "op-add-1",
      setLogId: "set-1",
      setNumber: 1,
      workoutTemplateVersionExerciseId: "ex-1",
      repsCompleted: 10,
      loadKg: 20,
      recordedAt: "2026-12-30T10:00:00.000Z",
    });
    const applied = {
      ...base,
      ops: base.ops.filter((op) => op.kind !== "ADD_SET"),
      appliedSetKeys: ["add:ex-1:1"],
    };
    await writeStoredQueue(store, applied);
    // snapshot stale com o ADD_SET antigo (mesma dedupeKey já aplicada)
    await writeStoredQueue(store, base);
    const read = await readStoredQueue(store, "aluno-1", "sess-1");
    if (read.status !== "ok") throw new Error("fila devia existir");
    expect(read.queue.ops.some((op) => op.opId === "op-add-1")).toBe(false);
    expect(read.queue.appliedSetKeys).toContain("add:ex-1:1");
  });

  it("delta5 r2 (contention): duas instâncias do módulo com Web Lock compartilhado preservam opA e opB", async () => {
    const store = memoryStore();
    await writeStoredQueue(store, queue("sess-1"));
    const baseRead = await readStoredQueue(store, "aluno-1", "sess-1");
    if (baseRead.status !== "ok") throw new Error("Q0 devia estar gravada");
    const snapA = structuredClone(baseRead.queue);
    const snapB = structuredClone(baseRead.queue);
    const add = (q: typeof snapA, opId: string, setLogId: string, setNumber: number) =>
      enqueueAddSet(q, {
        opId,
        setLogId,
        setNumber,
        workoutTemplateVersionExerciseId: "ex-1",
        repsCompleted: 10,
        loadKg: 20,
        recordedAt: "2026-12-30T10:00:00.000Z",
      });
    const withA = add(snapA, "op-add-a", "set-a", 1);
    const withB = add(snapB, "op-add-b", "set-b", 2);
    let tail: Promise<unknown> = Promise.resolve();
    let lockCalls = 0;
    const locks = {
      request: vi.fn((_name: string, callback: () => Promise<unknown>) => {
        lockCalls += 1;
        const run = tail.then(callback, callback);
        tail = run.then(
          () => undefined,
          () => undefined,
        );
        return run;
      }),
    };
    vi.stubGlobal("navigator", { locks });
    vi.resetModules();
    const tabA = await import("./workout-session-storage");
    vi.resetModules();
    const tabB = await import("./workout-session-storage");
    let resultA: string;
    let resultB: string;
    try {
      [resultA, resultB] = await Promise.all([
        tabA.writeStoredQueue(store, withA),
        tabB.writeStoredQueue(store, withB),
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(resultA).toBe("saved");
    expect(resultB).toBe("saved");
    expect(lockCalls).toBeGreaterThanOrEqual(2);
    const both = await readStoredQueue(store, "aluno-1", "sess-1");
    if (both.status !== "ok") throw new Error("fila final devia existir");
    expect(both.queue.ops.map((op) => op.opId)).toEqual(
      expect.arrayContaining(["op-add-a", "op-add-b"]),
    );
  });

  it("delta5 r3 (1): snapshot vazio/aberto não apaga op pendente de outra aba sem appliedSetKeys", async () => {
    const store = memoryStore();
    const base = enqueueAddSet(queue("sess-1"), {
      opId: "op-add-a",
      setLogId: "set-a",
      setNumber: 1,
      workoutTemplateVersionExerciseId: "ex-1",
      repsCompleted: 10,
      loadKg: 20,
      recordedAt: "2026-12-30T10:00:00.000Z",
    });
    await writeStoredQueue(store, base);
    // snapshot vazio/aberto de B, sem prova em appliedSetKeys
    await writeStoredQueue(store, { ...base, ops: [] });
    const read = await readStoredQueue(store, "aluno-1", "sess-1");
    expect(read.status).toBe("ok");
    if (read.status === "ok") {
      expect(read.queue.ops.map((op) => op.opId)).toContain("op-add-a");
      expect(read.queue.closing).toBe(false);
    }
  });

  it("delta5 r3 (2): recusa stale epoch0 depois de retry epoch1 não reativa sendBlocked; recusa da época atual vale", async () => {
    const store = memoryStore();
    const base = enqueueAddSet(queue("sess-1"), {
      opId: "op-add-1",
      setLogId: "set-1",
      setNumber: 1,
      workoutTemplateVersionExerciseId: "ex-1",
      repsCompleted: 10,
      loadKg: 20,
      recordedAt: "2026-12-30T10:00:00.000Z",
    });
    await writeStoredQueue(store, base);
    const refused0 = {
      ...structuredClone(base),
      ops: base.ops.map((op) =>
        op.kind === "ADD_SET" ? { ...op, state: "stuck" as const, code: "E_TESTE" } : op,
      ),
      sendBlocked: "refused" as const,
    };
    await writeStoredQueue(store, refused0);
    const beforeRetry = await readStoredQueue(store, "aluno-1", "sess-1");
    if (beforeRetry.status !== "ok") throw new Error("fila devia existir");
    const retried = retryStuck(beforeRetry.queue); // epoch 1
    await writeStoredQueue(store, retried);
    // recusa stale pré-retry (epoch 0) chega atrasada: não reativa bloqueio
    await writeStoredQueue(store, structuredClone(refused0));
    let read = await readStoredQueue(store, "aluno-1", "sess-1");
    if (read.status !== "ok") throw new Error("fila devia existir após stale");
    expect(read.queue.sendBlocked).toBeNull();
    expect(read.queue.ops.find((op) => op.opId === "op-add-1")).toMatchObject({
      state: "pending",
      code: null,
    });
    // recusa nova da época atual (epoch 1) continua valendo
    const newRefusal = {
      ...structuredClone(retried),
      ops: retried.ops.map((op) =>
        op.kind === "ADD_SET" ? { ...op, state: "stuck" as const, code: "E_NOVO" } : op,
      ),
      sendBlocked: "refused" as const,
    };
    await writeStoredQueue(store, newRefusal);
    read = await readStoredQueue(store, "aluno-1", "sess-1");
    if (read.status !== "ok") throw new Error("fila devia existir após nova recusa");
    expect(read.queue.sendBlocked).toBe("refused");
    expect(read.queue.ops.find((op) => op.opId === "op-add-1")).toMatchObject({
      state: "stuck",
      code: "E_NOVO",
    });
  });

  it("delta5 r4 (1): retry em aba com snapshot stale (epoch colidido) libera stuck e sendBlocked; snapshot antigo sem toque não libera", async () => {
    const store = memoryStore();
    const base = enqueueAddSet(queue("sess-1"), {
      opId: "op-add-1",
      setLogId: "set-1",
      setNumber: 1,
      workoutTemplateVersionExerciseId: "ex-1",
      repsCompleted: 10,
      loadKg: 20,
      recordedAt: "2026-12-30T10:00:00.000Z",
    });
    await writeStoredQueue(store, base);
    const refused0 = {
      ...structuredClone(base),
      ops: base.ops.map((op) =>
        op.kind === "ADD_SET" ? { ...op, state: "stuck" as const, code: "E_TESTE" } : op,
      ),
      sendBlocked: "refused" as const,
    };
    await writeStoredQueue(store, refused0);
    const beforeRetry = await readStoredQueue(store, "aluno-1", "sess-1");
    if (beforeRetry.status !== "ok") throw new Error("fila devia existir");
    // aba A: retry epoch1 e depois nova recusa do servidor (op stuck/retriedEpoch1)
    const retried1 = retryStuck(beforeRetry.queue);
    await writeStoredQueue(store, retried1);
    const refusal1 = {
      ...structuredClone(retried1),
      ops: retried1.ops.map((op) =>
        op.kind === "ADD_SET" ? { ...op, state: "stuck" as const, code: "E_NOVO" } : op,
      ),
      sendBlocked: "refused" as const,
    };
    await writeStoredQueue(store, refusal1);
    // snapshot antigo (epoch0) sem toque chega: não libera nem apaga a recusa nova
    await writeStoredQueue(store, structuredClone(refused0));
    let read = await readStoredQueue(store, "aluno-1", "sess-1");
    if (read.status !== "ok") throw new Error("fila devia existir após stale");
    expect(read.queue.sendBlocked).toBe("refused");
    expect(read.queue.ops.find((op) => op.opId === "op-add-1")).toMatchObject({
      state: "stuck",
      code: "E_NOVO",
    });
    // aba B (snapshot stale epoch0) toca retry de verdade: epoch local colide (1), mas
    // a intenção única deve liberar stuck→pending e limpar sendBlocked
    const retryFromStale = retryStuck(structuredClone(refused0));
    await writeStoredQueue(store, retryFromStale);
    read = await readStoredQueue(store, "aluno-1", "sess-1");
    if (read.status !== "ok") throw new Error("fila devia existir após retry stale");
    expect(read.queue.sendBlocked).toBeNull();
    expect(read.queue.ops.find((op) => op.opId === "op-add-1")).toMatchObject({
      state: "pending",
      code: null,
    });
  });

  it("delta5 r5 (1): recusa stale com epoch igual e token não descendente não reativa sendBlocked; recusa vigente bloqueia", async () => {
    const store = memoryStore();
    const base = enqueueAddSet(queue("sess-1"), {
      opId: "op-add-1",
      setLogId: "set-1",
      setNumber: 1,
      workoutTemplateVersionExerciseId: "ex-1",
      repsCompleted: 10,
      loadKg: 20,
      recordedAt: "2026-12-30T10:00:00.000Z",
    });
    await writeStoredQueue(store, base);
    const refused0 = {
      ...structuredClone(base),
      ops: base.ops.map((op) =>
        op.kind === "ADD_SET" ? { ...op, state: "stuck" as const, code: "E_0" } : op,
      ),
      sendBlocked: "refused" as const,
    };
    await writeStoredQueue(store, refused0);
    const beforeA = await readStoredQueue(store, "aluno-1", "sess-1");
    if (beforeA.status !== "ok") throw new Error("fila devia existir");
    // retry de A (token T1, epoch1) e recusa nova de A (epoch1, tokens {T1})
    const retryA = retryStuck(beforeA.queue);
    await writeStoredQueue(store, retryA);
    const refusalA = {
      ...structuredClone(retryA),
      ops: retryA.ops.map((op) =>
        op.kind === "ADD_SET" ? { ...op, state: "stuck" as const, code: "E_A" } : op,
      ),
      sendBlocked: "refused" as const,
    };
    await writeStoredQueue(store, refusalA);
    // retry de B partindo de snapshot antigo epoch0 (token T2, epoch local colide em 1)
    const retryB = retryStuck(structuredClone(refused0));
    await writeStoredQueue(store, retryB);
    let read = await readStoredQueue(store, "aluno-1", "sess-1");
    if (read.status !== "ok") throw new Error("fila devia existir após retry B");
    expect(read.queue.sendBlocked).toBeNull();
    expect(read.queue.ops.find((op) => op.opId === "op-add-1")?.state).toBe("pending");

    // recusa stale de A (epoch1, tokens {T1} não é descendente de {T1,T2}) chega atrasada
    await writeStoredQueue(store, structuredClone(refusalA));
    read = await readStoredQueue(store, "aluno-1", "sess-1");
    if (read.status !== "ok") throw new Error("fila devia existir após stale A");
    expect(read.queue.sendBlocked).toBeNull();
    expect(read.queue.ops.find((op) => op.opId === "op-add-1")).toMatchObject({
      state: "pending",
      code: null,
    });

    // recusa nova da época/token vigente (descendente da fila atual) continua bloqueando
    const currentRefusal = {
      ...structuredClone(read.queue),
      ops: read.queue.ops.map((op) =>
        op.kind === "ADD_SET" ? { ...op, state: "stuck" as const, code: "E_B" } : op,
      ),
      sendBlocked: "refused" as const,
    };
    await writeStoredQueue(store, currentRefusal);
    read = await readStoredQueue(store, "aluno-1", "sess-1");
    if (read.status !== "ok") throw new Error("fila devia existir após recusa vigente");
    expect(read.queue.sendBlocked).toBe("refused");
    expect(read.queue.ops.find((op) => op.opId === "op-add-1")).toMatchObject({
      state: "stuck",
      code: "E_B",
    });
  });

  it("pós-Luna2 (GitHub 4): adoção com lista ilegível não apaga a chave antiga (as duas ficam)", async () => {
    const store = memoryStore();
    await writeStoredQueue(store, queue("sess-local"));
    store.data.set(studentSessionsKey("aluno-1"), "{lista quebrada");
    const result = await writeStoredQueue(store, queue("sess-aberta"), "sess-local");
    expect(result).toBe("savedListUnreadable");
    expect(store.data.get(studentSessionsKey("aluno-1"))).toBe("{lista quebrada");
    expect((await readStoredQueue(store, "aluno-1", "sess-aberta")).status).toBe("ok");
    expect((await readStoredQueue(store, "aluno-1", "sess-local")).status).toBe("ok");
  });

  it("3: lista ilegível não é sobrescrita: grava a fila, não toca na lista e devolve false", async () => {
    const store = memoryStore();
    await writeStoredQueue(store, queue("sess-1"));
    store.data.set(studentSessionsKey("aluno-1"), "{lista-quebrada");
    const saved = await writeStoredQueue(store, queue("sess-2"));
    expect(saved).toBe("savedListUnreadable");
    expect(store.data.get(studentSessionsKey("aluno-1"))).toBe("{lista-quebrada");
    expect(store.data.has(queueStorageKey("aluno-1", "sess-2"))).toBe(true);
  });

  it("4: interromper depois de cada gravação não perde série nem deixa invalid", async () => {
    const base = memoryStore();
    for (let crashAfter = 1; crashAfter <= 4; crashAfter += 1) {
      base.data.clear();
      base.log.length = 0;
      let writes = 0;
      const store: KeyValueStore = {
        getItem: (key) => base.getItem(key),
        setItem: (key, value) => {
          writes += 1;
          if (writes > crashAfter) throw new Error("caiu");
          return base.setItem(key, value);
        },
        removeItem: (key) => base.removeItem?.(key),
      };
      const q = queue("sess-1");
      await writeStoredQueue(store, q).catch(() => false);
      const read = await readStoredQueue(base, "aluno-1", "sess-1");
      expect(read.status).toBe("ok");
      if (read.status === "ok") expect(read.queue.ops).toHaveLength(q.ops.length);
    }
  });

  it("5: listStoredQueues não esconde problema (fila invalid vira problems; lista invalid vira listStatus)", async () => {
    const store = memoryStore();
    await writeStoredQueue(store, queue("sess-1"));
    store.data.set(queueStorageKey("aluno-1", "sess-1"), "{quebrado");
    const listing = await listStoredQueues(store, "aluno-1");
    expect(listing.queues).toEqual([]);
    expect(listing.problems).toEqual([{ sessionId: "sess-1", status: "invalid" }]);
    store.data.set(studentSessionsKey("aluno-1"), "não é json");
    expect((await listStoredQueues(store, "aluno-1")).listStatus).toBe("invalid");
  });

  it("6: fila guardada inválida não é sobrescrita pelo armazenamento", async () => {
    const store = memoryStore();
    const key = queueStorageKey("aluno-1", "sess-1");
    store.data.set(key, "{quebrado");
    const saved = await writeStoredQueue(store, queue("sess-1"));
    expect(saved).toBe("notSaved");
    expect(store.data.get(key)).toBe("{quebrado");
  });
});

describe("Adendo 7 (B1.0) — Web", () => {
  it("2: gravação que lança erro vira notSaved, sem exceção solta e sem travar as seguintes", async () => {
    const base = memoryStore();
    let failNext = true;
    const store: KeyValueStore = {
      getItem: (key) => base.getItem(key),
      setItem: (key, value) => {
        if (failNext) {
          failNext = false;
          throw new Error("aparelho cheio");
        }
        return base.setItem(key, value);
      },
      removeItem: (key) => base.removeItem?.(key),
    };
    const first = await writeStoredQueue(store, queue("sess-1"));
    expect(first).toBe("notSaved");
    expect(base.data.has(queueStorageKey("aluno-1", "sess-1"))).toBe(false);
    // a gravação seguinte não fica travada
    const second = await writeStoredQueue(store, queue("sess-1"));
    expect(second).toBe("saved");
    expect((await readStoredQueue(base, "aluno-1", "sess-1")).status).toBe("ok");
  });

  it("3: forgetClosedSession decide dentro da sequência (série gravada no meio não é apagada)", async () => {
    const base = memoryStore();
    const closed = { ...queue("sess-1"), ops: [] };
    await writeStoredQueue(base, closed);
    let releaseSet!: () => void;
    const store: KeyValueStore = {
      getItem: (key) => base.getItem(key),
      setItem: async (key, value) => {
        if (key === queueStorageKey("aluno-1", "sess-1")) {
          await new Promise<void>((resolve) => {
            releaseSet = resolve;
          });
        }
        return base.setItem(key, value);
      },
      removeItem: (key) => base.removeItem?.(key),
    };
    // gravação com série em curso...
    const writing = writeStoredQueue(store, queue("sess-1"));
    // ...e, enquanto ela espera, o servidor confirma que a sessão fechou
    const forgetting = forgetClosedSession(base, "aluno-1", "sess-1", { status: "none" });
    for (let i = 0; i < 20 && !releaseSet; i += 1) await Promise.resolve();
    releaseSet();
    await writing;
    const result = await forgetting;
    expect(result).toBe("notSaved");
    const read = await readStoredQueue(base, "aluno-1", "sess-1");
    expect(read.status).toBe("ok");
    if (read.status === "ok") {
      expect(read.queue.ops).toHaveLength(queue("sess-1").ops.length);
    }
  });

  it("5: parseStoredQueue com opId repetido — idêntico fica um; diferente vira inválida", async () => {
    const { parseStoredQueue, serializeQueue } = await import("./workout-session-queue");
    const q = queue("sess-1");
    const duplicated = { ...q, ops: [...q.ops, structuredClone(q.ops[0])] };
    const parsed = parseStoredQueue(serializeQueue(duplicated));
    expect(parsed.status).toBe("ok");
    if (parsed.status === "ok") expect(parsed.queue.ops).toHaveLength(q.ops.length);
    const conflicting = {
      ...q,
      ops: [...q.ops, { ...structuredClone(q.ops[0]), resourceId: "outro-id" }],
    };
    expect(parseStoredQueue(serializeQueue(conflicting))).toEqual({ status: "invalid" });
  });
});

function planExercise() {
  return {
    templateExerciseId: "ex-1",
    sourceExerciseId: "src-1",
    name: "Supino reto",
    sets: 2,
    repsMin: 10,
    repsMax: 10,
    loadKg: 80,
    loadUnit: "KG" as const,
    restSeconds: 90,
    lastTime: null,
  };
}

describe("Adendo 8 (B1.c) — Web", () => {
  it("notSaved só repete a MESMA fila (mesmo opId e SetLogId), nunca cria outra série", async () => {
    const base = memoryStore();
    let count = 0;
    const state = completeCurrentSet(
      newSessionState({
        studentId: "aluno-1",
        sessionId: "sess-1",
        opId: "op-create",
        assignmentId: "assign-1",
        planItemId: "item-1",
        scheduledDate: "2026-12-30",
        plan: { name: "Peito", exercises: [planExercise()] },
        now: 1000,
      }),
      {
        now: 2000,
        newId: () => {
          count += 1;
          return `id-${count}`;
        },
      },
    );
    const add = state.queue.ops.find((op) => op.kind === "ADD_SET");
    expect(add).toBeDefined();
    let failNext = true;
    const failing: KeyValueStore = {
      getItem: (key) => base.getItem(key),
      setItem: async (key, value) => {
        if (failNext) {
          failNext = false;
          throw new Error("cheio");
        }
        return base.setItem(key, value);
      },
      removeItem: (key) => base.removeItem?.(key),
    };
    expect(await writeStoredQueue(failing, state.queue)).toBe("notSaved");
    expect(completeCurrentSet(state, { now: 2100, newId: () => "outro" })).toBe(state);
    expect(await writeStoredQueue(base, state.queue)).toBe("saved");
    const read = await readStoredQueue(base, "aluno-1", "sess-1");
    expect(read.status).toBe("ok");
    if (read.status === "ok") {
      const stored = read.queue.ops.filter((op) => op.kind === "ADD_SET");
      expect(stored).toHaveLength(1);
      expect(stored[0].opId).toBe(add?.opId);
      expect(stored[0].resourceId).toBe(add?.resourceId);
    }
  });

  it("listStoredQueues: sessão na lista que volta vazia entra em problems (não some em silêncio)", async () => {
    const store = memoryStore();
    await writeStoredQueue(store, queue("sess-1"));
    store.data.set(
      studentSessionsKey("aluno-1"),
      JSON.stringify(["sess-1", "sess-vazia"]),
    );
    const listing = await listStoredQueues(store, "aluno-1");
    expect(listing.queues.map((item) => item.sessionId)).toEqual(["sess-1"]);
    expect(listing.problems).toEqual([{ sessionId: "sess-vazia", status: "empty" }]);
  });
});
