"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { fetchStudentHome, localCalendarDate } from "@/features/student/student-home-api";
import {
  forgetClosedSessionForStudent,
  listStoredQueuesForStudent,
  readScreenTextForStudent,
  readStoredQueueForStudent,
  readTextForStudent,
  removeScreenTextForStudent,
  writeScreenTextForStudent,
  writeStoredQueueForStudent,
  writeTextForStudent,
} from "@/features/student/workout-session/mock-student-workout";
import {
  createLastTimeIo,
  fetchActiveSession,
  sendSyncBatch,
} from "@/features/student/workout-session/workout-session-api";
import {
  buildScreenNotice,
  hasStuck,
  missingReps,
  screenModelFrom,
  type WorkoutPlan,
} from "@/features/student/workout-session/workout-session-controller";
import {
  createWorkoutSessionEngine,
  type WorkoutSessionEngine,
} from "@/features/student/workout-session/workout-session-engine";
import { newUuidV4 } from "@/features/student/workout-session/workout-session-ids";
import { rememberWorkoutCacheOwner } from "@/features/student/workout-session/workout-session-offline-cache";
import { screenMetrics } from "@/features/student/workout-session/workout-session-screen";
import type { TextStore } from "@/features/student/workout-session/workout-session-screen-store";
import { WorkoutScreenView } from "@/features/student/workout-session/workout-session-screen-view";
import type { KeyValueStore } from "@/features/student/workout-session/workout-session-storage";
import type { StudentHomeResponse } from "@/lib/contracts/student-home";

const keyValueStore: KeyValueStore = {
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
  removeItem: (key) => window.localStorage.removeItem(key),
};

const textStore: TextStore = {
  get: async (key) => window.localStorage.getItem(key),
  set: async (key, value) => window.localStorage.setItem(key, value),
  remove: async (key) => window.localStorage.removeItem(key),
};

/** Plano do treino de hoje a partir de v1/app/student/home. */
export function planFromHome(home: StudentHomeResponse): WorkoutPlan | null {
  const workout = home.todayWorkout;
  if (home.state !== "WORKOUT_AVAILABLE" || !home.activeAssignment || !workout)
    return null;
  const exercises = workout.blocks
    .slice()
    .sort((left, right) => left.position - right.position)
    .flatMap((block) =>
      block.exercises
        .slice()
        .sort((left, right) => left.position - right.position)
        .map((exercise) => ({
          templateExerciseId: exercise.id,
          sourceExerciseId: exercise.sourceExerciseId,
          name: exercise.exerciseName,
          sets: exercise.prescription.sets,
          repsMin: exercise.prescription.repsMin,
          repsMax: exercise.prescription.repsMax,
          loadKg: exercise.prescription.suggestedLoadKg,
          loadUnit: "KG" as const,
          restSeconds: exercise.prescription.restSeconds,
          lastTime: null,
        })),
    );
  return { name: workout.name, exercises };
}

function askConfirm(message: string): boolean {
  try {
    return window.confirm(message);
  } catch {
    // falha no diálogo nunca confirma uma ação (Adendo 12.5.1)
    return false;
  }
}

