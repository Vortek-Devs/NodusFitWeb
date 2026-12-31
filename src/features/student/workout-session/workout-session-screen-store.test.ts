import { describe, expect, it } from "vitest";
import {
  readScreenText,
  removeScreenText,
  type TextStore,
  writeScreenText,
} from "./workout-session-screen-store";

function gatedStore() {
  const data = new Map<string, string>();
  let blockKey: string | null = null;
  let release: (() => void) | null = null;
  let hit: (() => void) | null = null;
  const store: TextStore = {
    get: async (key) => (data.has(key) ? (data.get(key) as string) : null),
    set: async (key, value) => {
      if (blockKey !== null && key === blockKey) {
        blockKey = null;
        hit?.();
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      data.set(key, value);
    },
    remove: async (key) => {
      data.delete(key);
    },
  };
  return {
    store,
    data,
    blockOn(key: string) {
      blockKey = key;
      return new Promise<void>((resolve) => {
        hit = resolve;
      });
    },
    release() {
      release?.();
    },
  };
}

describe("12.2.1 — writeScreenText: uma gravação por vez", () => {
  it("duas gravações simultâneas não misturam pedaços: vale a última chamada", async () => {
    const g = gatedStore();
    const textA = "A".repeat(2500); // 3 pedaços
    const textB = "B".repeat(1500); // 2 pedaços
    // a primeira gravação para no primeiro pedaço (g1.p0)
    const blocked = g.blockOn("nodusfit.treino.tela.v1.aluno-1.sess-1.g1.p0");
    const first = writeScreenText(g.store, "aluno-1", "sess-1", textA);
    await blocked;
    const second = writeScreenText(g.store, "aluno-1", "sess-1", textB);
    await Promise.resolve();
    g.release();
    expect(await first).toBe("saved");
    expect(await second).toBe("saved");
    const read = await readScreenText(g.store, "aluno-1", "sess-1");
    expect(read.status).toBe("ok");
    if (read.status === "ok") expect(read.text).toBe(textB);
  });

  it("removeScreenText entra na mesma fila: gravação enfileirada não ressuscita o texto", async () => {
    const g = gatedStore();
    const blocked = g.blockOn("nodusfit.treino.tela.v1.aluno-1.sess-1.g1.p0");
    const writing = writeScreenText(g.store, "aluno-1", "sess-1", "texto antigo");
    await blocked;
    const removing = removeScreenText(g.store, "aluno-1", "sess-1");
    await Promise.resolve();
    g.release();
    expect(await writing).toBe("saved");
    expect(await removing).toBe("saved");
    expect((await readScreenText(g.store, "aluno-1", "sess-1")).status).toBe("empty");
  });

  it("removeScreenText com meta inválida devolve notSaved (não finge limpeza completa)", async () => {
    const g = gatedStore();
    const metaKey = "nodusfit.treino.tela.v1.aluno-1.sess-1.meta";
    g.data.set(metaKey, "{meta quebrada");
    g.data.set("nodusfit.treino.tela.v1.aluno-1.sess-1.g1.p0", "sobra");
    expect(await removeScreenText(g.store, "aluno-1", "sess-1")).toBe("notSaved");
    expect(g.data.has(metaKey)).toBe(false);
  });
});
