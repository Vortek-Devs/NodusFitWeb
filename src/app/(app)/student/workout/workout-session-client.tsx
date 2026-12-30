"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { fetchStudentHome, localCalendarDate } from "@/features/student/student-home-api";
import {
  fetchActiveSession,
  lastTimeIo,
  sendSyncBatch,
} from "@/features/student/workout-session/workout-session-api";
import {
  adjustDraft,
  buildScreenNotice,
  completeCurrentSet,
  endWorkout,
  hasStuck,
  missingReps,
  newSessionState,
  parseStoredScreen,
  pickStoredQueue,
  restTransition,
  retrySession,
  type SessionState,
  screenModelFrom,
  serializeScreen,
  sessionFinished,
  type WorkoutPlan,
} from "@/features/student/workout-session/workout-session-controller";
import {
  cachedLastTime,
  loadLastTimeEntries,
  parseLastTimeCache,
  serializeLastTimeCache,
} from "@/features/student/workout-session/workout-session-last-time-loader";
import {
  allSetsDone,
  type RestAction,
} from "@/features/student/workout-session/workout-session-logic";
import {
  type SessionQueue,
  syncQueue,
} from "@/features/student/workout-session/workout-session-queue";
import { screenMetrics } from "@/features/student/workout-session/workout-session-screen";
import {
  readScreenText,
  removeScreenText,
  type TextStore,
  writeScreenText,
} from "@/features/student/workout-session/workout-session-screen-store";
import { WorkoutScreenView } from "@/features/student/workout-session/workout-session-screen-view";
import {
  forgetClosedSession,
  type KeyValueStore,
  listStoredQueues,
  readStoredQueue,
  writeStoredQueue,
} from "@/features/student/workout-session/workout-session-storage";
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

function newId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    // segue para o identificador simples
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

type SendStatus = "idle" | "ok" | "retry" | "relogin" | "refused";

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

type LoadState = "loading" | "screen" | "problem" | "no-workout";

function askConfirm(message: string): boolean {
  try {
    return window.confirm(message);
  } catch {
    return true;
  }
}

