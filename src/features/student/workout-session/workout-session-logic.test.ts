import { describe, expect, it } from "vitest";

function restOf(progress: SessionProgress): RestState {
  if (!progress.rest) throw new Error("esperava um descanso ativo");
  return progress.rest;
}

import {
  adjustRest,
  allSetsDone,
  applyRestAction,
  completeSet,
  exerciseCounter,
  expireRest,
  finishRest,
  formatClock,
  formatKg,
  initialProgress,
  isRestPaused,
  type MainAction,
  mainAction,
  nextExerciseText,
  pauseRest,
  prescriptionText,
  type RestState,
  restActualSeconds,
  restNext,
  restProgressFraction,
  restRemainingMs,
  restRemainingSeconds,
  resumeRest,
  type SessionProgress,
  segmentGap,
  segmentHeight,
  segmentLayout,
  segmentStates,
  segmentWidth,
  setRowStates,
  showNextExerciseCard,
  skipRest,
  stepLoad,
  stepReps,
} from "./workout-session-logic";

describe("segmentos da barra", () => {
  it.each([
    [350, 4, 84.5, 4],
    [350, 5, 66.8, 4],
    [350, 8, 40.25, 4],
    [350, 12, 26.417, 3],
    [288, 8, 32.5, 4],
    [288, 12, 21.25, 3],
  ])("largura útil %i com %i exercícios → segmento %f (vão %i)", (width, count, expected, gap) => {
    expect(segmentGap(count)).toBe(gap);
    expect(segmentWidth(width, count)).toBeCloseTo(expected, 3);
  });

  it("vão 4 até 10 exercícios; 3 acima de 10", () => {
    expect(segmentGap(10)).toBe(4);
    expect(segmentGap(11)).toBe(3);
  });
});

describe("estado dos segmentos", () => {
  it("feito = cheio, atual = feitas ÷ total, futuro = vazio", () => {
    const progress = initialProgress([4, 4, 4, 4]);
    const afterTwo = completeSet(completeSet(progress, { restSeconds: 0, now: 0 }), {
      restSeconds: 0,
      now: 0,
    });
    expect(afterTwo.exercises[0].doneSets).toBe(2);
    expect(segmentStates(afterTwo)).toEqual([
      { kind: "current", fraction: 0.5 },
      { kind: "future" },
      { kind: "future" },
      { kind: "future" },
    ]);
  });

  it("último descanso do exercício: todas feitas e segmento cheio", () => {
    let p = initialProgress([4, 3]);
    for (let i = 0; i < 4; i += 1) {
      p = completeSet(p, { restSeconds: 30, now: 0 });
      if (i < 3) p = finishRest(p);
    }
    expect(p.exercises[0].doneSets).toBe(4);
    expect(p.rest).not.toBeNull();
    // ponto 17: no último descanso o segmento atual fica cheio E alto (10)
    expect(segmentStates(p)[0]).toEqual({ kind: "current", fraction: 1 });
    expect(segmentHeight(p, 0)).toBe(10);
    expect(segmentStates(p)[1]).toEqual({ kind: "future" });
    expect(segmentHeight(p, 1)).toBe(6);
    expect(showNextExerciseCard(p)).toBe(false);
    const next = restNext(restOf(p));
    expect(next).toEqual({ nextExerciseIndex: 1, nextSetNumber: 1, isTransition: true });
  });

  it("o exercício só avança quando o último descanso acaba ou é pulado", () => {
    let p = initialProgress([2, 2]);
    p = completeSet(p, { restSeconds: 30, now: 1_000 });
    p = finishRest(p);
    p = completeSet(p, { restSeconds: 30, now: 2_000 });
    expect(p.currentExerciseIndex).toBe(0);
    expect(p.rest?.nextExerciseIndex).toBe(1);
    // antes de acabar, continua no exercício 0
    expect(expireRest(p, 2_000 + 29_999).currentExerciseIndex).toBe(0);
    // acabou: avança para o exercício 1, série 1
    const done = expireRest(p, 2_000 + 30_000);
    expect(done.currentExerciseIndex).toBe(1);
    expect(done.rest).toBeNull();
  });

  it("pular o descanso avança igual", () => {
    let p = initialProgress([1, 1]);
    p = completeSet(p, { restSeconds: 30, now: 0 });
    const skipped = skipRest(p);
    expect(skipped.currentExerciseIndex).toBe(1);
    expect(skipped.rest).toBeNull();
  });
});

