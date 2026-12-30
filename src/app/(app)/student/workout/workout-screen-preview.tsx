"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  applyRestAction,
  completeSet,
  expireRest,
  initialProgress,
  prescriptionText,
  type SessionProgress,
  stepLoad,
  stepReps,
} from "@/features/student/workout-session/workout-session-logic";
import {
  buildWorkoutScreenModel,
  type RecordedSet,
  type ScreenExercise,
  screenMetrics,
  type WorkoutScreenDraft,
} from "@/features/student/workout-session/workout-session-screen";
import { WorkoutScreenView } from "@/features/student/workout-session/workout-session-screen-view";

const REST_SECONDS = 90;

const DEMO_EXERCISES: ScreenExercise[] = [
  {
    name: "Supino inclinado",
    prescription: prescriptionText({ sets: 4, repsMin: 10, repsMax: 10, loadKg: 70 }),
    lastTime: null,
    sets: 4,
    repsMin: 10,
    repsMax: 10,
    loadKg: 70,
    loadUnit: "KG",
  },
  {
    name: "Cross-over",
    prescription: prescriptionText({ sets: 4, repsMin: 10, repsMax: 10, loadKg: 25 }),
    lastTime: null,
    sets: 4,
    repsMin: 10,
    repsMax: 10,
    loadKg: 25,
    loadUnit: "KG",
  },
  {
    name: "Supino reto",
    prescription: prescriptionText({ sets: 4, repsMin: 10, repsMax: 10, loadKg: 80 }),
    lastTime: "Última vez: 80 kg × 10",
    sets: 4,
    repsMin: 10,
    repsMax: 10,
    loadKg: 80,
    loadUnit: "KG",
  },
  {
    name: "Crucifixo inclinado",
    prescription: prescriptionText({ sets: 3, repsMin: 12, repsMax: 12, loadKg: 20 }),
    lastTime: null,
    sets: 3,
    repsMin: 12,
    repsMax: 12,
    loadKg: 20,
    loadUnit: "KG",
  },
  {
    name: "Tríceps corda",
    prescription: prescriptionText({ sets: 3, repsMin: 12, repsMax: 12, loadKg: 35 }),
    lastTime: null,
    sets: 3,
    repsMin: 12,
    repsMax: 12,
    loadKg: 35,
    loadUnit: "KG",
  },
  {
    name: "Tríceps testa",
    prescription: prescriptionText({ sets: 3, repsMin: 12, repsMax: 12, loadKg: 25 }),
    lastTime: null,
    sets: 3,
    repsMin: 12,
    repsMax: 12,
    loadKg: 25,
    loadUnit: "KG",
  },
  {
    name: "Mergulho no banco",
    prescription: prescriptionText({ sets: 3, repsMin: 12, repsMax: 12, loadKg: null }),
    lastTime: null,
    sets: 3,
    repsMin: 12,
    repsMax: 12,
    loadKg: null,
    loadUnit: "KG",
  },
  {
    name: "Prancha",
    prescription: prescriptionText({ sets: 3, repsMin: 12, repsMax: 12, loadKg: null }),
    lastTime: null,
    sets: 3,
    repsMin: 12,
    repsMax: 12,
    loadKg: null,
    loadUnit: "KG",
  },
];

function demoStart(): SessionProgress {
  const base = initialProgress(DEMO_EXERCISES.map((item) => item.sets));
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

function useViewportWidth() {
  const [width, setWidth] = useState(390);
  useEffect(() => {
    const update = () => setWidth(window.innerWidth);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return width;
}

/** Prévia local da tela (dados de exemplo) até a B1.c ligar a fila de verdade. */
export function WorkoutScreenPreview() {
  const viewportWidth = useViewportWidth();
  const metrics = screenMetrics(viewportWidth);
  const [progress, setProgress] = useState<SessionProgress>(demoStart);
  const [draft, setDraft] = useState<WorkoutScreenDraft>({ loadKg: 80, reps: 10 });
  const [now, setNow] = useState(() => Date.now());
  const startedAt = useRef(now - (12 * 60 + 48) * 1000);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const timestamp = Date.now();
      setNow(timestamp);
      setProgress((value) => applyRestAction(value, "tick", timestamp));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const current = DEMO_EXERCISES[progress.currentExerciseIndex] ?? DEMO_EXERCISES[0];
  const doneCount = progress.exercises[progress.currentExerciseIndex]?.doneSets ?? 0;
  const recorded: RecordedSet[] = useMemo(
    () =>
      Array.from({ length: doneCount }, (_, index) => ({
        setNumber: index + 1,
        repsCompleted: draft.reps,
        loadKg: draft.loadKg,
        loadUnit: "KG",
      })),
    [doneCount, draft],
  );
  const model = buildWorkoutScreenModel({
    workoutName: "Peito + Tríceps",
    exercises: DEMO_EXERCISES,
    progress,
    elapsedSeconds: Math.floor((now - startedAt.current) / 1000),
    contentWidth: metrics.contentWidth,
    now,
    recorded,
    draft,
  });

  function complete() {
    const timestamp = Date.now();
    const finishingExercise = doneCount + 1 >= (current?.sets ?? 0);
    const nextExercise = DEMO_EXERCISES[progress.currentExerciseIndex + 1];
    if (finishingExercise && nextExercise) {
      setDraft({ loadKg: nextExercise.loadKg ?? 0, reps: nextExercise.repsMin });
    }
    setProgress((value) =>
      expireRest(
        completeSet(value, { restSeconds: REST_SECONDS, now: timestamp }),
        timestamp,
      ),
    );
  }

  return (
    <WorkoutScreenView
      model={model}
      onAdjustLoad={(delta) =>
        setDraft((value) => ({ ...value, loadKg: stepLoad(value.loadKg, delta) }))
      }
      onAdjustReps={(delta) =>
        setDraft((value) => ({
          ...value,
          reps: Math.max(1, stepReps(value.reps, delta)),
        }))
      }
      onBack={() => undefined}
      onCompleteSet={complete}
      onFinishWorkout={() => undefined}
      onRestMinus={() =>
        setProgress((value) => applyRestAction(value, "minus", Date.now()))
      }
      onRestPlus={() =>
        setProgress((value) => applyRestAction(value, "plus", Date.now()))
      }
      onSkipRest={() =>
        setProgress((value) => applyRestAction(value, "skip", Date.now()))
      }
      onToggleRestPause={() =>
        setProgress((value) => applyRestAction(value, "toggle-pause", Date.now()))
      }
    />
  );
}
