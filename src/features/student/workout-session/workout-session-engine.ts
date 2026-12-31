import {
  adjustDraft,
  adjustUnsavedSet,
  completeCurrentSet,
  currentSetValues,
  endWorkout,
  hasStuck,
  missingReps,
  newSessionState,
  parseStoredScreen,
  pickStoredQueue,
  restTransition,
  retrySession,
  type SessionState,
  serializeScreen,
  sessionFinished,
  type WorkoutPlan,
} from "./workout-session-controller";
import {
  cachedLastTime,
  type LastTimeCache,
  type LastTimeIo,
  loadLastTimeEntries,
  parseLastTimeCache,
  serializeLastTimeCache,
} from "./workout-session-last-time-loader";
import { allSetsDone, type RestAction } from "./workout-session-logic";
import {
  type ActiveSessionLookup,
  isSyncInFlight,
  mergeSyncedQueue,
  onSyncIdle,
  queueBelongsTo,
  type SessionQueue,
  type SessionQueueOp,
  type SyncIo,
  type SyncSendResult,
  syncQueue,
} from "./workout-session-queue";
import type { ScreenTextRead } from "./workout-session-screen-store";
import type {
  StoredQueueRead,
  StoredQueuesListing,
  StoreWriteResult,
} from "./workout-session-storage";

/**
 * Ligação do treino em andamento (Web e App): a mesma lógica de tela nos dois lados,
 * sem React e sem I/O próprio. Recebe fila, texto da tela, rede, relógio e ids por
 * injeção; as telas só desenham o retrato (`WorkoutScreenModel`) e chamam as ações.
 *
 * Regras que valem aqui (Adendos 11, 12 e 13):
 * - gravações em sequência (uma por vez): intenção (`sessionRef`) x gravado (`committed`);
 * - falha de gravação não avança a tela ("Não gravada"); "Tentar de novo" regrava a MESMA fila;
 * - um envio por vez; pedido durante o envio roda mais uma vez ao terminar (12.1.2);
 * - fim do envio junta com a fila atual, sem substituir (12.1.3);
 * - estado sempre parte do mais novo: ajuste/descanso/última vez em ordem (12.1.4);
 * - lote inteiro recusado (4xx) fica gravado e não reenvia sozinho (12.1.5 / 13.1.4);
 * - adoção de sessão aberta leva a fila e o texto da tela junto (12.1.1);
 * - troca de aluno: nada é aberto, enviado ou gravado para o aluno anterior (12.1.4 / 12.3);
 * - fim do treino: falha ao limpar não vai ao Hoje; avisa e "Tentar de novo" conclui (12.2.2).
 */

export type SendStatus = "idle" | "ok" | "retry" | "relogin" | "refused";
export type EngineLoadState = "loading" | "screen" | "problem" | "no-workout";

export type QueueStorageIo = {
  listStoredQueues(studentId: string): Promise<StoredQueuesListing>;
  readStoredQueue(studentId: string, sessionId: string): Promise<StoredQueueRead>;
  writeStoredQueue(
    queue: SessionQueue,
    previousSessionId?: string | null,
  ): Promise<StoreWriteResult>;
  forgetClosedSession(
    studentId: string,
    sessionId: string,
    lookup: ActiveSessionLookup,
  ): Promise<StoreWriteResult>;
};

export type ScreenTextStorageIo = {
  readScreenText(studentId: string, sessionId: string): Promise<ScreenTextRead>;
  writeScreenText(
    studentId: string,
    sessionId: string,
    text: string,
  ): Promise<"saved" | "notSaved">;
  removeScreenText(studentId: string, sessionId: string): Promise<"saved" | "notSaved">;
  /** Texto livre por chave (cache de "Última vez"). */
  readText(key: string): Promise<string | null>;
  writeText(key: string, value: string): Promise<void>;
};

export type WorkoutDayPlan = {
  assignmentId: string;
  planItemId: string;
  scheduledDate: string;
  plan: WorkoutPlan;
};

