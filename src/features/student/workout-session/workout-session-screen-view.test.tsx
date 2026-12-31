// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  completeSet,
  finishRest,
  initialProgress,
  type SessionProgress,
} from "./workout-session-logic";
import {
  buildWorkoutScreenModel,
  type RecordedSet,
  type ScreenExercise,
} from "./workout-session-screen";
import { WorkoutScreenView } from "./workout-session-screen-view";

afterEach(cleanup);

const exercise = (overrides: Partial<ScreenExercise> = {}): ScreenExercise => ({
  name: "Supino reto",
  prescription: "4 séries × 10 repetições · 80 kg",
  lastTime: "Última vez: 80 kg × 10",
  sets: 4,
  repsMin: 10,
  repsMax: 10,
  loadKg: 80,
  loadUnit: "KG",
  ...overrides,
});

const eight: ScreenExercise[] = [
  exercise({ name: "Supino inclinado" }),
  exercise({ name: "Cross-over" }),
  exercise(),
  exercise({
    name: "Crucifixo inclinado",
    prescription: "3 séries × 12 repetições · 20 kg",
    sets: 3,
    repsMin: 12,
    repsMax: 12,
    loadKg: 20,
    lastTime: null,
  }),
  exercise({ name: "Tríceps corda", sets: 3 }),
  exercise({ name: "Tríceps testa", sets: 3 }),
  exercise({ name: "Mergulho", sets: 3 }),
  exercise({ name: "Prancha", sets: 3, loadKg: null, lastTime: null }),
];

const recorded: RecordedSet[] = [
  { setNumber: 1, repsCompleted: 10, loadKg: 75 },
  { setNumber: 2, repsCompleted: 10, loadKg: 80 },
];

function board01(): SessionProgress {
  const base = initialProgress(eight.map((item) => item.sets));
  return {
    currentExerciseIndex: 2,
    exercises: base.exercises.map((item, index) => ({
      ...item,
      doneSets: index < 2 ? item.totalSets : index === 2 ? 2 : 0,
    })),
    rest: null,
    finished: false,
  };
}

const model01 = () =>
  buildWorkoutScreenModel({
    workoutName: "Peito + Tríceps",
    exercises: eight,
    progress: board01(),
    elapsedSeconds: 12 * 60 + 48,
    contentWidth: 350,
    recorded,
  });