export function WorkoutSessionClient({
  studentId,
  studentEmail,
}: {
  studentId: string;
  studentEmail?: string | null;
}) {
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const [viewportWidth, setViewportWidth] = useState(390);
  const [retryKey, setRetryKey] = useState(0);
  const firstRetry = useRef(true);
  const engineRef = useRef<WorkoutSessionEngine | null>(null);
  const emailRef = useRef<string | null>(studentEmail ?? null);
  emailRef.current = studentEmail ?? null;

  if (!engineRef.current) {
    engineRef.current = createWorkoutSessionEngine({
      queueStorage: {
        listStoredQueues: (id) =>
          listStoredQueuesForStudent(keyValueStore, id, emailRef.current),
        readStoredQueue: (id, sessionId) =>
          readStoredQueueForStudent(keyValueStore, id, sessionId, emailRef.current),
        writeStoredQueue: (queue, previousSessionId) =>
          writeStoredQueueForStudent(
            keyValueStore,
            queue,
            previousSessionId ?? null,
            emailRef.current,
          ),
        forgetClosedSession: (id, sessionId, lookup) =>
          forgetClosedSessionForStudent(
            keyValueStore,
            id,
            sessionId,
            lookup,
            emailRef.current,
          ),
      },
      screenStorage: {
        readScreenText: (id, sessionId) =>
          readScreenTextForStudent(textStore, id, sessionId, emailRef.current),
        writeScreenText: (id, sessionId, text) =>
          writeScreenTextForStudent(textStore, id, sessionId, text, emailRef.current),
        removeScreenText: (id, sessionId) =>
          removeScreenTextForStudent(textStore, id, sessionId, emailRef.current),
        readText: (key) => readTextForStudent(textStore, key, emailRef.current),
        writeText: (key, value) =>
          writeTextForStudent(textStore, key, value, emailRef.current),
      },
      sendBatch: (batchId, operations) =>
        sendSyncBatch(batchId, operations, emailRef.current),
      readActiveSession: () => fetchActiveSession(emailRef.current),
      lastTimeIo: createLastTimeIo(() => emailRef.current),
      newId: newUuidV4,
      now: () => Date.now(),
      loadToday: async () => {
        let home: StudentHomeResponse | null = null;
        try {
          home = await fetchStudentHome(localCalendarDate(), undefined, emailRef.current);
        } catch {
          home = null;
        }
        if (!home) return { status: "failed" };
        const plan = planFromHome(home);
        if (!plan || plan.exercises.length === 0) return { status: "none" };
        return {
          status: "ok",
          today: {
            assignmentId: home.activeAssignment?.assignmentId ?? "",
            planItemId: home.todayWorkout?.planWorkoutId ?? "",
            scheduledDate: home.referenceDate,
            plan,
          },
        };
      },
      onFinished: () => routerRef.current.replace("/student"),
      confirm: async (question) =>
        askConfirm(
          question === "stuck-set"
            ? "Há uma série que o servidor não aceitou. Ela continua guardada no aparelho. Encerrar mesmo assim?"
            : "Ainda faltam séries. Encerrar o treino mesmo assim?",
        ),
    });
  }
  const engine = engineRef.current;
  const snapshot = useSyncExternalStore(
    engine.subscribe,
    engine.getSnapshot,
    engine.getSnapshot,
  );

  useEffect(() => {
    engine.setStudent(studentId);
    return () => engine.setStudent("");
  }, [engine, studentId]);

  // Documento guardado offline fica vinculado ao aluno/geração atual (SW só reabre p/ ele)
  useEffect(() => {
    void rememberWorkoutCacheOwner(studentId);
  }, [studentId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: retryKey reexecuta a carga
  useEffect(() => {
    if (firstRetry.current) {
      firstRetry.current = false;
      return;
    }
    engine.reload();
  }, [engine, retryKey]);

  useEffect(() => {
    const update = () => setViewportWidth(window.innerWidth);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  // Relógio: tempo do treino e fim do descanso pelo horário de término.
  useEffect(() => {
    const timer = window.setInterval(() => engine.tick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [engine]);

  // Voltou a internet (ou a página voltou a ficar visível): acerta o descanso e envia.
  useEffect(() => {
    const onOnline = () => engine.wake();
    const onVisible = () => {
      if (document.visibilityState === "visible") engine.wake();
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [engine]);

  const metrics = screenMetrics(viewportWidth);
  const session = snapshot.session;
  const model = useMemo(() => {
    if (!session) return null;
    const base = screenModelFrom(session.screen, {
      now: snapshot.now,
      contentWidth: metrics.contentWidth,
      queue: session.queue,
      unsavedSetNumber: snapshot.unsavedSetNumber,
    });
    if (session.queue.closing) return { ...base, primary: null, canEnd: false };
    return base;
  }, [session, snapshot.now, metrics.contentWidth, snapshot.unsavedSetNumber]);
  const notice = useMemo(() => {
    if (!session) return null;
    return buildScreenNotice({
      queue: session.queue,
      sendStatus: snapshot.sendStatus,
      saveFailed: snapshot.saveFailed,
      cleanupFailed: snapshot.cleanupFailed,
    });
  }, [session, snapshot.sendStatus, snapshot.saveFailed, snapshot.cleanupFailed]);

  const handleBack = () => {
    router.push("/student");
  };

  const pageClasses = "ws-screen pb-6 pt-[calc(1.5rem+env(safe-area-inset-top))]";

  if (snapshot.loadState !== "screen" || !session || !model) {
    return (
      <div className="student-theme ws-section" data-student-theme="light">
        <main className={`${pageClasses} ws-state`}>
          <header className="ws-head">
            <button
              aria-label="Voltar"
              className="ws-back"
              onClick={handleBack}
              type="button"
            >
              <span aria-hidden="true">‹</span>
            </button>
            <div className="ws-head-main">
              <p className="student-eyebrow ws-eyebrow">TREINO EM ANDAMENTO</p>
              <h1 className="ws-title">Meu treino</h1>
            </div>
            <span className="ws-role">ALUNO</span>
          </header>
          {snapshot.loadState === "loading" ? (
            <p aria-busy="true" className="ws-state-text" role="status">
              Carregando treino...
            </p>
          ) : snapshot.loadState === "no-workout" ? (
            <div className="ws-notice ws-notice-info" role="status">
              <p className="ws-notice-title">Nenhum treino para hoje.</p>
              <p className="ws-notice-body">
                Quando seu personal publicar o treino do dia, ele aparece aqui.
              </p>
            </div>
          ) : (
            <div className="ws-notice ws-notice-danger" role="alert">
              <p className="ws-notice-title">
                {snapshot.problem?.title ?? "Não foi possível abrir o treino."}
              </p>
              {snapshot.problem?.body ? (
                <p className="ws-notice-body">{snapshot.problem.body}</p>
              ) : null}
              <div className="ws-confirm-actions">
                <Button
                  className="ws-confirm-button"
                  onClick={() => setRetryKey((value) => value + 1)}
                >
                  Tentar de novo
                </Button>
                <Button
                  className="ws-confirm-button"
                  onClick={handleBack}
                  variant="outline"
                >
                  Voltar
                </Button>
              </div>
            </div>
          )}
        </main>
      </div>
    );
  }

  return (
    <>
      <WorkoutScreenView
        model={model}
        notice={notice}
        onAdjustLoad={(delta) => engine.adjust("load", delta)}
        onAdjustReps={(delta) => engine.adjust("reps", delta)}
        onBack={handleBack}
        onCompleteSet={() => engine.completeSet()}
        onFinishWorkout={() => engine.finishWorkout()}
        onRestMinus={() => engine.rest("minus")}
        onRestPlus={() => engine.rest("plus")}
        onSkipRest={() => engine.rest("skip")}
        onToggleRestPause={() => engine.rest("toggle-pause")}
        noticeAction={
          snapshot.saveFailed ||
          snapshot.cleanupFailed ||
          snapshot.sendStatus === "refused" ||
          hasStuck(session.queue)
            ? { label: "Tentar de novo", onClick: () => engine.retry() }
            : null
        }
        primaryDisabled={snapshot.syncing && session.queue.closing}
        repsWarning={snapshot.repsWarning && missingReps(session)}
      />
      {snapshot.savedProblems ? (
        <div className="ws-saved-warning" role="status">
          Alguns treinos guardados neste aparelho não puderam ser lidos.
        </div>
      ) : null}
    </>
  );
}