export type LoadTodayResult =
  | { status: "ok"; today: WorkoutDayPlan }
  | { status: "none" }
  | { status: "failed" };

export type WorkoutConfirmQuestion = "missing-sets" | "stuck-set";

export type WorkoutEngineDeps = {
  queueStorage: QueueStorageIo;
  screenStorage: ScreenTextStorageIo;
  sendBatch: (batchId: string, operations: SessionQueueOp[]) => Promise<SyncSendResult>;
  readActiveSession: () => Promise<ActiveSessionLookup>;
  lastTimeIo: LastTimeIo;
  newId: () => string;
  now: () => number;
  loadToday: () => Promise<LoadTodayResult>;
  onFinished: () => void;
  confirm: (question: WorkoutConfirmQuestion) => Promise<boolean>;
};

export type WorkoutEngineSnapshot = {
  loadState: EngineLoadState;
  problem: { title: string; body: string } | null;
  /** Estado gravado exibido na tela (último que foi para o aparelho). */
  session: SessionState | null;
  savedProblems: boolean;
  sendStatus: SendStatus;
  saveFailed: boolean;
  syncing: boolean;
  now: number;
  repsWarning: boolean;
  cleanupFailed: boolean;
  /** Série que falhou ao gravar no aparelho ("Não gravada"), se for a atual. */
  unsavedSetNumber: number | null;
};

export type WorkoutSessionEngine = {
  getSnapshot(): WorkoutEngineSnapshot;
  subscribe(listener: () => void): () => void;
  setStudent(studentId: string): void;
  /** Recarrega a tela do zero (botão "Tentar de novo" de carregamento). */
  reload(): void;
  tick(nowMs: number): void;
  wake(): void;
  completeSet(): void;
  adjust(kind: "load" | "reps", deltaSteps: number): void;
  rest(action: RestAction): void;
  retry(): void;
  finishWorkout(): void;
  /** Espera as gravações e o envio em curso terminarem (testes e uso interno). */
  settle(): Promise<void>;
};

export const PROBLEM_LOAD_QUEUE = {
  title: "Não foi possível ler os treinos guardados neste aparelho.",
  body: "Nada foi apagado. Tente de novo.",
};
export const PROBLEM_LOAD_SCREEN = {
  title: "O progresso guardado deste treino não pôde ser lido.",
  body: "A fila continua guardada no aparelho. Tente de novo.",
};
export const PROBLEM_OFFLINE = {
  title: "Sem conexão para carregar o treino de hoje.",
  body: "Verifique a internet e tente de novo.",
};

export function lastTimeCacheKey(studentId: string): string {
  return `nodusfit.treino.ultima-vez.v1.${studentId}`;
}

const MAX_SYNC_ROUNDS = 5;