describe("tela do treino em andamento (Web) — prancha 01", () => {
  it("desenha cabeçalho, topo, segmentos, cartão, séries, A SEGUIR e botões", () => {
    render(<WorkoutScreenView model={model01()} />);
    expect(screen.getByRole("button", { name: "Voltar" })).toBeInTheDocument();
    expect(screen.getByText("TREINO EM ANDAMENTO")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Peito + Tríceps" }),
    ).toBeInTheDocument();
    expect(screen.getByText("ALUNO")).toBeInTheDocument();
    expect(screen.getByText("Exercício 3 de 8")).toBeInTheDocument();
    expect(screen.getByText("12:48")).toBeInTheDocument();

    const segments = document.querySelectorAll(".ws-segment");
    expect(segments).toHaveLength(8);
    expect((segments[0] as HTMLElement).style.width).toBe("40.25px");
    expect((segments[0] as HTMLElement).style.height).toBe("6px");
    expect((segments[2] as HTMLElement).style.height).toBe("10px");
    expect((segments[2] as HTMLElement).style.left).toBe("88.5px");

    expect(
      screen.getByRole("heading", { level: 2, name: "Supino reto" }),
    ).toBeInTheDocument();
    expect(screen.getByText("4 séries × 10 repetições · 80 kg")).toBeInTheDocument();
    expect(screen.getByText("Última vez: 80 kg × 10")).toBeInTheDocument();
    expect(screen.getAllByText("Feito")).toHaveLength(2);
    expect(screen.getByText("Agora")).toBeInTheDocument();
    // série feita mostra o registrado (75 kg × 10), a futura a prescrição (80 kg × 10)
    expect(screen.getByText("75 kg × 10")).toBeInTheDocument();
    expect(screen.getByText("Série 1")).toBeInTheDocument();
    expect(screen.getByText("Série 4")).toBeInTheDocument();
    expect(screen.getByText("Carga (KG)")).toBeInTheDocument();
    expect(screen.getByText("Repetições")).toBeInTheDocument();
    expect(document.querySelector(".ws-step-load")?.textContent).toBe("80");
    expect(document.querySelector(".ws-step-reps")?.textContent).toBe("10");
    expect(screen.getByText("A SEGUIR")).toBeInTheDocument();
    expect(screen.getByText("Crucifixo inclinado · 3 × 12 · 20 kg")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Concluir série 3" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Encerrar treino" })).toBeInTheDocument();
    expect(screen.queryByText("DESCANSO")).not.toBeInTheDocument();
  });

  it("os botões chamam as ações da tela", () => {
    const onBack = vi.fn();
    const onCompleteSet = vi.fn();
    const onFinishWorkout = vi.fn();
    const onAdjustLoad = vi.fn();
    const onAdjustReps = vi.fn();
    render(
      <WorkoutScreenView
        model={model01()}
        onAdjustLoad={onAdjustLoad}
        onAdjustReps={onAdjustReps}
        onBack={onBack}
        onCompleteSet={onCompleteSet}
        onFinishWorkout={onFinishWorkout}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    fireEvent.click(screen.getByRole("button", { name: "Concluir série 3" }));
    fireEvent.click(screen.getByRole("button", { name: "Encerrar treino" }));
    fireEvent.click(screen.getByRole("button", { name: "Diminuir carga" }));
    fireEvent.click(screen.getByRole("button", { name: "Aumentar repetições" }));
    expect(onBack).toHaveBeenCalledOnce();
    expect(onCompleteSet).toHaveBeenCalledOnce();
    expect(onFinishWorkout).toHaveBeenCalledOnce();
    expect(onAdjustLoad).toHaveBeenCalledWith(-1);
    expect(onAdjustReps).toHaveBeenCalledWith(1);
  });

  it("aviso (sem internet) toma o lugar de A SEGUIR; série sem registro mostra só Feito", () => {
    const model = buildWorkoutScreenModel({
      workoutName: "Peito + Tríceps",
      exercises: eight,
      progress: board01(),
      elapsedSeconds: 0,
      contentWidth: 350,
      recorded: [],
    });
    expect(model.rows[0].detail).toBeNull();
    render(
      <WorkoutScreenView
        model={model}
        notice={{
          tone: "info",
          title: "Série guardada no aparelho.",
          body: "Enviaremos quando a internet voltar.",
        }}
      />,
    );
    expect(screen.getByText("Série guardada no aparelho.")).toBeInTheDocument();
    expect(screen.getByText("Enviaremos quando a internet voltar.")).toBeInTheDocument();
    expect(screen.queryByText("A SEGUIR")).not.toBeInTheDocument();
    // duas feitas (sem detalhe) e nenhuma linha com "× 10" de feita
    expect(document.querySelectorAll(".ws-set-detail")).toHaveLength(1);
  });

  it("primeira vez no exercício aparece no lugar de Última vez", () => {
    const model = buildWorkoutScreenModel({
      workoutName: "Peito + Tríceps",
      exercises: eight,
      progress: board01(),
      elapsedSeconds: 0,
      contentWidth: 350,
      recorded,
    });
    const withFirst = {
      ...model,
      exercise: { ...model.exercise, lastTime: "Primeira vez neste exercício" },
    };
    render(<WorkoutScreenView model={withFirst} />);
    expect(screen.getByText("Primeira vez neste exercício")).toBeInTheDocument();
  });
});

describe("tela do treino em andamento (Web) — descanso (pranchas 02–04)", () => {
  function resting(now = 1000) {
    let progress = board01();
    progress = completeSet(progress, { restSeconds: 90, now });
    return buildWorkoutScreenModel({
      workoutName: "Peito + Tríceps",
      exercises: eight,
      progress,
      elapsedSeconds: 12 * 60 + 48,
      contentWidth: 350,
      now,
      recorded,
    });
  }

  it("prancha 02: barra escura com DESCANSO, 01:30, PRÓXIMA SÉRIE 4 e os quatro botões", () => {
    const onRestMinus = vi.fn();
    const onRestPlus = vi.fn();
    const onToggleRestPause = vi.fn();
    const onSkipRest = vi.fn();
    render(
      <WorkoutScreenView
        model={resting()}
        onRestMinus={onRestMinus}
        onRestPlus={onRestPlus}
        onSkipRest={onSkipRest}
        onToggleRestPause={onToggleRestPause}
      />,
    );
    const rest = within(screen.getByRole("complementary", { name: "DESCANSO" }));
    expect(rest.getByText("01:30")).toBeInTheDocument();
    expect(rest.getByText("PRÓXIMA")).toBeInTheDocument();
    expect(rest.getByText("SÉRIE 4")).toBeInTheDocument();
    expect(rest.getByText("80 kg × 10")).toBeInTheDocument();
    expect(rest.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
    // sem botão principal nem Encerrar treino durante o descanso
    expect(
      screen.queryByRole("button", { name: "Concluir série 3" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Encerrar treino" }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Diminuir descanso em 15 segundos" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Aumentar descanso em 15 segundos" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Pausar" }));
    fireEvent.click(screen.getByRole("button", { name: "Pular" }));
    expect(onRestMinus).toHaveBeenCalledOnce();
    expect(onRestPlus).toHaveBeenCalledOnce();
    expect(onToggleRestPause).toHaveBeenCalledOnce();
    expect(onSkipRest).toHaveBeenCalledOnce();
  });

  it("prancha 04: último descanso do exercício — sem A SEGUIR e próxima = série 1 do seguinte", () => {
    let progress = board01();
    progress = completeSet(progress, { restSeconds: 90, now: 0 });
    progress = finishRest(progress);
    progress = completeSet(progress, { restSeconds: 90, now: 1000 });
    const model = buildWorkoutScreenModel({
      workoutName: "Peito + Tríceps",
      exercises: eight,
      progress,
      elapsedSeconds: 768,
      contentWidth: 350,
      now: 1000,
      recorded,
    });
    render(<WorkoutScreenView model={model} />);
    expect(screen.queryByText("A SEGUIR")).not.toBeInTheDocument();
    expect(screen.getAllByText("Feito")).toHaveLength(4);
    expect(screen.getByText("Crucifixo inclinado")).toBeInTheDocument();
    expect(screen.getByText("Série 1 · 20 kg × 12")).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "DESCANSO" })).toBeInTheDocument();
  });
});