describe("descanso", () => {
  const rest = (overrides = {}) => {
    let p = initialProgress([3, 3]);
    p = completeSet(p, { restSeconds: 90, now: 5_000 });
    return { ...p, ...overrides };
  };

  it("conta por horário de término, não por contagem de segundos", () => {
    const p = rest();
    expect(restRemainingMs(restOf(p), 5_000)).toBe(90_000);
    expect(restRemainingMs(restOf(p), 35_000)).toBe(60_000);
    expect(restRemainingSeconds(restOf(p), 35_000)).toBe(60);
    expect(restRemainingSeconds(restOf(p), 94_500)).toBe(1);
    expect(restRemainingSeconds(restOf(p), 95_000)).toBe(0);
    expect(formatClock(restRemainingSeconds(restOf(p), 5_000))).toBe("01:30");
    expect(restProgressFraction(restOf(p), 35_000)).toBeCloseTo(2 / 3, 5);
  });

  it("pausar congela o restante e retomar recalcula o término", () => {
    let p = rest();
    p = pauseRest(p, 35_000);
    expect(isRestPaused(restOf(p))).toBe(true);
    expect(restRemainingMs(restOf(p), 200_000)).toBe(60_000);
    p = resumeRest(p, 200_000);
    expect(isRestPaused(restOf(p))).toBe(false);
    expect(restOf(p).endsAtMs).toBe(260_000);
    expect(restRemainingMs(restOf(p), 230_000)).toBe(30_000);
  });

  it("+15 s e −15 s por horário de término; −15 s não passa de zero", () => {
    let p = rest();
    p = adjustRest(p, 5_000, 15_000);
    expect(restRemainingMs(restOf(p), 5_000)).toBe(105_000);
    p = adjustRest(p, 5_000, -15_000);
    expect(restRemainingMs(restOf(p), 5_000)).toBe(90_000);
    p = pauseRest(p, 5_000);
    p = adjustRest(p, 5_000, -15_000);
    expect(restRemainingMs(restOf(p), 500_000)).toBe(75_000);
    p = adjustRest(p, 5_000, -999_000);
    expect(restRemainingMs(restOf(p), 500_000)).toBe(0);
  });

  it("último descanso do exercício aponta para a série 1 do exercício seguinte", () => {
    let p = initialProgress([1, 4]);
    p = completeSet(p, { restSeconds: 60, now: 0 });
    expect(restNext(restOf(p))).toEqual({
      nextExerciseIndex: 1,
      nextSetNumber: 1,
      isTransition: true,
    });
  });
});

describe("última série do último exercício e ação principal", () => {
  it("sem descanso; botão principal vira Encerrar treino", () => {
    let p = initialProgress([1, 1]);
    p = completeSet(p, { restSeconds: 30, now: 0 });
    p = finishRest(p);
    p = completeSet(p, { restSeconds: 30, now: 0 });
    expect(p.rest).toBeNull();
    expect(p.finished).toBe(true);
    expect(allSetsDone(p)).toBe(true);
    expect(mainAction(p)).toEqual<MainAction>({ kind: "finish-workout" });
    expect(showNextExerciseCard(p)).toBe(false);
  });

  it("botão principal durante a série atual e no descanso", () => {
    let p = initialProgress([4, 4, 4, 4]);
    expect(mainAction(p)).toEqual<MainAction>({ kind: "complete-set", setNumber: 1 });
    p = completeSet(p, { restSeconds: 60, now: 0 });
    expect(mainAction(p)).toBeNull();
    p = finishRest(p);
    expect(mainAction(p)).toEqual<MainAction>({ kind: "complete-set", setNumber: 2 });
  });

  it("não conclui série durante o descanso nem depois de encerrado", () => {
    let p = initialProgress([3, 3]);
    p = completeSet(p, { restSeconds: 60, now: 0 });
    const same = completeSet(p, { restSeconds: 60, now: 10 });
    expect(same).toBe(p);
  });

  it("A SEGUIR aparece fora do descanso de transição e some no último exercício", () => {
    let p = initialProgress([2, 2, 2]);
    expect(showNextExerciseCard(p)).toBe(true);
    p = completeSet(p, { restSeconds: 60, now: 0 });
    // descanso dentro do exercício: A SEGUIR continua
    expect(showNextExerciseCard(p)).toBe(true);
    p = finishRest(p);
    p = completeSet(p, { restSeconds: 60, now: 0 });
    // descanso que leva ao exercício seguinte: some
    expect(showNextExerciseCard(p)).toBe(false);
    p = finishRest(p);
    expect(p.currentExerciseIndex).toBe(1);
    expect(showNextExerciseCard(p)).toBe(true);
  });

  it("sem descanso prescrito, concluir já avança / encerra", () => {
    let p = initialProgress([2, 1]);
    p = completeSet(p, { restSeconds: 0, now: 0 });
    expect(p.rest).toBeNull();
    expect(mainAction(p)).toEqual<MainAction>({ kind: "complete-set", setNumber: 2 });
    p = completeSet(p, { restSeconds: null, now: 0 });
    expect(p.currentExerciseIndex).toBe(1);
    p = completeSet(p, { restSeconds: 0, now: 0 });
    expect(p.finished).toBe(true);
  });
});

