// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, makeHomeResponse } from "@/test/student-fixtures";
import { WorkoutSessionClient } from "./workout-session-client";

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace, refresh: vi.fn() }),
}));

type SentOp = {
  operationId: string;
  operationKind: string;
  resourceId: string;
  expectedVersion: number | null;
  dependsOnOperationId: string | null;
  payload: Record<string, unknown>;
};

let syncBatches: SentOp[][] = [];
let refuseSync: (ops: SentOp[]) => boolean = () => false;

function applied(ops: SentOp[]) {
  let version = 1;
  return jsonResponse({
    results: ops.map((op) => {
      if (op.operationKind === "CREATE_SESSION") {
        return { operationId: op.operationId, status: "applied", canonicalVersion: 1 };
      }
      version += 1;
      return {
        operationId: op.operationId,
        status: "applied",
        canonicalVersion: version,
      };
    }),
  });
}

beforeEach(() => {
  window.localStorage.clear();
  syncBatches = [];
  refuseSync = () => false;
  replace.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("v1/sync/operations")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as { operations: SentOp[] };
        syncBatches.push(body.operations);
        if (refuseSync(body.operations)) {
          return jsonResponse({ code: "SYNC_RECUSADO" }, 400);
        }
        return applied(body.operations);
      }
      if (url.includes("v1/app/sessions/active")) {
        return jsonResponse({ hasActiveSession: false });
      }
      if (url.includes("v1/app/sessions/history")) {
        return jsonResponse({ items: [], total: 0 });
      }
      if (url.includes("v1/app/student/home")) {
        return jsonResponse(makeHomeResponse());
      }
      throw new Error(`URL inesperada: ${url}`);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function addSetOps(): SentOp[] {
  return syncBatches.flat().filter((op) => op.operationKind === "ADD_SET");
}

describe("tela do treino em andamento (Web, componente real) — ligações da 12.5.7/13.1.2", () => {
  it("toque duplo em Concluir série não cria duas séries; grava, envia uma vez e abre o descanso", async () => {
    render(<WorkoutSessionClient studentId="aluno-1" />);
    const button = await screen.findByRole("button", { name: /Concluir série 1/ });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByText("Feito")).toBeInTheDocument();
    expect(screen.getByText("01:00")).toBeInTheDocument();
    await waitFor(() => expect(addSetOps()).toHaveLength(1));
    expect(addSetOps()[0].payload).toMatchObject({
      setNumber: 1,
      repsCompleted: 10,
      loadKg: 80,
      measurementKind: "REPS_LOAD",
    });
    // nada de fila duplicada no aparelho
    const stored = Object.keys(window.localStorage).filter((key) =>
      key.includes("nodusfit.treino.fila.v1.aluno-1"),
    );
    const queueRaw = window.localStorage.getItem(
      stored.find((key) => !key.endsWith(".sessions")) ?? "",
    );
    expect(queueRaw).not.toBeNull();
    expect((JSON.parse(String(queueRaw)) as { ops: unknown[] }).ops).toHaveLength(0);
  });

  it("lote recusado (4xx) mostra o aviso, para de reenviar sozinho e Tentar de novo reenvia", async () => {
    refuseSync = (ops) => ops.some((op) => op.operationKind === "ADD_SET");
    render(<WorkoutSessionClient studentId="aluno-1" />);
    fireEvent.click(await screen.findByRole("button", { name: /Concluir série 1/ }));
    expect(
      await screen.findByText("As séries guardadas não foram aceitas pelo servidor."),
    ).toBeInTheDocument();
    const callsAfterRefusal = syncBatches.length;
    // não reenvia sozinho (nem com o relógio andando)
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(syncBatches.length).toBe(callsAfterRefusal);
    // "Tentar de novo" reenvia e a série é aceita
    refuseSync = () => false;
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Feito")).toBeInTheDocument();
    await waitFor(() => expect(syncBatches.length).toBeGreaterThan(callsAfterRefusal));
    await waitFor(() =>
      expect(
        screen.queryByText("As séries guardadas não foram aceitas pelo servidor."),
      ).toBeNull(),
    );
    expect(addSetOps()).toHaveLength(2);
    expect(addSetOps()[0].operationId).toBe(addSetOps()[1].operationId);
  });

  it("aparelho não grava: linha 'Não gravada' e aviso; Tentar de novo regrava a MESMA série", async () => {
    render(<WorkoutSessionClient studentId="aluno-1" />);
    const button = await screen.findByRole("button", { name: /Concluir série 1/ });
    const originalSetItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key.includes("nodusfit.treino.fila.v1.")) throw new Error("aparelho cheio");
      originalSetItem.call(this, key, value);
    });
    fireEvent.click(button);
    expect(await screen.findByText("Não gravada")).toBeInTheDocument();
    expect(screen.getByText("Não foi possível guardar no aparelho.")).toBeInTheDocument();
    expect(addSetOps()).toHaveLength(0);
    vi.restoreAllMocks();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Feito")).toBeInTheDocument();
    await waitFor(() => expect(addSetOps()).toHaveLength(1));
  });

  it("reabre no mesmo ponto: fila e texto da tela guardados voltam ao exercício e à série certos", async () => {
    const first = render(<WorkoutSessionClient studentId="aluno-1" />);
    fireEvent.click(await screen.findByRole("button", { name: /Concluir série 1/ }));
    expect(await screen.findByText("Feito")).toBeInTheDocument();
    await waitFor(() => expect(addSetOps()).toHaveLength(1));
    first.unmount();
    const batchesBefore = syncBatches.length;
    render(<WorkoutSessionClient studentId="aluno-1" />);
    // volta no descanso da série 1 (o horário de término continua): a série 2 é a próxima
    expect(await screen.findByText("DESCANSO")).toBeInTheDocument();
    expect(screen.getByText("SÉRIE 2")).toBeInTheDocument();
    expect(screen.getAllByText("Feito").length).toBeGreaterThan(0);
    // durante o descanso não há botão "Concluir série 2" (regra: mainAction devolve null); ao pular, a série 2 entra
    fireEvent.click(screen.getByRole("button", { name: "Pular" }));
    expect(await screen.findByRole("button", { name: /Concluir série 2/ })).toBeVisible();
    expect(screen.getAllByText("80 kg × 10").length).toBeGreaterThan(0);
    expect(syncBatches.length).toBe(batchesBefore);
  });

  it("pós-Luna2 (GitHub 5): desmontar a tela desliga o motor (cleanup chama setStudent vazio)", () => {
    const source = readFileSync(
      "src/app/(app)/student/workout/workout-session-client.tsx",
      "utf8",
    );
    expect(source).toContain('return () => engine.setStudent("");');
  });
});
