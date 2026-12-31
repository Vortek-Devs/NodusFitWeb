import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchActiveSession,
  sendSyncBatch,
  toWireOperation,
} from "./workout-session-api";
import {
  createSessionQueue,
  enqueueAddSet,
  type SessionQueueOp,
} from "./workout-session-queue";

function sampleOp(): SessionQueueOp {
  let queue = createSessionQueue({
    studentId: "aluno-1",
    sessionId: "sess-1",
    opId: "op-create",
    assignmentId: "as-1",
    planItemId: "pi-1",
    scheduledDate: "2026-12-30",
  });
  queue = enqueueAddSet(queue, {
    opId: "op-add-1",
    setLogId: "set-1",
    setNumber: 1,
    workoutTemplateVersionExerciseId: "ex-1",
    repsCompleted: 10,
    loadKg: 80,
    recordedAt: "2026-12-30T09:00:00.000Z",
  });
  return {
    ...queue.ops[1],
    state: "stuck",
    code: "PAYLOAD_INVALID",
    sent: true,
    answered: true,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("rede do treino em andamento (Web)", () => {
  it("envelope leva só os campos do contrato (sem state, code, dedupeKey, sent, answered, closeConfirmed)", () => {
    const wire = toWireOperation(sampleOp());
    expect(Object.keys(wire).sort()).toEqual([
      "dependsOnOperationId",
      "expectedVersion",
      "operationId",
      "operationKind",
      "payload",
      "resourceId",
    ]);
    expect(JSON.stringify(wire)).not.toContain("dedupeKey");
  });

  it("sendSyncBatch manda o lote por v1/sync/operations e devolve os resultados", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        results: [
          { operationId: "op-create", status: "applied", canonicalVersion: 1 },
          { operationId: "op-add-1", status: "conflict", code: "VERSION_CONFLICT" },
          { operationId: "outro", status: "status-desconhecido" },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const ops = [sampleOp()];
    const outcome = await sendSyncBatch("batch-1", ops);
    expect(outcome.status).toBe("ok");
    const result = outcome.status === "ok" ? outcome.results : [];
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/backend/v1/sync/operations");
    expect(init.method).toBe("POST");
    const body = JSON.parse(String(init.body));
    expect(body.batchId).toBe("batch-1");
    expect(body.operations[0]).toEqual(toWireOperation(ops[0]));
    expect(result).toEqual([
      {
        operationId: "op-create",
        operationKind: undefined,
        status: "applied",
        code: null,
        message: null,
        canonicalVersion: 1,
        canonicalState: null,
      },
      {
        operationId: "op-add-1",
        operationKind: undefined,
        status: "conflict",
        code: "VERSION_CONFLICT",
        message: null,
        canonicalVersion: null,
        canonicalState: null,
      },
    ]);
  });

  it("sendSyncBatch nunca lança: erro de rede, 5xx, 429 ou corpo inválido → retry", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("x", { status: 503 })),
    );
    expect(await sendSyncBatch("b", [sampleOp()])).toEqual({ status: "retry" });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    expect(await sendSyncBatch("b", [sampleOp()])).toEqual({ status: "retry" });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ nada: true })),
    );
    expect(await sendSyncBatch("b", [sampleOp()])).toEqual({ status: "retry" });
  });

  it("fetchActiveSession: found, none e failed (nunca lança)", async () => {
    const session = {
      sessionId: "sess-1",
      status: "IN_PROGRESS",
      version: 3,
      workoutAssignmentId: "as-1",
      trainingPlanVersionItemId: "pi-1",
      exercises: [
        {
          sessionExerciseId: "se-1",
          workoutTemplateVersionExerciseId: "ex-1",
          sourceExerciseId: "src-1",
          sets: [
            {
              setLogId: "set-1",
              setNumber: 1,
              isCompleted: true,
              repsCompleted: 10,
              loadKg: 80,
              loadUnit: "KG",
            },
          ],
        },
      ],
    };
    const fetchMock = vi.fn(async () =>
      Response.json({ hasActiveSession: true, session }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const found = await fetchActiveSession();
    expect(found.status).toBe("found");
    if (found.status === "found") {
      expect(found.session.version).toBe(3);
      expect(found.session.exercises[0].sets[0].setLogId).toBe("set-1");
    }
    expect(String((fetchMock.mock.calls[0] as unknown as [string])[0])).toBe(
      "/api/backend/v1/app/sessions/active",
    );

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ hasActiveSession: false, session: null })),
    );
    expect(await fetchActiveSession()).toEqual({ status: "none" });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("x", { status: 500 })),
    );
    expect(await fetchActiveSession()).toEqual({ status: "failed" });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    expect(await fetchActiveSession()).toEqual({ status: "failed" });
  });
});

describe("Adendo 5, pontos 7 e 8 — limite de tempo e erro que não é falta de internet", () => {
  it("429 e 5xx = retry; 401/403 = relogin; outros 4xx = refused", async () => {
    const cases: Array<[number, string]> = [
      [429, "retry"],
      [500, "retry"],
      [503, "retry"],
      [401, "relogin"],
      [403, "relogin"],
      [400, "refused"],
      [422, "refused"],
    ];
    for (const [status, expected] of cases) {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response("x", { status })),
      );
      expect(await sendSyncBatch("b", [sampleOp()])).toEqual({ status: expected });
    }
  });

  it("limite de tempo: fetch que nunca responde vira retry em 10 s (não fica pendurado)", async () => {
    vi.useFakeTimers();
    try {
      let aborted = false;
      vi.stubGlobal(
        "fetch",
        vi.fn((_url: string, init?: RequestInit) => {
          return new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              aborted = true;
              reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
            });
          });
        }),
      );
      const promise = sendSyncBatch("b", [sampleOp()]);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await promise).toEqual({ status: "retry" });
      expect(aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("fetchActiveSession também tem limite de tempo e vira failed", async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal(
        "fetch",
        vi.fn((_url: string, init?: RequestInit) => {
          return new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
            });
          });
        }),
      );
      const promise = fetchActiveSession();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await promise).toEqual({ status: "failed" });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Adendo 6, ponto 8 — Web: o limite de 10 s cobre também a leitura do corpo", () => {
  it("resposta com cabeçalho ok mas corpo que nunca chega vira retry em 10 s", async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal(
        "fetch",
        vi.fn((_url: string, init?: RequestInit) => {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              new Promise((_resolve, reject) => {
                init?.signal?.addEventListener("abort", () => {
                  reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
                });
              }),
          } as unknown as Response);
        }),
      );
      const promise = sendSyncBatch("b", [sampleOp()]);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await promise).toEqual({ status: "retry" });
    } finally {
      vi.useRealTimers();
    }
  });
});
