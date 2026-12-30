import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createSessionQueue,
  enqueueAddSet,
  serializeQueue,
} from "./workout-session-queue";
import {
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
    const queueKeys = [...store.data.keys()].filter((key) => !key.endsWith(".sessions"));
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
    const queues = await listStoredQueues(store, "aluno-1");
    expect(queues).toHaveLength(1);
    expect(queues[0]).toEqual(q);
  });

  it("duas sessões pendentes do mesmo aluno aparecem as duas", async () => {
    const store = memoryStore();
    await writeStoredQueue(store, queue("sess-1"));
    await writeStoredQueue(store, queue("sess-2"));
    const queues = await listStoredQueues(store, "aluno-1");
    expect(queues.map((item) => item.sessionId).sort()).toEqual(["sess-1", "sess-2"]);
  });

  it("aluno B não vê a lista do aluno A", async () => {
    const store = memoryStore();
    await writeStoredQueue(store, queue("sess-1", "aluno-1"));
    expect((await listStoredSessions(store, "aluno-2")).status).toBe("empty");
    expect(await listStoredQueues(store, "aluno-2")).toEqual([]);
  });

  it("adoção tira a sessão antiga e põe a nova; fila esvaziada sai da lista", async () => {
    const store = memoryStore();
    await writeStoredQueue(store, queue("sess-local"));
    const adopted = queue("sess-aberta");
    await writeStoredQueue(store, adopted, "sess-local");
    const afterAdopt = await listStoredSessions(store, "aluno-1");
    expect(afterAdopt).toEqual({ status: "ok", sessionIds: ["sess-aberta"] });
    // fila esvaziada (sem encerramento) sai da lista
    await writeStoredQueue(store, { ...queue("sess-aberta"), ops: [] });
    expect(await listStoredSessions(store, "aluno-1")).toEqual({
      status: "ok",
      sessionIds: [],
    });
    expect(store.data.has(studentSessionsKey("aluno-1"))).toBe(true);
  });
});