describe("topo, séries e textos", () => {
  it("Exercício X de N", () => {
    expect(exerciseCounter(2, 8)).toBe("Exercício 3 de 8");
    expect(exerciseCounter(0, 1)).toBe("Exercício 1 de 1");
  });

  it("layout dos segmentos ocupa a largura útil inteira com vão fixo", () => {
    const states = segmentStates(initialProgress([4, 4, 4, 4]));
    const boxes = segmentLayout(350, states);
    expect(boxes.map((box) => box.left)).toEqual([0, 88.5, 177, 265.5]);
    expect(boxes.every((box) => Math.abs(box.width - 84.5) < 0.001)).toBe(true);
    const last = boxes[boxes.length - 1];
    expect(last.left + last.width).toBeCloseTo(350, 6);
  });

  it("linhas de série: feitas, atual e futuras", () => {
    let p = initialProgress([4, 3]);
    expect(setRowStates(p)).toEqual(["current", "future", "future", "future"]);
    p = completeSet(p, { restSeconds: 60, now: 0 });
    // durante o descanso a série 1 já aparece feita e a 2 ainda não é "Agora"
    expect(setRowStates(p)).toEqual(["done", "future", "future", "future"]);
    p = finishRest(p);
    expect(setRowStates(p)).toEqual(["done", "current", "future", "future"]);
  });

  it("passo de carga e de repetições", () => {
    expect(stepLoad(21.25, 1)).toBe(23.75);
    expect(stepLoad(80, 1)).toBe(82.5);
    expect(stepLoad(80, -1)).toBe(77.5);
    expect(stepLoad(0, -1)).toBe(0);
    expect(stepReps(10, 1)).toBe(11);
    expect(stepReps(10, -1)).toBe(9);
    expect(stepReps(0, -1)).toBe(0);
  });

  it("textos de prescrição e A SEGUIR (faixa, carga nula, singular)", () => {
    expect(prescriptionText({ sets: 4, repsMin: 10, repsMax: 10, loadKg: 80 })).toBe(
      "4 séries × 10 repetições · 80 kg",
    );
    expect(prescriptionText({ sets: 3, repsMin: 8, repsMax: 12, loadKg: 20 })).toBe(
      "3 séries × 8–12 repetições · 20 kg",
    );
    expect(prescriptionText({ sets: 1, repsMin: 1, repsMax: 1, loadKg: null })).toBe(
      "1 série × 1 repetição · carga livre",
    );
    expect(prescriptionText({ sets: 2, repsMin: 10, repsMax: 10, loadKg: null })).toBe(
      "2 séries × 10 repetições · carga livre",
    );
    expect(nextExerciseText("Crucifixo inclinado", 3, 12, 12, 20)).toBe(
      "Crucifixo inclinado · 3 × 12 · 20 kg",
    );
    expect(nextExerciseText("Crucifixo inclinado", 3, 8, 12, null)).toBe(
      "Crucifixo inclinado · 3 × 8–12 · carga livre",
    );
    expect(formatKg(80)).toBe("80");
    expect(formatKg(82.5)).toBe("82,5");
    expect(formatKg(80.25)).toBe("80,25");
  });
});

describe("pontos 15 e 16 do Adendo 3", () => {
  it("15: exercício com 0 séries é pulado e não ganha segmento", () => {
    let p = initialProgress([2, 0, 1]);
    expect(p.exercises).toEqual([
      { totalSets: 2, doneSets: 0 },
      { totalSets: 1, doneSets: 0 },
    ]);
    expect(segmentStates(p)).toHaveLength(2);
    p = completeSet(p, { restSeconds: 0, now: 0 });
    p = completeSet(p, { restSeconds: 0, now: 0 });
    expect(p.currentExerciseIndex).toBe(1);
    p = completeSet(p, { restSeconds: 0, now: 0 });
    expect(p.finished).toBe(true);
    expect(initialProgress([0, 0]).finished).toBe(true);
  });

  it("16: descanso guarda o início e o RestSecondsActual real não conta pausa", () => {
    let p = initialProgress([3, 3]);
    p = completeSet(p, { restSeconds: 90, now: 5_000 });
    const rest = restOf(p);
    expect(rest.startedAtMs).toBe(5_000);
    expect(restActualSeconds(rest, 35_000)).toBe(30);
    p = pauseRest(p, 35_000);
    // pausado: o tempo real não anda
    expect(restActualSeconds(restOf(p), 100_000)).toBe(30);
    p = resumeRest(p, 200_000);
    expect(restActualSeconds(restOf(p), 230_000)).toBe(60);
    p = adjustRest(p, 230_000, 15_000);
    expect(restActualSeconds(restOf(p), 245_000)).toBe(75);
  });
});

