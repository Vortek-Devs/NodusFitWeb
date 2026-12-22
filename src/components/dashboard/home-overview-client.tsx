"use client";

import {
  IconBarbell,
  IconCalendar,
  IconChevronRight,
  IconMail,
  IconUserCheck,
  IconUsers,
  IconUserX,
} from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ComponentType, type ReactNode, useRef } from "react";
import { OnboardingSteps } from "@/components/dashboard/onboarding-steps";
import { StudentStatusBadge } from "@/components/students/student-status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DEFAULT_EXERCISE_FILTERS } from "@/features/exercises/exercise-query-keys";
import { exerciseListQueryOptions } from "@/features/exercises/exercises-api";
import { personalOverviewQueryOptions } from "@/features/personal-overview/personal-overview-api";
import { DEFAULT_PERSONAL_OVERVIEW_LIMITS } from "@/features/personal-overview/personal-overview-query-keys";
import { formatNodusDate } from "@/features/students/format-student-date";
import { useMountEffect } from "@/hooks/use-mount-effect";
import { NodusApiError } from "@/lib/api/nodus-api-client";

interface IconProps {
  "aria-hidden"?: boolean | "true" | "false";
  className?: string;
  size?: number;
  stroke?: number;
}

const quickActions = [
  {
    description: "Encontre movimentos por modalidade e grupo muscular.",
    href: "/personal/exercises",
    label: "Explorar exercícios",
    number: "01",
  },
  {
    description: "Adicione um movimento ao catálogo do seu espaço.",
    href: "/personal/exercises/new",
    label: "Cadastrar exercício",
    number: "02",
  },
];

