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
import {
  type KeyValueStore,
  listStoredQueues,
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
  const requestRef = useRef<AbortController | null>(null);
  const loadedDateRef = useRef<string | null>(null);

  // "Continuar treino": fila guardada deste aluno, mesmo sem internet (só o aparelho).
  const refreshOpenSession = useCallback(() => {
    const store = todayStorage();
    if (!studentId || !store) {
      setOpenSession(false);
      return;
    }
    void listStoredQueues(store, studentId).then(
      (listing) => {
        setOpenSession(listing.queues.some((queue) => !queue.closing));
      },
      () => setOpenSession(false),
    );
  }, [studentId]);

  const loadToday = useCallback(() => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const localDate = localCalendarDate();
    loadedDateRef.current = localDate;
    setToday({ date: localDate, weekday: isoWeekdayFromCalendarDate(localDate) });
    setLoadState({ status: "loading" });
    loadStudentToday(localDate, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setLoadState({ status: "ready", data });
      },
      (error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setLoadState({ status: "error", kind: classifyStudentTodayError(error) });
      },
    );
  }, []);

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