describe("Adendo 10 — repetições em –", () => {
  it("mostra o aviso junto do controle e o valor em –", () => {
    const model = buildWorkoutScreenModel({
      workoutName: "Peito",
      exercises: [
        exercise({
          name: "Prancha",
          prescription: "2 séries × repetições · carga livre",
          lastTime: null,
          sets: 2,
          repsMin: 0,
          repsMax: 0,
          loadKg: null,
        }),
      ],
      progress: initialProgress([2]),
      elapsedSeconds: 0,
      contentWidth: 350,
      recorded: [],
    });
    expect(model.activeSet).toEqual({ loadKg: null, loadUnit: "KG", reps: null });
    const { rerender } = render(<WorkoutScreenView model={model} />);
    expect(document.querySelector(".ws-step-reps")?.textContent).toBe("–");
    expect(document.querySelector(".ws-step-load")?.textContent).toBe("–");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    rerender(<WorkoutScreenView model={model} repsWarning />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Informe as repetições para concluir a série.",
    );
  });
});

describe("Adendo 11 — um só Encerrar treino, status na linha e ação no aviso", () => {
  it("última série do último exercício: só o botão principal Encerrar treino", () => {
    const one = [exercise({ sets: 1 })];
    let progress = initialProgress([1]);
    progress = completeSet(progress, { restSeconds: 0, now: 0 });
    const model = buildWorkoutScreenModel({
      workoutName: "X",
      exercises: one,
      progress,
      elapsedSeconds: 0,
      contentWidth: 350,
    });
    expect(model.primary).toEqual({ kind: "finish-workout", label: "Encerrar treino" });
    render(<WorkoutScreenView model={model} />);
    expect(screen.getAllByRole("button", { name: /Encerrar treino/ })).toHaveLength(1);
    expect(document.querySelector(".ws-end")).toBeNull();
  });

  it("linha feita com status: Recusada e Não gravada (texto, não só cor)", () => {
    const model = buildWorkoutScreenModel({
      workoutName: "X",
      exercises: [exercise()],
      progress: {
        currentExerciseIndex: 0,
        exercises: [{ totalSets: 4, doneSets: 2 }],
        rest: null,
        finished: false,
      },
      elapsedSeconds: 0,
      contentWidth: 350,
      recorded: [
        { setNumber: 1, repsCompleted: 10, loadKg: 80 },
        { setNumber: 2, repsCompleted: 10, loadKg: 80 },
      ],
      rowStatuses: { 1: "rejected", 2: "unsaved" },
    });
    render(<WorkoutScreenView model={model} />);
    expect(screen.getByText("Recusada")).toBeInTheDocument();
    expect(screen.getByText("Não gravada")).toBeInTheDocument();
    expect(screen.queryByText("Feito")).toBeNull();
  });

  it("aviso com ação no fluxo (Tentar de novo) e alert para erro", () => {
    const onClick = vi.fn();
    render(
      <WorkoutScreenView
        model={model01()}
        notice={{ tone: "danger", title: "Série não aceita pelo servidor.", body: "x" }}
        noticeAction={{ label: "Tentar de novo", onClick }}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Série não aceita pelo servidor.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(onClick).toHaveBeenCalledOnce();
  });
});