describe("B1.b — ações da barra de descanso (pranchas 02, 03 e 04)", () => {
  const twoExercises = () => initialProgress([2, 2]);

  it("pausar e retomar: o tempo restante para de correr e volta do mesmo ponto", () => {
    let progress = completeSet(twoExercises(), { restSeconds: 90, now: 0 });
    progress = applyRestAction(progress, "toggle-pause", 30_000);
    expect(isRestPaused(restOf(progress))).toBe(true);
    expect(restRemainingSeconds(restOf(progress), 999_000)).toBe(60);
    progress = applyRestAction(progress, "toggle-pause", 100_000);
    expect(isRestPaused(restOf(progress))).toBe(false);
    expect(restRemainingSeconds(restOf(progress), 100_000)).toBe(60);
    expect(restRemainingSeconds(restOf(progress), 160_000)).toBe(0);
    // pausado não expira nem com o relógio lá na frente
    const paused = applyRestAction(
      completeSet(twoExercises(), { restSeconds: 90, now: 0 }),
      "toggle-pause",
      10_000,
    );
    expect(applyRestAction(paused, "tick", 999_000).rest).not.toBeNull();
  });

  it("−15 s e +15 s mudam o término (clamp em 0) e funcionam pausado", () => {
    let progress = completeSet(twoExercises(), { restSeconds: 90, now: 0 });
    progress = applyRestAction(progress, "minus", 0);
    expect(restRemainingSeconds(restOf(progress), 0)).toBe(75);
    progress = applyRestAction(progress, "minus", 0);
    progress = applyRestAction(progress, "minus", 0);
    expect(restRemainingSeconds(restOf(progress), 0)).toBe(45);
    progress = applyRestAction(progress, "plus", 0);
    expect(restRemainingSeconds(restOf(progress), 0)).toBe(60);
    progress = applyRestAction(progress, "toggle-pause", 5000);
    progress = applyRestAction(progress, "minus", 20_000);
    expect(restRemainingSeconds(restOf(progress), 999_000)).toBe(40);
    progress = applyRestAction(progress, "plus", 20_000);
    expect(restRemainingSeconds(restOf(progress), 999_000)).toBe(55);
    // −15 s até passar do zero: fica em 0 e o relógio fecha
    const zero = applyRestAction(
      completeSet(twoExercises(), { restSeconds: 10, now: 0 }),
      "minus",
      0,
    );
    expect(restRemainingSeconds(restOf(zero), 0)).toBe(0);
    expect(applyRestAction(zero, "tick", 0).rest).toBeNull();
  });

  it("pular e o relógio levam à próxima série; volta do segundo plano fecha pelo horário", () => {
    const progress = completeSet(twoExercises(), { restSeconds: 90, now: 1000 });
    expect(restNext(restOf(progress))).toEqual({
      nextExerciseIndex: 0,
      nextSetNumber: 2,
      isTransition: false,
    });
    expect(applyRestAction(progress, "tick", 1000 + 89_000).rest).not.toBeNull();
    // app ficou em segundo plano e voltou depois do término
    const afterBackground = applyRestAction(progress, "tick", 1000 + 5 * 60_000);
    expect(afterBackground.rest).toBeNull();
    expect(afterBackground.currentExerciseIndex).toBe(0);
    expect(afterBackground.exercises[0].doneSets).toBe(1);
    const skipped = applyRestAction(progress, "skip", 2000);
    expect(skipped.rest).toBeNull();
    expect(skipped.exercises[0].doneSets).toBe(1);
    // sem descanso, ação não faz nada
    expect(applyRestAction(skipped, "minus", 2000)).toBe(skipped);
  });

  it("prancha 04: último descanso do exercício -> pula -> série 1 do próximo exercício", () => {
    let progress = completeSet(twoExercises(), { restSeconds: 90, now: 0 });
    progress = finishRest(progress);
    progress = completeSet(progress, { restSeconds: 90, now: 10_000 });
    const rest = restOf(progress);
    expect(rest.ownerExerciseIndex).toBe(0);
    expect(restNext(rest)).toEqual({
      nextExerciseIndex: 1,
      nextSetNumber: 1,
      isTransition: true,
    });
    expect(restProgressFraction(rest, 10_000)).toBe(1);
    // pausar não faz o exercício avançar; pular sim
    const paused = applyRestAction(progress, "toggle-pause", 15_000);
    expect(paused.currentExerciseIndex).toBe(0);
    const skipped = applyRestAction(paused, "skip", 15_000);
    expect(skipped.currentExerciseIndex).toBe(1);
    expect(skipped.rest).toBeNull();
    // o relógio avançando também leva ao exercício seguinte
    const expired = applyRestAction(progress, "tick", 10_000 + 90_000);
    expect(expired.currentExerciseIndex).toBe(1);
  });
});
