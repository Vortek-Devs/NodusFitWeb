import { describe, expect, it } from "vitest";
import { formatKg, prescriptionText } from "./workout-session-logic";
import {
  clampLoad,
  clampReps,
  initialSetValues,
  LOAD_STEP_KG,
  MAX_LOAD_KG,
  MAX_REPS,
  MIN_LOAD_KG,
  MIN_REPS,
  REP_STEP,
  stepLoadValue,
  stepRepsValue,
} from "./workout-session-set-values";

describe("Adendo 9 — valor inicial da série (CARGA e REPETIÇÕES)", () => {
  it("valor único: repetições e carga vêm da prescrição", () => {
    expect(
      initialSetValues({ repsMin: 10, repsMax: 10, loadKg: 80, lastPerform: null }),
    ).toEqual({ loadKg: 80, reps: 10 });
    // só um dos lados preenchido conta como valor único
    expect(initialSetValues({ repsMin: 12, repsMax: 0, loadKg: 30 })).toEqual({
      loadKg: 30,
      reps: 12,
    });
    expect(initialSetValues({ repsMin: 0, repsMax: 12, loadKg: 30 })).toEqual({
      loadKg: 30,
      reps: 12,
    });
  });

  it("faixa sem Última vez: repetições ficam no mínimo da faixa", () => {
    expect(initialSetValues({ repsMin: 8, repsMax: 12, loadKg: 20 })).toEqual({
      loadKg: 20,
      reps: 8,
    });
    expect(
      initialSetValues({ repsMin: 8, repsMax: 12, loadKg: 20, lastPerform: null }),
    ).toEqual({ loadKg: 20, reps: 8 });
  });

  it("faixa com Última vez dentro da faixa: usa a Última vez nas repetições e na carga", () => {
    expect(
      initialSetValues({
        repsMin: 8,
        repsMax: 12,
        loadKg: 20,
        lastPerform: { reps: 11, loadKg: 22.5 },
      }),
    ).toEqual({ loadKg: 20, reps: 11 });
    // sem carga sugerida, a carga vem da Última vez
    expect(
      initialSetValues({
        repsMin: 8,
        repsMax: 12,
        loadKg: null,
        lastPerform: { reps: 10, loadKg: 22.5 },
      }),
    ).toEqual({ loadKg: 22.5, reps: 10 });
  });

  it("Última vez fora da faixa: repetições não usam a Última vez (vão ao mínimo)", () => {
    expect(
      initialSetValues({
        repsMin: 8,
        repsMax: 12,
        loadKg: 20,
        lastPerform: { reps: 15, loadKg: 30 },
      }),
    ).toEqual({ loadKg: 20, reps: 8 });
    expect(
      initialSetValues({
        repsMin: 8,
        repsMax: 12,
        loadKg: 20,
        lastPerform: { reps: 6, loadKg: 30 },
      }),
    ).toEqual({ loadKg: 20, reps: 8 });
    // carga fora da faixa de repetições ainda vem da Última vez quando não há sugerida
    expect(
      initialSetValues({
        repsMin: 8,
        repsMax: 12,
        loadKg: null,
        lastPerform: { reps: 15, loadKg: 30 },
      }),
    ).toEqual({ loadKg: 30, reps: 8 });
  });

  it("série seguinte do mesmo exercício repete a anterior (repetições e carga registradas)", () => {
    const values = initialSetValues({
      repsMin: 8,
      repsMax: 12,
      loadKg: 20,
      lastPerform: { reps: 11, loadKg: 22.5 },
      previousSet: { repsCompleted: 9, loadKg: 25 },
    });
    expect(values).toEqual({ loadKg: 25, reps: 9 });
    // se a anterior foi registrada sem repetições (dado sem valor), cai para a regra seguinte
    const noReps = initialSetValues({
      repsMin: 10,
      repsMax: 10,
      loadKg: 80,
      previousSet: { repsCompleted: null, loadKg: 75 },
    });
    expect(noReps).toEqual({ loadKg: 75, reps: 10 });
  });

  it("sem carga conhecida: null (a tela mostra '–' e não grava 0)", () => {
    expect(initialSetValues({ repsMin: 10, repsMax: 10, loadKg: null })).toEqual({
      loadKg: null,
      reps: 10,
    });
    expect(
      initialSetValues({
        repsMin: 10,
        repsMax: 10,
        loadKg: null,
        lastPerform: { reps: 10, loadKg: null },
      }),
    ).toEqual({ loadKg: null, reps: 10 });
    // sem repetições na prescrição e sem Última vez: null também
    expect(initialSetValues({ repsMin: 0, repsMax: 0, loadKg: null })).toEqual({
      loadKg: null,
      reps: null,
    });
    expect(initialSetValues({ repsMin: 0, repsMax: 0, loadKg: 40 })).toEqual({
      loadKg: 40,
      reps: null,
    });
  });
});

describe("Adendo 9 — passo e limites dos controles", () => {
  it("passos: carga de 2,5 em 2,5 kg; repetições de 1 em 1", () => {
    expect(LOAD_STEP_KG).toBe(2.5);
    expect(REP_STEP).toBe(1);
    expect(stepLoadValue(80, 1)).toBe(82.5);
    expect(stepLoadValue(80, -1)).toBe(77.5);
    expect(stepLoadValue(21.25, 1)).toBe(23.75);
    expect(stepRepsValue(10, 1)).toBe(11);
    expect(stepRepsValue(10, -1)).toBe(9);
  });

  it("sem carga conhecida: primeiro + começa do 0; − fica em null", () => {
    expect(stepLoadValue(null, 1)).toBe(2.5);
    expect(stepLoadValue(null, 2)).toBe(5);
    expect(stepLoadValue(null, -1)).toBeNull();
    expect(stepLoadValue(0, 1)).toBe(2.5);
    expect(stepRepsValue(null, 1)).toBe(1);
    expect(stepRepsValue(null, -1)).toBeNull();
    expect(stepRepsValue(1, -1)).toBe(1);
  });

  it("limites: carga de 0 a 1000 kg; repetições de 1 a 100", () => {
    expect(MIN_LOAD_KG).toBe(0);
    expect(MAX_LOAD_KG).toBe(1000);
    expect(MIN_REPS).toBe(1);
    expect(MAX_REPS).toBe(100);
    expect(stepLoadValue(999.5, 1)).toBe(1000);
    expect(stepLoadValue(1000, 1)).toBe(1000);
    expect(stepLoadValue(1, -1)).toBe(0);
    expect(stepLoadValue(0, -1)).toBe(0);
    expect(stepRepsValue(100, 1)).toBe(100);
    expect(stepRepsValue(99, 5)).toBe(100);
    expect(stepRepsValue(1, -5)).toBe(1);
    expect(clampLoad(-3)).toBe(0);
    expect(clampLoad(2500)).toBe(1000);
    expect(clampReps(0)).toBe(1);
    expect(clampReps(300)).toBe(100);
  });

  it("decimal com vírgula: 82,5", () => {
    expect(formatKg(82.5)).toBe("82,5");
    expect(formatKg(23.75)).toBe("23,75");
    expect(formatKg(80)).toBe("80");
    expect(prescriptionText({ sets: 3, repsMin: 8, repsMax: 12, loadKg: 22.5 })).toBe(
      "3 séries × 8–12 repetições · 22,5 kg",
    );
  });
});
