"use client";

import { IconBarbell } from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  classifyStudentTodayError,
  isAbortError,
  loadStudentToday,
  localCalendarDate,
  type StudentTodayErrorKind,
  type StudentTodayLoaded,
} from "@/features/student/student-home-api";
import {
  formatStudentDate,
  formatTodayLabel,
  getStudentPlanPresentation,
  isoWeekdayFromCalendarDate,
} from "@/features/student/student-home-presentation";
import { listStoredQueuesForStudent } from "@/features/student/workout-session/mock-student-workout";
import {
  fetchActiveSession,
  sendSyncBatch,
} from "@/features/student/workout-session/workout-session-api";
import {
  parseStoredScreen,
  stuckSetNotices,
} from "@/features/student/workout-session/workout-session-controller";
import { newUuidV4 } from "@/features/student/workout-session/workout-session-ids";
import {
  queueBelongsTo,
  retryStuck,
  syncQueue,
} from "@/features/student/workout-session/workout-session-queue";
import {
  readScreenText,
  removeScreenText,
  type TextStore,
  writeScreenText,
} from "@/features/student/workout-session/workout-session-screen-store";
import {
  forgetClosedSession,
  type KeyValueStore,
  readStoredQueue,
  writeStoredQueue,
} from "@/features/student/workout-session/workout-session-storage";
import type { StudentAccountIdentity } from "./student-account-menu";
import { StudentAccountMenu } from "./student-account-menu";
import {
  StudentEmptyState,
  StudentErrorCard,
  StudentLoadingCard,
  StudentSectionTitle,
  StudentStatusBadge,
  StudentUnavailablePanel,
} from "./student-ui";
import { StudentTodayWorkout, StudentWorkoutWeekCard } from "./student-workout-cards";

type LoadState =
  | { status: "loading" }
  | { status: "ready"; data: StudentTodayLoaded }
  | { status: "error"; kind: StudentTodayErrorKind };

interface LocalToday {
  date: string;
  weekday: number;
}

function todayStorage(): KeyValueStore | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return {
      getItem: (key) => window.localStorage.getItem(key),
      setItem: (key, value) => window.localStorage.setItem(key, value),
      removeItem: (key) => window.localStorage.removeItem(key),
    };
  } catch {
    return null;
  }
}

const hojeTextStore: TextStore = {
  get: async (key) => window.localStorage.getItem(key),
  set: async (key, value) => window.localStorage.setItem(key, value),
  remove: async (key) => window.localStorage.removeItem(key),
};

function dismissedNoticesKey(studentId: string): string {
  return `nodusfit.treino.aviso-entendido.v1.${studentId}`;
}

function readDismissed(studentId: string): string[] {
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(dismissedNoticesKey(studentId)) ?? "[]",
    );
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

function newOperationId(): string {
  return newUuidV4();
}

/** Série recusada que sobrou de um treino encerrado (aviso da aba Hoje, Adendo 11.1.1). */
export type RejectedNotice = { sessionId: string; opId: string; text: string };

/** Botão principal da aba Hoje: "Continuar treino" com fila guardada; "Começar treino" com treino do dia. */
export function StudentWorkoutAction({ continueSession }: { continueSession: boolean }) {
  const router = useRouter();
  return (
    <Button
      className="student-workout-action"
      onClick={() => router.push("/student/workout")}
      type="button"
    >
      {continueSession ? "Continuar treino" : "Começar treino"}
    </Button>
  );
}