export function WorkoutSessionClient({ studentId }: { studentId: string }) {
  const router = useRouter();
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [problem, setProblem] = useState<{ title: string; body: string } | null>(null);
  const [session, setSession] = useState<SessionState | null>(null);
  const sessionRef = useRef<SessionState | null>(null);
  const [savedProblems, setSavedProblems] = useState(false);
  const [sendStatus, setSendStatus] = useState<SendStatus>("idle");
  const [saveFailed, setSaveFailed] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);
  const [now, setNow] = useState(() => Date.now());
  const [viewportWidth, setViewportWidth] = useState(390);
  const [retryKey, setRetryKey] = useState(0);
  const [repsWarning, setRepsWarning] = useState(false);
  const pendingSaveRef = useRef<SessionState | null>(null);
  const [, setPendingSaveTick] = useState(0);

  useEffect(() => {
    const update = () => setViewportWidth(window.innerWidth);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const persist = useCallback(async (state: SessionState): Promise<boolean> => {
    const wroteQueue = await writeStoredQueue(keyValueStore, state.queue);
    if (wroteQueue === "notSaved") return false;
    const wroteScreen = await writeScreenText(
      textStore,
      state.queue.studentId,
      state.queue.sessionId,
      serializeScreen(state.screen),
    );
    return wroteScreen === "saved";
  }, []);

  const runSyncRef = useRef<(queue: SessionQueue) => Promise<void>>(
    async () => undefined,
  );
  runSyncRef.current = async (queue: SessionQueue) => {
    if (syncingRef.current) return;
    if (!queue.ops.some((op) => op.state === "pending")) return;
    syncingRef.current = true;
    setSyncing(true);
    let lastSend: SendStatus = "idle";
    try {
      const outcome = await syncQueue(queue, {
        sendBatch: async (batchId, operations) => {
          const result = await sendSyncBatch(batchId, operations);
          if (result.status === "ok") {
            lastSend = "ok";
            return { results: result.results };
          }
          lastSend = result.status;
          return null;
        },
        readActiveSession: () => fetchActiveSession(),
        newId,
        saveQueue: async (current) => {
          const result = await writeStoredQueue(keyValueStore, current);
          if (result === "notSaved") setSaveFailed(true);
        },
        readQueue: async () => {
          const current = sessionRef.current;
          if (!current) return null;
          const read = await readStoredQueue(
            keyValueStore,
            current.queue.studentId,
            current.queue.sessionId,
          );
          return read.status === "ok" ? read.queue : null;
        },
      });
      if (outcome.status !== "synced") return;
      const current = sessionRef.current;
      if (!current) return;
      const next: SessionState = { ...current, queue: outcome.queue };
      sessionRef.current = next;
      setSession(next);
      setSendStatus(lastSend);
      if (sessionFinished(outcome.queue)) {
        await forgetClosedSession(
          keyValueStore,
          outcome.queue.studentId,
          outcome.queue.sessionId,
          {
            status: "none",
          },
        );
        await removeScreenText(
          textStore,
          outcome.queue.studentId,
          outcome.queue.sessionId,
        );
        router.replace("/student");
        return;
      }
      const saved = await persist(next);
      setSaveFailed(!saved);
    } catch {
      // erro inesperado: a série continua na fila e a tela mostra o aviso que já existe
      setSendStatus("retry");
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  };

  const applyState = useCallback(
    async (next: SessionState) => {
      if (sessionRef.current === next) return;
      const saved = await persist(next);
      if (!saved) {
        // não avança e não abre descanso até gravar; "Tentar de novo" repete a MESMA fila
        pendingSaveRef.current = next;
        setSaveFailed(true);
        setPendingSaveTick((value) => value + 1);
        return;
      }
      pendingSaveRef.current = null;
      sessionRef.current = next;
      setSession(next);
      setSaveFailed(false);
      void runSyncRef.current(next.queue);
    },
    [persist],
  );

  const enrichLastTime = useCallback(
    async (sessionId: string, plan: WorkoutPlan) => {
      const cache = await loadLastTimeEntries({
        sourceExerciseIds: plan.exercises.map((exercise) => exercise.sourceExerciseId),
        io: lastTimeIo,
        now: Date.now(),
      });
      if (!cache) return;
      try {
        await textStore.set(
          `nodusfit.treino.ultima-vez.v1.${studentId}`,
          serializeLastTimeCache(cache),
        );
      } catch {
        // guardar o cache é melhor-esforço
      }
      const current = sessionRef.current;
      if (!current || current.queue.sessionId !== sessionId) return;
      const exercises = current.screen.plan.exercises.map((exercise) => {
        const entry = cache.entries[exercise.sourceExerciseId];
        if (!entry) return exercise;
        return { ...exercise, lastTime: entry.line, lastPerform: entry.perform };
      });
      await applyState({
        ...current,
        screen: { ...current.screen, plan: { ...current.screen.plan, exercises } },
      });
    },
    [applyState, studentId],
  );

  // Carregamento: fila guardada → retoma; senão, treino de hoje → sessão nova.
  // biome-ignore lint/correctness/useExhaustiveDependencies: retryKey reexecuta a carga
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoadState("loading");
      setProblem(null);
      const listing = await listStoredQueues(keyValueStore, studentId);
      if (cancelled) return;
      if (listing.listStatus === "invalid" || listing.listStatus === "failed") {
        setProblem({
          title: "Não foi possível ler os treinos guardados neste aparelho.",
          body: "Nada foi apagado. Tente de novo.",
        });
        setLoadState("problem");
        return;
      }
      setSavedProblems(listing.problems.length > 0);
      const restored = pickStoredQueue(listing.queues);
      if (restored) {
        const screenText = await readScreenText(textStore, studentId, restored.sessionId);
        if (cancelled) return;
        const screen =
          screenText.status === "ok" ? parseStoredScreen(screenText.text) : null;
        if (!screen || screen.plan.exercises.length === 0) {
          setProblem({
            title: "O progresso guardado deste treino não pôde ser lido.",
            body: "A fila continua guardada no aparelho. Tente de novo.",
          });
          setLoadState("problem");
          return;
        }
        const current: SessionState = { queue: restored, screen };
        sessionRef.current = current;
        setSession(current);
        setLoadState("screen");
        const timestamp = Date.now();
        setNow(timestamp);
        const ticked = restTransition(current, "tick", timestamp);
        if (ticked !== current) await applyState(ticked);
        void runSyncRef.current(current.queue);
        return;
      }

      let home: StudentHomeResponse | null = null;
      try {
        home = await fetchStudentHome(localCalendarDate());
      } catch {
        home = null;
      }
      if (cancelled) return;
      if (!home) {
        setProblem({
          title: "Sem conexão para carregar o treino de hoje.",
          body: "Verifique a internet e tente de novo.",
        });
        setLoadState("problem");
        return;
      }
      const plan = planFromHome(home);
      if (!plan || plan.exercises.length === 0) {
        setLoadState("no-workout");
        return;
      }
      const startedAt = Date.now();
      let cached = null;
      try {
        cached = parseLastTimeCache(
          await textStore.get(`nodusfit.treino.ultima-vez.v1.${studentId}`),
        );
      } catch {
        cached = null;
      }
      let needLastTime = false;
      for (const exercise of plan.exercises) {
        const entry = cachedLastTime(cached, exercise.sourceExerciseId, startedAt);
        if (entry) {
          exercise.lastTime = entry.line;
          exercise.lastPerform = entry.perform;
        } else {
          needLastTime = true;
        }
      }
      const fresh = newSessionState({
        studentId,
        sessionId: newId(),
        opId: newId(),
        assignmentId: home.activeAssignment?.assignmentId ?? "",
        planItemId: home.todayWorkout?.planWorkoutId ?? "",
        scheduledDate: home.referenceDate,
        plan,
        now: startedAt,
      });
      setNow(startedAt);
      setLoadState("screen");
      await applyState(fresh);
      if (needLastTime) void enrichLastTime(fresh.queue.sessionId, plan);
    })();
    return () => {
      cancelled = true;
    };
  }, [applyState, enrichLastTime, retryKey, studentId]);

  // Voltou a internet: tenta enviar o que está guardado.
  useEffect(() => {
    const onOnline = () => {
      const current = sessionRef.current;
      if (current) void runSyncRef.current(current.queue);
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  // Relógio: tempo do treino e fim do descanso pelo horário de término.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const timestamp = Date.now();
      setNow(timestamp);
      const current = sessionRef.current;
      if (current && current.screen.progress.rest !== null) {
        const next = restTransition(current, "tick", timestamp);
        if (next !== current) void applyState(next);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [applyState]);

  const metrics = screenMetrics(viewportWidth);
  // Série que falhou ao gravar no aparelho ("Não gravada"): a tela não avançou, mas o
  // pendente tem um doneSets a mais; o estado muda a cada falha (setPendingSaveTick).
  let unsavedSetNumber: number | null = null;
  {
    const pending = pendingSaveRef.current;
    if (saveFailed && pending && session) {
      const index = session.screen.progress.currentExerciseIndex;
      const done = session.screen.progress.exercises[index]?.doneSets ?? 0;
      const pendingDone = pending.screen.progress.exercises[index]?.doneSets ?? 0;
      if (pendingDone === done + 1) unsavedSetNumber = pendingDone;
    }
  }
  const model = useMemo(() => {
    if (!session) return null;
    const base = screenModelFrom(session.screen, {
      now,
      contentWidth: metrics.contentWidth,
      queue: session.queue,
      unsavedSetNumber,
    });
    if (session.queue.closing) return { ...base, primary: null, canEnd: false };
    return base;
  }, [session, now, metrics.contentWidth, unsavedSetNumber]);
  const notice = useMemo(() => {
    if (!session) return null;
    return buildScreenNotice({ queue: session.queue, sendStatus, saveFailed });
  }, [session, sendStatus, saveFailed]);

  const handleComplete = useCallback(() => {
    const current = sessionRef.current;
    if (!current) return;
    if (missingReps(current)) {
      // repetições em "–": não grava, não abre descanso; avisa junto do controle
      setRepsWarning(true);
      return;
    }
    setRepsWarning(false);
    // o mesmo instante para o fim do descanso e para o "now" da tela (primeiro quadro 01:30)
    const timestamp = Date.now();
    setNow(timestamp);
    const next = completeCurrentSet(current, { now: timestamp, newId });
    if (next !== current) void applyState(next);
  }, [applyState]);

  const handleRest = useCallback(
    (action: RestAction) => {
      const current = sessionRef.current;
      if (!current) return;
      const timestamp = Date.now();
      setNow(timestamp);
      const next = restTransition(current, action, timestamp);
      if (next !== current) void applyState(next);
    },
    [applyState],
  );

  const handleRetry = useCallback(() => {
    const current = sessionRef.current;
    if (!current) return;
    if (saveFailed) {
      // "notSaved": repete a gravação da MESMA fila (mesmo opId e SetLogId) e só então avança
      void (async () => {
        const pending = pendingSaveRef.current;
        if (!pending) return;
        const saved = await persist(pending);
        if (!saved) return;
        pendingSaveRef.current = null;
        sessionRef.current = pending;
        setSession(pending);
        setSaveFailed(false);
        void runSyncRef.current(pending.queue);
      })();
      return;
    }
    const retried = retrySession(current);
    if (retried === current) {
      void runSyncRef.current(current.queue);
      return;
    }
    void applyState(retried);
  }, [applyState, persist, saveFailed]);

  const handleFinish = useCallback(() => {
    const current = sessionRef.current;
    if (!current || current.queue.closing) return;
    const missing =
      !allSetsDone(current.screen.progress) || !current.screen.progress.finished;
    if (missing && !askConfirm("Ainda faltam séries. Encerrar o treino mesmo assim?"))
      return;
    let allowStuck = false;
    if (hasStuck(current.queue)) {
      if (
        !askConfirm(
          "Há uma série que o servidor não aceitou. Ela continua guardada no aparelho. Encerrar mesmo assim?",
        )
      ) {
        return;
      }
      allowStuck = true;
    }
    const result = endWorkout(current, { now: Date.now(), newId, confirm: allowStuck });
    if (result.state !== current) void applyState(result.state);
  }, [applyState]);

  const handleBack = useCallback(() => {
    router.push("/student");
  }, [router]);

  const pageClasses = "ws-screen pb-6 pt-[calc(1.5rem+env(safe-area-inset-top))]";

  if (loadState !== "screen" || !session || !model) {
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
          {loadState === "loading" ? (
            <p aria-busy="true" className="ws-state-text" role="status">
              Carregando treino...
            </p>
          ) : loadState === "no-workout" ? (
            <div className="ws-notice ws-notice-info" role="status">
              <p className="ws-notice-title">Nenhum treino para hoje.</p>
              <p className="ws-notice-body">
                Quando seu personal publicar o treino do dia, ele aparece aqui.
              </p>
            </div>
          ) : (
            <div className="ws-notice ws-notice-danger" role="alert">
              <p className="ws-notice-title">
                {problem?.title ?? "Não foi possível abrir o treino."}
              </p>
              {problem?.body ? <p className="ws-notice-body">{problem.body}</p> : null}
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
        onAdjustLoad={(delta) => {
          const current = sessionRef.current;
          if (current) void applyState(adjustDraft(current, "load", delta));
        }}
        onAdjustReps={(delta) => {
          const current = sessionRef.current;
          if (current) void applyState(adjustDraft(current, "reps", delta));
        }}
        onBack={handleBack}
        onCompleteSet={handleComplete}
        onFinishWorkout={handleFinish}
        onRestMinus={() => handleRest("minus")}
        onRestPlus={() => handleRest("plus")}
        onSkipRest={() => handleRest("skip")}
        onToggleRestPause={() => handleRest("toggle-pause")}
        noticeAction={
          saveFailed || hasStuck(session.queue)
            ? { label: "Tentar de novo", onClick: handleRetry }
            : null
        }
        primaryDisabled={syncing && session.queue.closing}
        repsWarning={repsWarning && missingReps(session)}
      />
      {savedProblems ? (
        <div className="ws-saved-warning" role="status">
          Alguns treinos guardados neste aparelho não puderam ser lidos.
        </div>
      ) : null}
    </>
  );
}