export function HomeOverviewClient() {
  const overviewQuery = useQuery(
    personalOverviewQueryOptions(DEFAULT_PERSONAL_OVERVIEW_LIMITS),
  );
  const exercisesQuery = useQuery(exerciseListQueryOptions(DEFAULT_EXERCISE_FILTERS));
  const overview = overviewQuery.data;
  const hasOverview = overview !== undefined;
  const refreshing = overviewQuery.isFetching;
  const refreshFailed = overviewQuery.isError && hasOverview && !refreshing;

  if (overviewQuery.isError && !hasOverview) {
    const error =
      overviewQuery.error instanceof Error
        ? overviewQuery.error
        : new Error("Falha ao carregar o início.");
    return (
      <DashboardError
        error={error}
        retry={() => {
          void overviewQuery.refetch();
        }}
      />
    );
  }

  if (!overview) return <DashboardLoading />;

  if (
    overviewQuery.isError &&
    overviewQuery.error instanceof NodusApiError &&
    overviewQuery.error.status === 401
  ) {
    return <SessionExpired />;
  }

  const {
    students,
    invites,
    exercises: exerciseSummary,
    workoutTemplates,
    trainingPlans,
    workoutAssignments,
    recentStudents,
    pendingInvites,
  } = overview;
  const trainingCount = workoutTemplates.total + trainingPlans.total;
  const refreshApiError =
    overviewQuery.isError && !refreshing && overviewQuery.error instanceof NodusApiError
      ? overviewQuery.error
      : null;
  const refreshOnboardingRequired =
    refreshApiError?.status === 409 && refreshApiError.code === "ONBOARDING_REQUIRED";

  return (
    <div className="space-y-6">
      {refreshing ? (
        <p
          aria-live="polite"
          className="text-sm font-medium text-ink-secondary"
          role="status"
        >
          Atualizando…
        </p>
      ) : null}
      {refreshFailed ? (
        <section
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3"
          role="alert"
        >
          {refreshOnboardingRequired ? (
            <>
              <div>
                <h2 className="text-sm font-bold text-ink-primary">
                  Complete seu perfil profissional
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  Finalize os dados obrigatórios antes de acessar seus alunos.
                </p>
                {refreshApiError ? (
                  <p className="mt-1 break-all text-xs text-ink-tertiary">
                    Código: {refreshApiError.code}
                    {refreshApiError.traceId
                      ? ` · Correlação: ${refreshApiError.traceId}`
                      : ""}
                  </p>
                ) : null}
              </div>
              <Button variant="outline" asChild>
                <Link href="/onboarding">Completar perfil</Link>
              </Button>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold text-ink-primary">
                Não foi possível atualizar.
              </p>
              <Button
                variant="outline"
                onClick={() => {
                  void overviewQuery.refetch();
                }}
              >
                Tentar novamente
              </Button>
            </>
          )}
        </section>
      ) : null}
      <OnboardingSteps
        exerciseCount={exerciseSummary.activeTotal}
        studentCount={students.total}
        trainingCount={trainingCount}
      />
      <header className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink-brand">
            Painel do personal
          </p>
          <h1 className="mt-2 font-display text-3xl tracking-tight sm:text-4xl">
            Sua base em foco
          </h1>
          <p className="mt-2 text-sm text-ink-secondary">
            Alunos recentes, status da carteira e ferramentas para o dia a dia.
          </p>
        </div>
        <Button asChild className="shrink-0 self-start sm:self-auto">
          <Link href="/personal/students">Gerenciar alunos</Link>
        </Button>
      </header>

      <div className="space-y-3">
        <dl
          aria-label="Resumo de Início"
          className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[1.45fr_1fr_1fr_1fr]"
        >
          <DashboardMetric
            detail="alunos vinculados ao seu espaço"
            featured
            icon={IconUsers}
            label="Sua carteira"
            value={students.total}
          >
            <StudentStatusMeter
              activeCount={students.active}
              inactiveCount={students.inactive}
              totalCount={students.total}
            />
          </DashboardMetric>
          <DashboardMetric
            detail="com vínculo ativo"
            icon={IconUserCheck}
            label="Alunos ativos"
            value={students.active}
          >
            <StudentShareMeter
              count={students.active}
              status="ativos"
              totalCount={students.total}
            />
          </DashboardMetric>
          <DashboardMetric
            detail="com vínculo inativo"
            icon={IconUserX}
            label="Alunos inativos"
            value={students.inactive}
          >
            <StudentShareMeter
              count={students.inactive}
              status="inativos"
              totalCount={students.total}
            />
          </DashboardMetric>
          <DashboardMetric
            detail="Exercícios ativos no catálogo"
            icon={IconBarbell}
            label="Biblioteca de exercícios"
            value={exerciseSummary.activeTotal}
          >
            <p className="mt-2 text-[11px] font-medium text-ink-tertiary">
              {exerciseSummary.activeSystem} do sistema · {exerciseSummary.activeCustom}{" "}
              próprios
              {exerciseSummary.archivedCustom > 0
                ? ` · ${exerciseSummary.archivedCustom} arquivados`
                : ""}
            </p>
            {exercisesQuery.isPending ? (
              <Skeleton
                aria-label="Carregando exemplos do catálogo"
                className="mt-3 h-4 w-40"
              />
            ) : null}
            {exercisesQuery.data?.items.length ? (
              <ul aria-label="Exemplos do catálogo" className="mt-4 space-y-2">
                {exercisesQuery.data.items.slice(0, 2).map((exercise) => (
                  <li
                    className="flex min-w-0 items-center gap-2 text-xs font-medium text-ink-secondary"
                    key={exercise.id}
                  >
                    <span
                      aria-hidden="true"
                      className="size-1.5 shrink-0 rounded-full bg-brand-400"
                    />
                    <span className="truncate">{exercise.name}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {exercisesQuery.isError && !exercisesQuery.data ? (
              <>
                <p className="mt-3 text-xs font-semibold text-danger-text">
                  Não foi possível consultar o catálogo.
                </p>
                <button
                  className="mt-2 min-h-11 text-xs font-semibold text-ink-brand underline decoration-brand-400/50 underline-offset-4 hover:text-ink-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                  onClick={() => void exercisesQuery.refetch()}
                  type="button"
                >
                  Tentar novamente
                </button>
              </>
            ) : null}
            {exercisesQuery.data && exercisesQuery.data.items.length === 0 ? (
              <Link
                className="mt-3 inline-flex min-h-11 items-center text-xs font-semibold text-ink-brand underline decoration-brand-400/50 underline-offset-4 hover:text-ink-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                href="/personal/exercises/new"
              >
                Cadastrar primeiro exercício
              </Link>
            ) : null}
          </DashboardMetric>
        </dl>

        <dl
          aria-label="Resumo operacional"
          className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
        >
          <DashboardMetric
            detail="convites aguardando aceite"
            icon={IconMail}
            label="Convites pendentes"
            value={invites.pending}
          >
            <p className="mt-2 text-[11px] font-medium text-ink-tertiary">
              {invites.used} usados · {invites.expired} expirados · {invites.revoked}{" "}
              revogados
            </p>
          </DashboardMetric>
          <DashboardMetric
            detail="modelos reutilizáveis"
            icon={IconBarbell}
            label="Modelos de treino"
            value={workoutTemplates.total}
          >
            <p className="mt-2 text-[11px] font-medium text-ink-tertiary">
              {workoutTemplates.published} publicados · {workoutTemplates.draft} rascunhos
              {workoutTemplates.archived > 0
                ? ` · ${workoutTemplates.archived} arquivados`
                : ""}
            </p>
          </DashboardMetric>
          <DashboardMetric
            detail="distribuições semanais"
            icon={IconCalendar}
            label="Planos semanais"
            value={trainingPlans.total}
          >
            <p className="mt-2 text-[11px] font-medium text-ink-tertiary">
              {trainingPlans.published} publicados · {trainingPlans.draft} rascunhos
              {trainingPlans.archived > 0
                ? ` · ${trainingPlans.archived} arquivados`
                : ""}
            </p>
          </DashboardMetric>
          <DashboardMetric
            detail="atribuições em acompanhamento"
            icon={IconUserCheck}
            label="Atribuições ativas"
            value={workoutAssignments.active}
          >
            <p className="mt-2 text-[11px] font-medium text-ink-tertiary">
              {workoutAssignments.scheduled} agendadas · {workoutAssignments.completed}{" "}
              concluídas
            </p>
          </DashboardMetric>
        </dl>
      </div>

      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(280px,0.72fr)]">
        <div className="min-w-0 space-y-5">
          <section className="min-w-0 overflow-hidden rounded-xl border border-border bg-surface shadow-card">
            <header className="flex items-start justify-between gap-4 border-b border-border-muted px-5 py-5 sm:px-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-tertiary">
                  Sua carteira
                </p>
                <h2 className="mt-1 font-display text-xl tracking-normal">
                  Alunos recentes
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  Últimos vínculos registrados.
                </p>
              </div>
              <Button variant="ghost" className="shrink-0" asChild>
                <Link href="/personal/students">Ver todos</Link>
              </Button>
            </header>

            {recentStudents.length === 0 ? (
              <div className="space-y-4 p-6">
                <div>
                  <p className="font-semibold text-ink-primary">
                    {students.total === 0
                      ? "Sua base ainda está vazia."
                      : "Nenhum aluno recente para exibir."}
                  </p>
                  <p className="mt-1 max-w-md text-sm text-ink-secondary">
                    {students.total === 0
                      ? "Comece pelo cadastro ou convite de um aluno para organizar sua carteira."
                      : "A lista de alunos recentes não retornou registros."}
                  </p>
                </div>
                {students.total === 0 ? (
                  <Button variant="outline" asChild>
                    <Link href="/personal/students">
                      Cadastrar ou convidar seu primeiro aluno
                    </Link>
                  </Button>
                ) : null}
              </div>
            ) : (
              <ul aria-label="Alunos recentes" className="divide-y divide-border-muted">
                {recentStudents.slice(0, 5).map((student) => (
                  <li key={student.id}>
                    <Link
                      className="group grid min-h-20 min-w-0 gap-3 px-5 py-4 transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-6"
                      href={`/personal/students/${student.id}`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span
                          aria-hidden="true"
                          className="grid size-11 shrink-0 place-items-center rounded-full border border-brand-400/25 bg-brand-400/10 text-xs font-bold tracking-wide text-ink-brand"
                        >
                          {getInitials(student.name)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold text-ink-primary group-hover:text-ink-brand">
                            {student.name}
                          </span>
                          <span className="mt-0.5 block truncate text-sm text-ink-secondary">
                            {student.email}
                          </span>
                        </span>
                      </span>
                      <span className="flex min-w-0 flex-wrap items-center gap-3 pl-14 sm:justify-end sm:pl-0">
                        <StudentStatusBadge status={student.status} />
                        <time
                          className="text-xs text-ink-secondary"
                          dateTime={student.linkedAt}
                        >
                          Vinculado em {formatNodusDate(student.linkedAt)}
                        </time>
                        <IconChevronRight
                          aria-hidden="true"
                          className="hidden text-ink-tertiary transition-transform group-hover:translate-x-0.5 group-hover:text-ink-brand sm:block"
                          size={16}
                        />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="min-w-0 overflow-hidden rounded-xl border border-border bg-surface shadow-card">
            <header className="flex items-start justify-between gap-4 border-b border-border-muted px-5 py-5 sm:px-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-tertiary">
                  Acompanhamento
                </p>
                <h2 className="mt-1 font-display text-xl tracking-normal">
                  Convites pendentes
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  Convites enviados e ainda não aceitos.
                </p>
              </div>
              <Button variant="ghost" className="shrink-0" asChild>
                <Link href="/personal/students">Ver convites</Link>
              </Button>
            </header>

            {pendingInvites.length === 0 ? (
              <div className="space-y-4 p-6">
                <div>
                  <p className="font-semibold text-ink-primary">
                    {invites.pending === 0
                      ? "Nenhum convite pendente."
                      : "Nenhum convite pendente para exibir."}
                  </p>
                  <p className="mt-1 max-w-md text-sm text-ink-secondary">
                    {invites.pending === 0
                      ? "Envie um convite em Alunos para gerar um link de cadastro."
                      : "A lista de convites recentes não retornou registros."}
                  </p>
                </div>
                {invites.pending === 0 ? (
                  <Button variant="outline" asChild>
                    <Link href="/personal/students">Convidar aluno</Link>
                  </Button>
                ) : null}
              </div>
            ) : (
              <ul
                aria-label="Convites pendentes"
                className="divide-y divide-border-muted"
              >
                {pendingInvites.slice(0, 5).map((invite) => (
                  <li key={invite.id}>
                    <Link
                      className="group flex min-h-16 min-w-0 items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring sm:px-6"
                      href="/personal/students"
                    >
                      <span className="flex min-w-0 flex-1 items-center gap-3">
                        <span
                          aria-hidden="true"
                          className="grid size-10 shrink-0 place-items-center rounded-full border border-border-muted bg-page text-ink-brand"
                        >
                          <IconMail aria-hidden="true" size={18} stroke={1.8} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block break-words font-semibold text-ink-primary group-hover:text-ink-brand">
                            {invite.email}
                          </span>
                          <time
                            className="mt-0.5 block text-xs text-ink-secondary"
                            dateTime={invite.expiresAt}
                          >
                            Expira em {formatNodusDate(invite.expiresAt)}
                          </time>
                        </span>
                      </span>
                      <IconChevronRight
                        aria-hidden="true"
                        className="hidden shrink-0 text-ink-tertiary transition-transform group-hover:translate-x-0.5 group-hover:text-ink-brand sm:block"
                        size={16}
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="min-w-0 self-start rounded-xl border border-border bg-surface p-5 shadow-card sm:p-6">
          <div className="mb-4">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-tertiary">
              Continue por aqui
            </p>
            <h2 className="mt-1 font-display text-xl tracking-normal">
              Ferramentas do Nodus
            </h2>
          </div>
          <div className="grid gap-3">
            {quickActions.map((action) => (
              <QuickAction key={action.href} {...action} />
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}

function DashboardMetric({
  children,
  detail,
  featured = false,
  icon: Icon,
  label,
  value,
}: {
  children?: ReactNode;
  detail: string;
  featured?: boolean;
  icon: ComponentType<IconProps>;
  label: string;
  value: ReactNode;
}) {
  return (
    <div
      className={`min-w-0 rounded-xl border p-5 shadow-card ${
        featured ? "border-brand-400/30 bg-brand-400/5" : "border-border bg-surface"
      }`}
    >
      <div className="mb-5 flex items-start justify-between gap-4">
        <span
          className={`grid size-10 shrink-0 place-items-center rounded-lg border ${
            featured
              ? "border-brand-400/30 bg-brand-400/10 text-ink-brand"
              : "border-border-muted bg-page text-ink-brand"
          }`}
        >
          <Icon aria-hidden="true" size={20} stroke={1.8} />
        </span>
        <dt className="pt-2 text-right text-sm font-semibold text-ink-secondary">
          {label}
        </dt>
      </div>
      <dd
        className={`font-display tabular-nums tracking-normal text-ink-primary ${featured ? "text-4xl sm:text-5xl" : "text-3xl"}`}
      >
        {value}
      </dd>
      <p className="mt-1 min-h-5 text-xs text-ink-secondary">{detail}</p>
      {children}
    </div>
  );
}

function StudentStatusMeter({
  activeCount,
  inactiveCount,
  totalCount,
}: {
  activeCount: number;
  inactiveCount: number;
  totalCount: number;
}) {
  const classifiedCount = activeCount + inactiveCount;
  const activePercent =
    classifiedCount > 0 ? Math.round((activeCount / classifiedCount) * 100) : 0;
  const inactivePercent = classifiedCount > 0 ? 100 - activePercent : 0;

  return (
    <div className="mt-4">
      <div
        aria-label={`${activeCount} alunos ativos e ${inactiveCount} inativos, em ${totalCount} no total`}
        className="flex h-2.5 overflow-hidden rounded-full bg-hover"
        role="img"
      >
        <span className="h-full bg-brand-400" style={{ width: `${activePercent}%` }} />
        <span
          className="h-full bg-ink-tertiary/60"
          style={{ width: `${inactivePercent}%` }}
        />
      </div>
      <div className="mt-2 flex items-center justify-between gap-3 text-[11px] font-medium text-ink-tertiary">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-400" />
          Ativos
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-ink-tertiary" />
          Inativos
        </span>
      </div>
    </div>
  );
}

function StudentShareMeter({
  count,
  status,
  totalCount,
}: {
  count: number;
  status: "ativos" | "inativos";
  totalCount: number;
}) {
  const share = totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;
  const statusColor = status === "ativos" ? "bg-brand-400" : "bg-ink-tertiary/60";

  return (
    <div className="mt-4">
      <div
        aria-label={`${count} alunos ${status} de ${totalCount}, ${share}% da carteira`}
        className="h-2 overflow-hidden rounded-full bg-hover"
        role="img"
      >
        <span
          className={`block h-full rounded-full ${statusColor}`}
          style={{ width: `${share}%` }}
        />
      </div>
      <p className="mt-2 text-[11px] font-medium text-ink-tertiary">
        {totalCount === 0 ? "Nenhum aluno vinculado" : `${share}% da carteira`}
      </p>
    </div>
  );
}

function QuickAction({
  description,
  href,
  label,
  number,
}: {
  description: string;
  href: string;
  label: string;
  number: string;
}) {
  return (
    <Link
      className="group flex min-h-24 items-start gap-4 rounded-xl border border-border-muted bg-page p-4 transition-[transform,border-color,background-color] hover:-translate-y-0.5 hover:border-brand-400/40 hover:bg-hover active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      href={href}
    >
      <span className="pt-0.5 font-mono text-xs font-semibold text-ink-brand">
        {number}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-3">
          <span className="font-semibold text-ink-primary group-hover:text-ink-brand">
            {label}
          </span>
          <IconChevronRight
            aria-hidden="true"
            className="shrink-0 text-ink-tertiary group-hover:text-ink-brand"
            size={16}
          />
        </span>
        <span className="mt-1 block text-xs leading-5 text-ink-secondary">
          {description}
        </span>
      </span>
    </Link>
  );
}

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toLocaleUpperCase("pt-BR");
}

function DashboardError({ error, retry }: { error: Error; retry: () => void }) {
  const api = error instanceof NodusApiError ? error : null;
  if (api?.status === 401) return <SessionExpired />;
  const onboarding = api?.status === 409 && api.code === "ONBOARDING_REQUIRED";
  const denied = api?.status === 403;
  return (
    <section role="alert" className="rounded-lg border border-border bg-surface p-5">
      <h1 className="text-lg font-bold text-ink-primary">
        {onboarding
          ? "Complete seu perfil profissional"
          : denied
            ? "Acesso indisponível"
            : "Não foi possível carregar o início"}
      </h1>
      <p className="mt-2 text-sm text-ink-secondary">
        {onboarding
          ? "Finalize os dados obrigatórios antes de acessar seus alunos."
          : denied
            ? "Sua conta não tem acesso a este conteúdo. Verifique a confirmação do e-mail e a situação da conta."
            : (api?.message ?? "Tente novamente.")}
      </p>
      {api ? (
        <p className="mt-2 break-all text-xs text-ink-tertiary">
          Código: {api.code}
          {api.traceId ? ` · Correlação: ${api.traceId}` : ""}
        </p>
      ) : null}
      {onboarding ? (
        <Button variant="outline" className="mt-4" asChild>
          <Link href="/onboarding">Completar perfil</Link>
        </Button>
      ) : null}
      {!onboarding && !denied ? (
        <Button variant="outline" className="mt-4" onClick={retry}>
          Tentar novamente
        </Button>
      ) : null}
    </section>
  );
}

function SessionExpired() {
  const router = useRouter();
  const redirectedRef = useRef(false);
  useMountEffect(() => {
    if (redirectedRef.current) return;
    redirectedRef.current = true;
    router.replace("/acesso?perfil=personal", { scroll: false });
  });
  return <p role="status">Sessão encerrada. Voltando ao acesso.</p>;
}

function DashboardLoading() {
  return (
    <div role="status" aria-label="Carregando Início" className="space-y-6">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div className="space-y-2">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-4 w-full max-w-md" />
        </div>
        <Skeleton className="h-11 w-40" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-40 rounded-xl" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-40 rounded-xl" />
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(280px,0.72fr)]">
        <div className="space-y-5">
          <Skeleton className="h-80 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
        <Skeleton className="h-64 rounded-xl" />
      </div>
    </div>
  );
}