export function createWorkoutSessionEngine(
  deps: WorkoutEngineDeps,
): WorkoutSessionEngine {
  const { queueStorage, screenStorage } = deps;

  let studentId = "";
  let generation = 0;
  let sessionRef: SessionState | null = null;
  let committedRef: SessionState | null = null;
  let writeChain: Promise<void> = Promise.resolve();
  let syncing = false;
  let syncRequested = false;
  let activeSync: Promise<void> | null = null;
  let activeLoad: Promise<void> | null = null;
  let activeCleanup: Promise<unknown> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let activeRetry: Promise<void> | null = null;
  let resolveBusyWait: (() => void) | null = null;
  let busyUnsubscribe: (() => void) | null = null;
  /** Séries recusadas antes do "Tentar de novo": voltam a stuck com o code original se a rede falhar (12.0). */
  let pendingRestoreStuck: Map<string, string | null> | null = null;
  const listeners = new Set<() => void>();

  function finishBusyWait(): void {
    const resolve = resolveBusyWait;
    resolveBusyWait = null;
    activeRetry = null;
    resolve?.();
  }

  function cancelBusyRetry(): void {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (busyUnsubscribe) {
      busyUnsubscribe();
      busyUnsubscribe = null;
    }
    finishBusyWait();
  }

  function scheduleBusyRetry(gen: number): void {
    if (activeRetry || retryTimer || busyUnsubscribe) return;
    let resolveWait!: () => void;
    activeRetry = new Promise<void>((resolve) => {
      resolveWait = resolve;
    });
    resolveBusyWait = resolveWait;
    const attempt = () => {
      if (busyUnsubscribe) {
        busyUnsubscribe();
        busyUnsubscribe = null;
      }
      if (retryTimer !== null) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (isCurrent(gen) && syncRequested) {
        const latest = sessionRef;
        if (latest && studentId && queueBelongsTo(latest.queue, studentId)) {
          requestSync(latest.queue);
        }
      }
      finishBusyWait();
    };
    if (!isSyncInFlight()) {
      // a trava liberou entre a resposta busy e o agendamento: tenta no próximo tick
      retryTimer = setTimeout(attempt, 0);
      return;
    }
    busyUnsubscribe = onSyncIdle(attempt);
    if (!isSyncInFlight() && busyUnsubscribe) {
      // corrida: liberou antes de assinar o aviso
      busyUnsubscribe();
      busyUnsubscribe = null;
      retryTimer = setTimeout(attempt, 0);
    }
  }

  function startLoad(): void {
    const run = load();
    activeLoad = run;
    void run.finally(() => {
      if (activeLoad === run) activeLoad = null;
    });
  }

  let snapshot: WorkoutEngineSnapshot = {
    loadState: "loading",
    problem: null,
    session: null,
    savedProblems: false,
    sendStatus: "idle",
    saveFailed: false,
    syncing: false,
    now: deps.now(),
    repsWarning: false,
    cleanupFailed: false,
    unsavedSetNumber: null,
  };

  function computeUnsaved(): number | null {
    if (!snapshot.saveFailed) return null;
    const intended = sessionRef;
    const committed = committedRef;
    if (!intended || !committed) return null;
    const index = committed.screen.progress.currentExerciseIndex;
    const done = committed.screen.progress.exercises[index]?.doneSets ?? 0;
    const pendingDone = intended.screen.progress.exercises[index]?.doneSets ?? 0;
    return pendingDone === done + 1 ? pendingDone : null;
  }

  function refresh(patch: Partial<WorkoutEngineSnapshot> = {}): void {
    const next: WorkoutEngineSnapshot = { ...snapshot, ...patch };
    snapshot = next;
    snapshot = { ...next, unsavedSetNumber: computeUnsaved() };
    for (const listener of [...listeners]) listener();
  }

  const isCurrent = (gen: number): boolean => gen === generation;

  async function persistState(
    state: SessionState,
  ): Promise<"saved" | "screenFailed" | "notSaved" | "listUnreadable"> {
    const wroteQueue = await queueStorage.writeStoredQueue(state.queue);
    // lista de sessões ilegível: estado próprio (17.3), intocada e sem contar como guardada
    if (wroteQueue === "savedListUnreadable") return "listUnreadable";
    if (wroteQueue !== "saved") return "notSaved";
    const wroteScreen = await screenStorage.writeScreenText(
      state.queue.studentId,
      state.queue.sessionId,
      serializeScreen(state.screen),
    );
    // fila gravada e texto da tela falhou: a série já está na fila (não é "Não gravada");
    // a próxima gravação reescreve a tela
    return wroteScreen === "saved" ? "saved" : "screenFailed";
  }

  /**
   * Grava e, se ainda for o estado mais novo, publica como "gravado" (exibido).
   * Devolve `stale` quando já existe estado mais novo pedido ou o aluno mudou.
   */
  async function saveAndCommit(
    next: SessionState,
    gen: number,
  ): Promise<"saved" | "failed" | "stale"> {
    const saved = await persistState(next);
    if (!isCurrent(gen)) return "stale";
    if (saved === "notSaved" || saved === "listUnreadable") {
      refresh({ saveFailed: true });
      return "failed";
    }
    if (sessionRef !== next) return "stale";
    committedRef = next;
    refresh({ session: next });
    if (saved === "screenFailed") {
      const again = await screenStorage.writeScreenText(
        next.queue.studentId,
        next.queue.sessionId,
        serializeScreen(next.screen),
      );
      if (!isCurrent(gen)) return "stale";
      if (sessionRef !== next) return "stale";
      if (again !== "saved") {
        refresh({ saveFailed: true });
        return "failed";
      }
    }
    refresh({ saveFailed: false });
    return "saved";
  }

  /**
   * Grava o estado em sequência. Aceita o estado novo ou um atualizador que parte
   * sempre do estado mais novo (`sessionRef`) — ajuste e "Última vez" não partem de
   * um retrato velho (12.1.4).
   */
  function applyState(
    update: SessionState | ((current: SessionState) => SessionState),
  ): Promise<void> {
    const current = sessionRef;
    const next =
      typeof update === "function" ? (current ? update(current) : null) : update;
    if (!next) return writeChain;
    if (next === sessionRef) return writeChain;
    const gen = generation;
    sessionRef = next;
    writeChain = writeChain.then(async () => {
      const result = await saveAndCommit(next, gen);
      if (result === "saved" && sessionRef === next) {
        requestSync(next.queue);
      }
    });
    return writeChain;
  }

  async function handleFinished(
    finishedQueue: SessionQueue,
    gen: number,
  ): Promise<boolean> {
    if (!isCurrent(gen)) return false;
    const forgot = await queueStorage.forgetClosedSession(
      finishedQueue.studentId,
      finishedQueue.sessionId,
      { status: "none" },
    );
    let queueGone = forgot !== "notSaved";
    if (!queueGone) {
      // "Tentar de novo" depois de a fila já ter saído: ausente conta como limpo
      const check = await queueStorage.readStoredQueue(
        finishedQueue.studentId,
        finishedQueue.sessionId,
      );
      if (check.status === "empty") {
        queueGone = true;
      } else if (
        check.status === "ok" &&
        check.queue.closing &&
        check.queue.ops.every((op) => op.kind === "COMPLETE_SESSION")
      ) {
        // a gravação anterior do encerramento falhou: o que ficou guardado é só o
        // próprio COMPLETE_SESSION; conclui a saída pela mesma gravação do armazenamento
        const cleared = await queueStorage.writeStoredQueue(
          { ...check.queue, closing: true, ops: [] },
          null,
        );
        queueGone = cleared !== "notSaved";
      }
    }
    if (!isCurrent(gen)) return false;
    if (!queueGone) {
      refresh({ cleanupFailed: true });
      return false;
    }
    const removed = await screenStorage.removeScreenText(
      finishedQueue.studentId,
      finishedQueue.sessionId,
    );
    if (!isCurrent(gen)) return false;
    if (removed !== "saved") {
      refresh({ cleanupFailed: true });
      return false;
    }
    refresh({ cleanupFailed: false, saveFailed: false });
    deps.onFinished();
    return true;
  }

  const syncIo: SyncIo = {
    sendBatch: (batchId, operations) => deps.sendBatch(batchId, operations),
    readActiveSession: () => deps.readActiveSession(),
    newId: deps.newId,
    // `false` = não gravou (Adendo 16): a fila para, sem enviar nem adotar
    saveQueue: async (current, previousSessionId) => {
      const active = studentId;
      if (!active || !queueBelongsTo(current, active)) return false;
      const gen = generation;
      const result = await queueStorage.writeStoredQueue(
        current,
        previousSessionId ?? null,
      );
      if (!isCurrent(gen)) return false;
      // savedListUnreadable não é gravação completa: a série não conta como guardada
      if (result !== "saved") {
        refresh({ saveFailed: true });
        return false;
      }
      if (previousSessionId && previousSessionId !== current.sessionId) {
        // texto da tela acompanha a fila adotada (12.1.1)
        const read = await screenStorage.readScreenText(
          current.studentId,
          previousSessionId,
        );
        if (!isCurrent(gen)) return false;
        if (read.status === "ok") {
          const wrote = await screenStorage.writeScreenText(
            current.studentId,
            current.sessionId,
            read.text,
          );
          if (!isCurrent(gen)) return false;
          if (wrote === "saved") {
            await screenStorage.removeScreenText(current.studentId, previousSessionId);
          }
        }
      }
      return true;
    },
    readQueue: async (queueStudentId, sessionId) => {
      // troca de aluno no meio do envio: a fila relida não vale mais (12.1.4)
      const active = studentId;
      if (!active || queueStudentId !== active) return null;
      const read = await queueStorage.readStoredQueue(queueStudentId, sessionId);
      if (read.status !== "ok") return null;
      return queueBelongsTo(read.queue, active) ? read.queue : null;
    },
  };

  function requestSync(queue: SessionQueue | null): void {
    if (!queue) return;
    if (!studentId || !queueBelongsTo(queue, studentId)) return;
    // lote recusado não reenvia sozinho: só "Tentar de novo" (que limpa a recusa)
    if (queue.sendBlocked === "refused") return;
    if (!queue.ops.some((op) => op.state === "pending")) return;
    if (syncing) {
      syncRequested = true;
      return;
    }
    activeSync = runSync(queue);
  }

  async function runSync(firstQueue: SessionQueue): Promise<void> {
    syncing = true;
    refresh({ syncing: true });
    const gen = generation;
    let queue: SessionQueue | null = firstQueue;
    let rounds = 0;
    let busyOutcome = false;
    try {
      while (queue && rounds < MAX_SYNC_ROUNDS) {
        rounds += 1;
        const outcome = await syncQueue(queue, syncIo);
        if (!isCurrent(gen)) return;
        if (outcome.status === "busy") {
          busyOutcome = true;
          syncRequested = true;
          break;
        }
        if (outcome.status === "stopped") {
          // fila relida é de outro aluno, de outra sessão ou sumiu: nada a gravar
          syncRequested = false;
          break;
        }
        const latest = sessionRef;
        // 12.1.4: parar se a fila virou de outro aluno ou de outra sessão que não a
        // adotada neste envio (adoção muda o id da fila: 12.1.1)
        const sameSession =
          latest !== null &&
          (latest.queue.sessionId === outcome.queue.sessionId ||
            outcome.adoptedFrom.includes(latest.queue.sessionId));
        if (
          !latest ||
          latest.queue.studentId !== outcome.queue.studentId ||
          !sameSession
        ) {
          break;
        }
        const merged: SessionState = {
          ...latest,
          queue: mergeSyncedQueue(
            latest.queue,
            outcome.queue,
            outcome.removedOpIds,
            pendingRestoreStuck ? [...pendingRestoreStuck.keys()] : [],
          ),
        };
        sessionRef = merged;
        refresh({ sendStatus: outcome.lastSend });
        writeChain = writeChain.then(async () => {
          await saveAndCommit(merged, gen);
          if (sessionFinished(merged.queue) && isCurrent(gen)) {
            await handleFinished(merged.queue, gen);
          }
        });
        await writeChain;
        if (pendingRestoreStuck && sessionRef) {
          const restore = pendingRestoreStuck;
          const after = sessionRef;
          const attempted = new Set(outcome.attemptedOpIds);
          const remaining = new Map<string, string | null>();
          let changed = false;
          const ops = after.queue.ops.map((op) => {
            if (
              op.kind !== "ADD_SET" ||
              op.state !== "pending" ||
              !restore.has(op.opId)
            ) {
              return op;
            }
            if (outcome.lastSend === "retry" && attempted.has(op.opId)) {
              // "Tentar de novo" sem rede: só as efetivamente tentadas neste lote voltam a
              // stuck com o code ORIGINAL; operação que o servidor nunca recusou fica pending (12.0)
              changed = true;
              return {
                ...op,
                state: "stuck" as const,
                code: restore.get(op.opId) ?? null,
              };
            }
            if (outcome.lastSend === "retry") {
              // ainda não tentada (lote anterior terminou em retry antes dela sair):
              // segue pending e preserva a restauração para o próximo envio
              remaining.set(op.opId, restore.get(op.opId) ?? null);
            }
            return op;
          });
          pendingRestoreStuck = remaining.size > 0 ? remaining : null;
          if (changed) {
            const restored: SessionState = { ...after, queue: { ...after.queue, ops } };
            sessionRef = restored;
            writeChain = writeChain.then(async () => {
              await saveAndCommit(restored, gen);
            });
            await writeChain;
          }
        } else if (pendingRestoreStuck) {
          pendingRestoreStuck = null;
        }
        if (sessionFinished(merged.queue)) break;
        if (!syncRequested) break;
        syncRequested = false;
        const after = sessionRef;
        queue =
          after && studentId && queueBelongsTo(after.queue, studentId)
            ? after.queue
            : null;
        if (
          queue &&
          (queue.sendBlocked === "refused" ||
            !queue.ops.some((op) => op.state === "pending"))
        ) {
          break;
        }
      }
    } finally {
      syncing = false;
      activeSync = null;
      if (isCurrent(gen)) refresh({ syncing: false });
      if (busyOutcome && syncRequested) {
        // envio em busy: mantém o pedido e retoma quando o sync em curso liberar a trava
        if (isCurrent(gen)) scheduleBusyRetry(gen);
        else syncRequested = false;
      } else if (syncRequested) {
        syncRequested = false;
        const latest = sessionRef;
        if (
          isCurrent(gen) &&
          latest &&
          studentId &&
          queueBelongsTo(latest.queue, studentId)
        ) {
          requestSync(latest.queue);
        }
      } else {
        syncRequested = false;
      }
    }
  }

  async function enrichLastTime(
    sessionId: string,
    plan: WorkoutPlan,
    gen: number,
  ): Promise<void> {
    const cache: LastTimeCache | null = await loadLastTimeEntries({
      sourceExerciseIds: plan.exercises.map((exercise) => exercise.sourceExerciseId),
      io: deps.lastTimeIo,
      now: deps.now(),
    });
    if (!cache || !isCurrent(gen)) return;
    try {
      await screenStorage.writeText(
        lastTimeCacheKey(studentId),
        serializeLastTimeCache(cache),
      );
    } catch {
      // guardar o cache é melhor-esforço
    }
    if (!isCurrent(gen)) return;
    await applyState((current) => {
      if (current.queue.sessionId !== sessionId) return current;
      const exercises = current.screen.plan.exercises.map((exercise) => {
        const entry = cache.entries[exercise.sourceExerciseId];
        if (!entry) return exercise;
        return { ...exercise, lastTime: entry.line, lastPerform: entry.perform };
      });
      return {
        ...current,
        screen: { ...current.screen, plan: { ...current.screen.plan, exercises } },
      };
    });
  }

  async function load(): Promise<void> {
    const gen = generation;
    const activeStudent = studentId;
    if (!activeStudent) return;
    refresh({ loadState: "loading", problem: null, session: null, repsWarning: false });

    const listing = await queueStorage.listStoredQueues(activeStudent);
    if (!isCurrent(gen)) return;
    if (listing.listStatus === "invalid" || listing.listStatus === "failed") {
      refresh({ problem: PROBLEM_LOAD_QUEUE, loadState: "problem" });
      return;
    }
    refresh({ savedProblems: listing.problems.length > 0 });
    // 12.3.2: só abre fila que é do aluno atual
    const restored = pickStoredQueue(
      listing.queues.filter((queue) => queueBelongsTo(queue, activeStudent)),
    );
    if (restored) {
      const screenText = await screenStorage.readScreenText(
        activeStudent,
        restored.sessionId,
      );
      if (!isCurrent(gen)) return;
      const screen =
        screenText.status === "ok" ? parseStoredScreen(screenText.text) : null;
      if (!screen || screen.plan.exercises.length === 0) {
        refresh({ problem: PROBLEM_LOAD_SCREEN, loadState: "problem" });
        return;
      }
      const current: SessionState = { queue: restored, screen };
      sessionRef = current;
      committedRef = current;
      const timestamp = deps.now();
      refresh({
        session: current,
        loadState: "screen",
        now: timestamp,
        sendStatus: restored.sendBlocked === "refused" ? "refused" : "idle",
      });
      const ticked = restTransition(current, "tick", timestamp);
      if (ticked !== current) await applyState(ticked);
      requestSync(sessionRef?.queue ?? restored);
      return;
    }

    let today: LoadTodayResult;
    try {
      today = await deps.loadToday();
    } catch {
      today = { status: "failed" };
    }
    if (!isCurrent(gen)) return;
    if (today.status === "failed") {
      refresh({ problem: PROBLEM_OFFLINE, loadState: "problem" });
      return;
    }
    if (today.status === "none" || today.today.plan.exercises.length === 0) {
      refresh({ loadState: "no-workout" });
      return;
    }
    const { assignmentId, planItemId, scheduledDate } = today.today;
    const plan: WorkoutPlan = {
      name: today.today.plan.name,
      exercises: today.today.plan.exercises.map((exercise) => ({
        ...exercise,
        lastTime: exercise.lastTime ?? null,
      })),
    };
    const startedAt = deps.now();
    let cached: LastTimeCache | null = null;
    try {
      cached = parseLastTimeCache(
        await screenStorage.readText(lastTimeCacheKey(activeStudent)),
      );
    } catch {
      cached = null;
    }
    if (!isCurrent(gen)) return;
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
      studentId: activeStudent,
      sessionId: deps.newId(),
      opId: deps.newId(),
      assignmentId,
      planItemId,
      scheduledDate,
      plan,
      now: startedAt,
    });
    refresh({ now: startedAt });
    await applyState(fresh);
    if (!isCurrent(gen)) return;
    refresh({ loadState: snapshot.session ? "screen" : "problem", problem: null });
    if (needLastTime && snapshot.session) {
      void enrichLastTime(fresh.queue.sessionId, plan, gen);
    }
  }

  function setStudent(next: string): void {
    if (next === studentId) return;
    const gen = generation + 1;
    generation = gen;
    studentId = next;
    sessionRef = null;
    committedRef = null;
    syncRequested = false;
    pendingRestoreStuck = null;
    cancelBusyRetry();
    refresh({
      loadState: "loading",
      problem: null,
      session: null,
      savedProblems: false,
      sendStatus: "idle",
      saveFailed: false,
      repsWarning: false,
      cleanupFailed: false,
      now: deps.now(),
    });
    if (next) startLoad();
  }

  function reload(): void {
    if (!studentId) return;
    const gen = generation + 1;
    generation = gen;
    sessionRef = null;
    committedRef = null;
    pendingRestoreStuck = null;
    cancelBusyRetry();
    refresh({
      loadState: "loading",
      problem: null,
      session: null,
      savedProblems: false,
      sendStatus: "idle",
      saveFailed: false,
      repsWarning: false,
      cleanupFailed: false,
      now: deps.now(),
    });
    startLoad();
  }

  function tick(nowMs: number): void {
    const current = sessionRef;
    refresh({ now: nowMs });
    if (current && current.screen.progress.rest !== null) {
      const next = restTransition(current, "tick", nowMs);
      if (next !== current) void applyState(next);
    }
  }

  function wake(): void {
    if (!studentId) return;
    const timestamp = deps.now();
    const current = sessionRef;
    refresh({ now: timestamp });
    if (current) {
      if (current.screen.progress.rest !== null) {
        const next = restTransition(current, "tick", timestamp);
        if (next !== current) void applyState(next);
      }
      requestSync(sessionRef?.queue ?? current.queue);
    }
  }

  function completeSet(): void {
    const current = sessionRef;
    if (!current) return;
    if (missingReps(current)) {
      refresh({ repsWarning: true });
      return;
    }
    const timestamp = deps.now();
    refresh({ repsWarning: false, now: timestamp });
    const next = completeCurrentSet(current, { now: timestamp, newId: deps.newId });
    if (next !== current) void applyState(next);
  }

  function adjust(kind: "load" | "reps", deltaSteps: number): void {
    const intended = sessionRef;
    if (!intended) return;
    const committed = committedRef;
    if (snapshot.saveFailed && committed && committed !== intended) {
      // a tela mostra o estado gravado: o ajuste é da série concluída que não gravou
      const nextCommitted = adjustDraft(committed, kind, deltaSteps);
      if (nextCommitted === committed) return;
      const values = currentSetValues(nextCommitted.screen);
      if (!values) return;
      committedRef = nextCommitted;
      sessionRef = adjustUnsavedSet(intended, committed.screen, values.values);
      refresh({ session: nextCommitted });
      return;
    }
    const next = adjustDraft(intended, kind, deltaSteps);
    if (next !== intended) void applyState(next);
  }

  function rest(action: RestAction): void {
    const current = sessionRef;
    if (!current) return;
    const timestamp = deps.now();
    refresh({ now: timestamp });
    const next = restTransition(current, action, timestamp);
    if (next !== current) void applyState(next);
  }

  function retry(): void {
    const current = sessionRef;
    if (!current) return;
    if (snapshot.cleanupFailed && sessionFinished(current.queue)) {
      const cleanup = handleFinished(current.queue, generation);
      activeCleanup = cleanup;
      void cleanup.finally(() => {
        if (activeCleanup === cleanup) activeCleanup = null;
      });
      return;
    }
    if (snapshot.saveFailed) {
      // repete a gravação do estado atual (MESMA fila, mesmo opId e SetLogId)
      const gen = generation;
      writeChain = writeChain.then(async () => {
        const result = await saveAndCommit(current, gen);
        if (result === "saved" && sessionRef === current) requestSync(current.queue);
      });
      return;
    }
    const rejectedBefore = new Map<string, string | null>();
    for (const op of current.queue.ops) {
      if (op.kind === "ADD_SET" && op.state === "stuck") {
        rejectedBefore.set(op.opId, op.code);
      }
    }
    const retried = retrySession(current);
    if (retried === current) {
      requestSync(current.queue);
      return;
    }
    if (rejectedBefore.size > 0) pendingRestoreStuck = rejectedBefore;
    void applyState(retried);
  }

  function finishWorkout(): void {
    void (async () => {
      const current = sessionRef;
      if (!current || current.queue.closing) return;
      const missing =
        !allSetsDone(current.screen.progress) || !current.screen.progress.finished;
      if (missing && !(await deps.confirm("missing-sets"))) return;
      const afterMissing = sessionRef;
      if (!afterMissing || afterMissing.queue.closing) return;
      let allowStuck = false;
      if (hasStuck(afterMissing.queue)) {
        if (!(await deps.confirm("stuck-set"))) return;
        allowStuck = true;
      }
      const latest = sessionRef;
      if (!latest || latest.queue.closing) return;
      const result = endWorkout(latest, {
        now: deps.now(),
        newId: deps.newId,
        confirm: allowStuck,
      });
      if (result.state !== latest) await applyState(result.state);
    })();
  }

  async function settle(): Promise<void> {
    for (let guard = 0; guard < 50; guard += 1) {
      if (activeLoad) await activeLoad.catch(() => undefined);
      if (activeCleanup) await activeCleanup.catch(() => undefined);
      await writeChain;
      if (activeRetry) await activeRetry;
      if (activeSync) await activeSync.catch(() => undefined);
      await Promise.resolve();
      await Promise.resolve();
      if (!activeLoad && !activeCleanup && !activeRetry && !activeSync && !syncing) {
        const pending = writeChain;
        await pending;
        if (
          !activeLoad &&
          !activeCleanup &&
          !activeRetry &&
          !activeSync &&
          !syncing &&
          pending === writeChain
        ) {
          break;
        }
      }
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setStudent,
    reload,
    tick,
    wake,
    completeSet,
    adjust,
    rest,
    retry,
    finishWorkout,
    settle,
  };
}
