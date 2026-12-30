import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearServiceWorkerCaches } from "./student-navigation";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("saídas que limpam a página do treino guardada (Adendo 11.3.1)", () => {
  it("clearServiceWorkerCaches apaga só os caches desta tela (prefixo novo e antigo)", async () => {
    const deleted: string[] = [];
    vi.stubGlobal("caches", {
      keys: async () => [
        "nodusfit-treino-abc123-training",
        "nodusfit-treino-abc123-static",
        "nodusfit-offline-spike-velho",
        "unrelated-cache",
      ],
      delete: async (key: string) => {
        deleted.push(key);
        return true;
      },
    });
    await clearServiceWorkerCaches();
    expect(deleted).toEqual([
      "nodusfit-treino-abc123-training",
      "nodusfit-treino-abc123-static",
      "nodusfit-offline-spike-velho",
    ]);
  });

  it("falha na limpeza não lança (a saída continua)", async () => {
    vi.stubGlobal("caches", {
      keys: async () => {
        throw new Error("offline");
      },
      delete: async () => false,
    });
    await expect(clearServiceWorkerCaches()).resolves.toBeUndefined();
    vi.stubGlobal("caches", undefined);
    expect(clearServiceWorkerCaches()).toBeNull();
  });

  it.each([
    ["access-pwa-client.tsx", "src/components/auth/access-pwa-client.tsx"],
    ["personal-app-shell.tsx", "src/components/app/personal-app-shell.tsx"],
    ["menu do aluno (student-navigation)", "src/features/student/student-navigation.ts"],
    ["sessão expirada (student-ui)", "src/components/student/student-ui.tsx"],
  ])("a saída em %s usa clearServiceWorkerCaches", (_name, file) => {
    const source = readFileSync(file, "utf8");
    expect(source).toContain("clearServiceWorkerCaches");
  });
});