/** Tela Hoje do Aluno: API decide o plano atual; detalhe/prescrição pelo assignmentId. */
export function StudentTodayClient({
  identity,
  studentId,
}: {
  identity: StudentAccountIdentity;
  studentId?: string;
}) {
  const [today, setToday] = useState<LocalToday | null>(null);
  const [loadState, setLoadState] = useState<LoadState>({ status: "loading" });
  const [openSession, setOpenSession] = useState(false);
  const [rejected, setRejected] = useState<RejectedNotice[]>([]);
  const requestRef = useRef<AbortController | null>(null);
  const loadedDateRef = useRef<string | null>(null);
  const studentIdRef = useRef(studentId);
  studentIdRef.current = studentId;
  // a tela saiu (conta fechada, desmontagem): nada em curso pode enviar depois (17.1)
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const isCurrentStudent = useCallback(
    (id: string) => mountedRef.current && studentIdRef.current === id,
    [],
  );
  const refreshSeqRef = useRef(0);

  // "Continuar treino": fila guardada deste aluno, mesmo sem internet (só o aparelho).
  // Também recolhe as séries recusadas que sobraram de treino encerrado (aviso).
  const refreshOpenSession = useCallback(() => {
    const store = todayStorage();
    if (!studentId || !store) {
      setOpenSession(false);
      setRejected([]);
      return;
    }
    const seq = refreshSeqRef.current + 1;
    refreshSeqRef.current = seq;
    // resposta atrasada de outro aluno (ou de uma leitura já superada) não aparece (12.3.3)
    const stale = () =>
      studentIdRef.current !== studentId || refreshSeqRef.current !== seq;
    void listStoredQueuesForStudent(store, studentId, identity.email).then(
      async (listing) => {
        if (stale()) return;
        const existingOpIds = new Set(
          listing.queues.flatMap((queue) => queue.ops.map((op) => op.opId)),
        );
        const storedDismissed = readDismissed(studentId);
        const dismissed = storedDismissed.filter((id) => existingOpIds.has(id));
        if (dismissed.length !== storedDismissed.length) {
          try {
            window.localStorage.setItem(
              dismissedNoticesKey(studentId),
              JSON.stringify(dismissed),
            );
          } catch {
            // só não limpa a lista guardada
          }
        }
        const notices: RejectedNotice[] = [];
        for (const queue of listing.queues) {
          const hasStuck = queue.ops.some(
            (op) => op.kind === "ADD_SET" && op.state === "stuck",
          );
          if (!queue.closing || !hasStuck) continue;
          const screenRead = await readScreenText(
            hojeTextStore,
            studentId,
            queue.sessionId,
          );
          if (stale()) return;
          const screen =
            screenRead.status === "ok" ? parseStoredScreen(screenRead.text) : null;
          for (const notice of stuckSetNotices(
            queue,
            (id) =>
              screen?.plan.exercises.find((ex) => ex.templateExerciseId === id)?.name ??
              null,
          )) {
            if (dismissed.includes(notice.opId)) continue;
            notices.push({
              sessionId: queue.sessionId,
              opId: notice.opId,
              text: notice.text,
            });
          }
        }
        if (stale()) return;
        setOpenSession(listing.queues.some((queue) => !queue.closing));
        setRejected(notices);
      },
      () => {
        if (stale()) return;
        setOpenSession(false);
        setRejected([]);
      },
    );
  }, [identity.email, studentId]);

  const dismissNotice = useCallback(
    (opId: string) => {
      if (!studentId) return;
      try {
        const ids = [...new Set([...readDismissed(studentId), opId])];
        window.localStorage.setItem(dismissedNoticesKey(studentId), JSON.stringify(ids));
      } catch {
        // só esconde nesta sessão
      }
      setRejected((list) => list.filter((notice) => notice.opId !== opId));
    },
    [studentId],
  );

  const retryingRef = useRef<Set<string>>(new Set());
  const retryRejected = useCallback(
    async (sessionId: string) => {
      const store = todayStorage();
      if (!studentId || !store || retryingRef.current.has(sessionId)) return;
      retryingRef.current.add(sessionId);
      let currentSessionId = sessionId;
      // só volta para stuck, com o code ORIGINAL, quem já estava recusado antes;
      // operação que o servidor nunca recusou fica pending (erro de rede nunca vira stuck)
      const rejectedBefore = new Map<string, string | null>();
      // devolve a stuck, com o code ORIGINAL, só as recusadas que ainda estão pending na fila mais recente
      const restoreRefused = async () => {
        if (rejectedBefore.size === 0) return;
        const fresh = await readStoredQueue(store, studentId, currentSessionId);
        if (fresh.status !== "ok" || !queueBelongsTo(fresh.queue, studentId)) return;
        const ops = fresh.queue.ops.map((op) =>
          op.kind === "ADD_SET" && op.state === "pending" && rejectedBefore.has(op.opId)
            ? {
                ...op,
                state: "stuck" as const,
                code: rejectedBefore.get(op.opId) ?? op.code,
              }
            : op,
        );
        if (ops.every((op, i) => op === fresh.queue.ops[i])) return;
        await writeStoredQueue(store, { ...fresh.queue, ops });
      };
      try {
        const read = await readStoredQueue(store, studentId, sessionId);
        // o aluno pode ter trocado enquanto lia: nada é enviado com a sessão de outro aluno
        if (!isCurrentStudent(studentId)) return;
        if (read.status !== "ok" || !queueBelongsTo(read.queue, studentId)) return;
        for (const op of read.queue.ops) {
          if (op.kind === "ADD_SET" && op.state === "stuck") {
            rejectedBefore.set(op.opId, op.code);
          }
        }
        const retried = retryStuck(read.queue);
        if ((await writeStoredQueue(store, retried)) === "notSaved") return;
        // a autenticação atual é a do aluno ativo: se ele trocou, nada sai com outro login
        const stillCurrent = () => {
          if (!isCurrentStudent(studentId)) {
            throw new Error("aluno trocou durante o Tentar de novo");
          }
        };
        const outcome = await syncQueue(retried, {
          sendBatch: (batchId, operations) => {
            stillCurrent();
            return sendSyncBatch(batchId, operations, identity.email);
          },
          readActiveSession: () => {
            stillCurrent();
            return fetchActiveSession(identity.email);
          },
          newId: newOperationId,
          saveQueue: async (current, previousSessionId) => {
            const adopting = Boolean(
              previousSessionId && previousSessionId !== current.sessionId,
            );
            if (!adopting) {
              return (
                (await writeStoredQueue(store, current, previousSessionId)) === "saved"
              );
            }
            // adoção fail-closed: copia o texto ANTES de gravar a fila no id novo; se a
            // leitura falhar (inválida/falha) ou a gravação não salvar, não avança em silêncio
            const oldSessionId = previousSessionId as string;
            const screenRead = await readScreenText(
              hojeTextStore,
              current.studentId,
              oldSessionId,
            );
            if (screenRead.status === "invalid" || screenRead.status === "failed") {
              return false;
            }
            const textToMove = screenRead.status === "ok" ? screenRead.text : null;
            if (textToMove !== null) {
              const moved = await writeScreenText(
                hojeTextStore,
                current.studentId,
                current.sessionId,
                textToMove,
              );
              if (moved !== "saved") return false;
            }
            const wroteQueue = await writeStoredQueue(store, current, oldSessionId);
            if (wroteQueue !== "saved") {
              if (textToMove !== null) {
                await removeScreenText(
                  hojeTextStore,
                  current.studentId,
                  current.sessionId,
                );
              }
              return false;
            }
            if (textToMove !== null) {
              await removeScreenText(hojeTextStore, current.studentId, oldSessionId);
            }
            currentSessionId = current.sessionId;
            return true;
          },
          readQueue: async (queueStudentId, queueSessionId) => {
            if (queueStudentId !== studentId) return null;
            const fresh = await readStoredQueue(store, studentId, queueSessionId);
            return fresh.status === "ok" ? fresh.queue : null;
          },
        });
        if (outcome.status !== "synced") {
          await restoreRefused();
          return;
        }
        let next = outcome.queue;
        if (next.ops.length > 0) {
          next = {
            ...next,
            ops: next.ops.map((op) =>
              op.kind === "ADD_SET" &&
              op.state === "pending" &&
              rejectedBefore.has(op.opId)
                ? {
                    ...op,
                    state: "stuck" as const,
                    code: rejectedBefore.get(op.opId) ?? op.code,
                  }
                : op,
            ),
          };
        }
        if ((await writeStoredQueue(store, next)) === "notSaved") {
          await restoreRefused();
          return;
        }
        currentSessionId = next.sessionId;
        if (next.closing && next.ops.length === 0) {
          await forgetClosedSession(store, studentId, currentSessionId, {
            status: "none",
          });
          await removeScreenText(hojeTextStore, studentId, currentSessionId);
        }
      } catch {
        // falhou no meio: o aviso continua; a próxima tentativa tenta de novo
        await restoreRefused().catch(() => undefined);
      } finally {
        retryingRef.current.delete(sessionId);
        refreshOpenSession();
      }
    },
    [identity.email, refreshOpenSession, studentId, isCurrentStudent],
  );

  const loadToday = useCallback(() => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const localDate = localCalendarDate();
    loadedDateRef.current = localDate;
    setToday({ date: localDate, weekday: isoWeekdayFromCalendarDate(localDate) });
    setLoadState({ status: "loading" });
    loadStudentToday(localDate, controller.signal, identity.email).then(
      (data) => {
        if (!controller.signal.aborted) setLoadState({ status: "ready", data });
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setLoadState({ status: "error", kind: classifyStudentTodayError(error) });
      },
    );
  }, [identity.email]);

  useEffect(() => {
    refreshOpenSession();
  }, [refreshOpenSession]);

  useEffect(() => {
    const media =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(min-width: 1024px)")
        : null;
    function syncViewport() {
      if (media?.matches) {
        // Desktop (≥lg): quem manda é a tela anterior (StudentDesktopHome); não busca dados.
        // Zera a data carregada: a busca pendente foi abortada e não pode deixar a tela presa.
        requestRef.current?.abort();
        requestRef.current = null;
        loadedDateRef.current = null;
        return;
      }
      const localDate = localCalendarDate();
      if (loadedDateRef.current === null || loadedDateRef.current !== localDate) {
        loadToday();
      }
    }
    syncViewport();
    media?.addEventListener?.("change", syncViewport);
    return () => {
      media?.removeEventListener?.("change", syncViewport);
      // StrictMode/desmontagem: zera a ref para o próximo mount (ou retorno ao móvel) recarregar.
      requestRef.current?.abort();
      requestRef.current = null;
      loadedDateRef.current = null;
    };
  }, [loadToday]);

  const refreshIfDateChanged = useCallback(() => {
    if (
      typeof window.matchMedia === "function" &&
      window.matchMedia("(min-width: 1024px)").matches
    ) {
      // Desktop (≥lg): quem manda é a tela anterior (StudentDesktopHome).
      return;
    }
    const loadedDate = loadedDateRef.current;
    if (loadedDate !== null && localCalendarDate() !== loadedDate) loadToday();
  }, [loadToday]);

  // PWA aberto de um dia para o outro: ao voltar para o app, recarrega se a data local mudou.
  useEffect(() => {
    function onVisibilityChange() {
      if (document.visibilityState !== "visible") return;
      refreshIfDateChanged();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [refreshIfDateChanged]);

  // App aberto e visível na virada do dia (sem visibilitychange): timer leve para a
  // próxima meia-noite local; cancela no unmount e reprograma para o dia seguinte.
  useEffect(() => {
    let timer: number | null = null;
    function scheduleNextMidnight() {
      if (timer !== null) window.clearTimeout(timer);
      const now = new Date();
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0,
        0,
        0,
        250,
      );
      const delay = Math.max(0, nextMidnight.getTime() - now.getTime());
      timer = window.setTimeout(() => {
        timer = null;
        refreshIfDateChanged();
        scheduleNextMidnight();
      }, delay);
    }
    scheduleNextMidnight();
    return () => {
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [refreshIfDateChanged]);

  const retry = loadToday;

  const loadedPlan =
    loadState.status === "ready" && loadState.data.kind === "plan"
      ? loadState.data.assignment.planVersion.name
      : null;
  const planTitle = loadedPlan || "Meu treino";
  const todayLabel =
    loadState.status === "ready"
      ? formatTodayLabel(loadState.data.home.referenceDate, loadState.data.home.weekday)
      : today
        ? formatTodayLabel(today.date, today.weekday)
        : undefined;

  return (
    <>
      <header className="student-header">
        <div className="student-header-main">
          <p className="student-eyebrow">Treino de hoje</p>
          <h1 className="student-display-title">{planTitle}</h1>
        </div>
        <span className="student-role-badge">ALUNO</span>
        <StudentAccountMenu identity={identity} />
      </header>

      <div className="student-subrow">
        <p className="student-name">{identity.name}</p>
        <button
          aria-label="Atualizar treinos"
          className="student-refresh"
          onClick={retry}
          type="button"
        >
          Atualizar
        </button>
      </div>

      {loadState.status === "loading" ? (
        <StudentLoadingCard todayLabel={todayLabel} />
      ) : null}

      {loadState.status === "error" ? (
        <>
          <StudentErrorCard kind={loadState.kind} onRetry={retry} />
          {openSession ? <StudentWorkoutAction continueSession /> : null}
        </>
      ) : null}

      {loadState.status === "ready" ? (
        <ReadyToday
          data={loadState.data}
          onRetry={retry}
          openSession={openSession}
          todayLabel={todayLabel}
        />
      ) : null}

      {rejected.map((notice) => (
        <div className="ws-notice ws-notice-danger" key={notice.opId} role="alert">
          <p className="ws-notice-title">Série não aceita pelo servidor</p>
          <p className="ws-notice-body">{notice.text}</p>
          <div className="ws-notice-actions">
            <button
              className="ws-notice-action"
              onClick={() => void retryRejected(notice.sessionId)}
              type="button"
            >
              Tentar de novo
            </button>
            <button
              className="ws-notice-action"
              onClick={() => dismissNotice(notice.opId)}
              type="button"
            >
              Entendi
            </button>
          </div>
        </div>
      ))}
    </>
  );
}

function ReadyToday({
  data,
  onRetry,
  openSession,
  todayLabel,
}: {
  data: StudentTodayLoaded;
  onRetry: () => void;
  openSession: boolean;
  todayLabel?: string;
}) {
  if (data.kind === "empty") {
    return (
      <>
        <div className="student-card">
          <div className="student-card-row">
            <StudentSectionTitle>Treino de hoje</StudentSectionTitle>
            {todayLabel ? <span className="student-card-date">{todayLabel}</span> : null}
          </div>
          <StudentEmptyState
            description="Quando seu personal publicar e atribuir um plano, ele aparecerá aqui."
            icon={<IconBarbell aria-hidden="true" size={28} stroke={2} />}
            title="Nenhum treino atribuído"
          />
        </div>
        <StudentUnavailablePanel
          description="Esta função ainda não está disponível no aplicativo."
          title="Histórico e progresso ainda não disponíveis"
        />
      </>
    );
  }

  const { assignment, home } = data;
  const presentation = getStudentPlanPresentation(home);
  if (!presentation) {
    return <StudentErrorCard kind="unknown" onRetry={onRetry} />;
  }

  const planVersion = assignment.planVersion;
  const workouts = [...planVersion.workouts].sort(
    (left, right) => left.position - right.position,
  );
  const todaySummary = home.todayWorkout;
  // WORKOUT_AVAILABLE sem o treino de hoje é resposta incoerente: erro com retry,
  // nunca um cartão "Ativo" sem sessão nem a mensagem de dia de descanso.
  if (home.state === "WORKOUT_AVAILABLE" && !todaySummary) {
    return <StudentErrorCard kind="unknown" onRetry={onRetry} />;
  }
  const todayDetail = todaySummary
    ? (workouts.find((workout) => workout.id === todaySummary.planWorkoutId) ?? null)
    : null;
  const todayBlocks =
    todayDetail?.workoutTemplateVersion.blocks ?? todaySummary?.blocks ?? [];
  const exerciseCount = todayBlocks.reduce(
    (total, block) => total + block.exercises.length,
    0,
  );

  return (
    <>
      <div className="student-card" data-testid="student-plan-card">
        <div className="student-card-row">
          <StudentSectionTitle>Treino de hoje</StudentSectionTitle>
          {todayLabel ? <span className="student-card-date">{todayLabel}</span> : null}
        </div>

        <div className="student-plan-status-row">
          <StudentStatusBadge
            label={presentation.statusLabel}
            tone={presentation.tone === "current" ? "success" : "info"}
          />
          <span className="student-plan-date">{presentation.dateText}</span>
        </div>

        <div className="student-plan-heading">
          <h2 className="student-plan-name">{planVersion.name}</h2>
          <p className="student-plan-meta">
            Versão {planVersion.versionNumber} ·{" "}
            {assignment.endsOn
              ? `até ${formatStudentDate(assignment.endsOn)}`
              : "sem data de término"}
          </p>
        </div>

        {home.state === "WORKOUT_AVAILABLE" && todaySummary ? (
          <StudentTodayWorkout
            blockCount={todayBlocks.length}
            exerciseCount={exerciseCount}
            label={todayDetail?.label ?? todaySummary.label}
            name={todayDetail?.workoutTemplateVersion.name ?? todaySummary.name}
            weekday={todaySummary.weekday}
          />
        ) : null}

        {home.state === "REST_DAY" ? (
          <p className="student-rest-text">
            Hoje não há sessão neste plano. Confira os outros dias abaixo.
          </p>
        ) : null}

        {home.state === "WORKOUT_AVAILABLE" && todaySummary ? (
          <StudentWorkoutAction continueSession={openSession} />
        ) : null}
      </div>

      <section aria-label="Semana do plano" className="student-week">
        <StudentSectionTitle as="h2">Semana do plano</StudentSectionTitle>
        {workouts.map((workout) => (
          <StudentWorkoutWeekCard
            isToday={presentation.tone === "current" && workout.weekday === home.weekday}
            key={workout.id}
            workout={workout}
          />
        ))}
      </section>

      <StudentUnavailablePanel
        description="Esta função ainda não está disponível no aplicativo."
        title="Histórico e progresso ainda não disponíveis"
      />
    </>
  );
}
