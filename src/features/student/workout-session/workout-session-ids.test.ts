import { afterEach, describe, expect, it, vi } from "vitest";
import { newUuidV4 } from "./workout-session-ids";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("12.5.2 — newUuidV4", () => {
  it("devolve UUID v4 válido com crypto.randomUUID disponível", () => {
    expect(newUuidV4()).toMatch(UUID_V4);
  });

  it("devolve UUID v4 válido SEM crypto nenhum (fallback Math.random)", () => {
    vi.stubGlobal("crypto", undefined);
    for (let index = 0; index < 20; index += 1) {
      expect(newUuidV4()).toMatch(UUID_V4);
    }
  });

  it("devolve UUID v4 válido sem randomUUID, usando getRandomValues", () => {
    vi.stubGlobal("crypto", {
      getRandomValues: (bytes: Uint8Array) => {
        for (let index = 0; index < bytes.length; index += 1)
          bytes[index] = index * 13 + 7;
        return bytes;
      },
    });
    expect(newUuidV4()).toMatch(UUID_V4);
  });

  it("não repete o mesmo id em sequência e nunca usa o formato antigo id-<tempo>", () => {
    vi.stubGlobal("crypto", undefined);
    const ids = new Set(Array.from({ length: 200 }, () => newUuidV4()));
    expect(ids.size).toBe(200);
    for (const id of ids) {
      expect(id.startsWith("id-")).toBe(false);
    }
  });

  it("randomUUID que lança cai na reserva v4", () => {
    vi.stubGlobal("crypto", {
      randomUUID: () => {
        throw new Error("indisponível");
      },
    });
    expect(newUuidV4()).toMatch(UUID_V4);
  });
});
