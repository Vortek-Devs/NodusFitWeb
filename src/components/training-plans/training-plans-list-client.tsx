"use client";

import {
  IconBarbell,
  IconChevronLeft,
  IconChevronRight,
  IconPlus,
} from "@tabler/icons-react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  getTrainingPlan,
  getWorkoutTemplate,
  trainingPlanListOptions,
  workoutTemplateListOptions,
} from "@/features/training/training-api";
import {
  DEFAULT_TRAINING_FILTER,
  trainingQueryKeys,
} from "@/features/training/training-query-keys";
import { NodusApiError } from "@/lib/api/nodus-api-client";
import type {
  TrainingListItem,
  TrainingPlan,
  TrainingStatus,
  WorkoutTemplate,
} from "@/lib/contracts/training";
import { cn } from "@/lib/utils";

const EMPTY_ITEMS: TrainingListItem[] = [];

export function TrainingPlansListClient() {
  const [templatePage, setTemplatePage] = useState(1);
  const [planPage, setPlanPage] = useState(1);
  const [selected, setSelected] = useState<{
    id: string;
    kind: "modelo" | "plano";
  } | null>(null);
  const templateFilter = { ...DEFAULT_TRAINING_FILTER, page: templatePage };
  const planFilter = { ...DEFAULT_TRAINING_FILTER, page: planPage };
  const templates = useQuery({
    ...workoutTemplateListOptions(templateFilter),
    placeholderData: keepPreviousData,
  });
  const plans = useQuery({
    ...trainingPlanListOptions(planFilter),
    placeholderData: keepPreviousData,
  });
  const templateNameByVersion = new Map(
    (templates.data?.items ?? [])
      .filter((item) => item.currentPublishedVersionId)
      .map((item) => [item.currentPublishedVersionId as string, item.name]),
  );

  return (
    <div className="space-y-4 lg:space-y-6">
      <header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="hidden lg:block">
          <p className="text-sm font-semibold text-ink-brand">Prescrição de treino</p>
          <h1 className="mt-1 flex items-center gap-2 font-display text-3xl tracking-normal text-ink-primary">
            <IconBarbell aria-hidden="true" size={28} />
            Treinos
          </h1>
          <p className="mt-2 text-sm text-ink-secondary">
            Organize modelos de treino e monte planos semanais para sua carteira.
          </p>
        </div>
        <div className="lg:hidden">
          <p className="font-mono text-[11px] font-bold uppercase tracking-[1.4px] text-ink-brand">
            Biblioteca de treino
          </p>
          <h2 className="mt-1 text-xl font-extrabold tracking-normal text-ink-primary">
            Modelos e planos semanais
          </h2>
          <p className="mt-1 text-sm leading-5 text-ink-secondary">
            Consulte os modelos reutilizáveis e os planos publicados pela equipe. Criação
            e edição continuam disponíveis no web.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild className="flex-1 lg:flex-none" variant="outline">
            <Link href="/personal/workouts/new?tipo=modelo">
              <IconPlus aria-hidden="true" size={18} />
              Novo treino
            </Link>
          </Button>
          <Button asChild className="flex-1 lg:flex-none">
            <Link href="/personal/workouts/new?tipo=plano">
              <IconPlus aria-hidden="true" size={18} />
              Novo plano
            </Link>
          </Button>
        </div>
      </header>

      <div className="hidden gap-4 sm:grid sm:grid-cols-2">
        <SummaryCard
          label="Biblioteca de treinos"
          value={templates.data?.totalCount}
          detail="Modelos reutilizáveis"
        />
        <SummaryCard
          label="Planos semanais"
          value={plans.data?.totalCount}
          detail="Distribuições por dia da semana"
        />
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <TrainingCollection
          title="Biblioteca de treinos"
          description="Modelos versionados que podem compor diferentes planos."
          createHref="/personal/workouts/new?tipo=modelo"
          items={templates.data?.items ?? EMPTY_ITEMS}
          totalCount={templates.data?.totalCount ?? 0}
          page={templatePage}
          isPending={templates.isPending}
          isFetching={templates.isFetching}
          error={templates.isError ? templates.error : null}
          onRetry={() => void templates.refetch()}
          onPageChange={setTemplatePage}
          selectedId={selected?.kind === "modelo" ? selected.id : ""}
          onSelect={(id) =>
            setSelected((current) =>
              current?.kind === "modelo" && current.id === id
                ? null
                : { id, kind: "modelo" },
            )
          }
          kind="modelo"
        />
        {selected?.kind === "modelo" ? (
          <MobileResourceDetail
            id={selected.id}
            key={`modelo-${selected.id}`}
            kind="modelo"
            onClose={() => setSelected(null)}
            templateNameByVersion={templateNameByVersion}
          />
        ) : null}
        <TrainingCollection
          title="Planos semanais"
          description="Sequências de treinos organizadas por dia da semana."
          createHref="/personal/workouts/new?tipo=plano"
          items={plans.data?.items ?? EMPTY_ITEMS}
          totalCount={plans.data?.totalCount ?? 0}
          page={planPage}
          isPending={plans.isPending}
          isFetching={plans.isFetching}
          error={plans.isError ? plans.error : null}
          onRetry={() => void plans.refetch()}
          onPageChange={setPlanPage}
          selectedId={selected?.kind === "plano" ? selected.id : ""}
          onSelect={(id) =>
            setSelected((current) =>
              current?.kind === "plano" && current.id === id
                ? null
                : { id, kind: "plano" },
            )
          }
          kind="plano"
        />
        {selected?.kind === "plano" ? (
          <MobileResourceDetail
            id={selected.id}
            key={`plano-${selected.id}`}
            kind="plano"
            onClose={() => setSelected(null)}
            templateNameByVersion={templateNameByVersion}
          />
        ) : null}
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: number | undefined;
  detail: string;
}) {
  return (
    <section className="rounded-xl border border-border bg-surface p-5">
      <p className="text-sm text-ink-secondary">{label}</p>
      <p className="mt-2 font-display text-3xl tracking-normal text-ink-primary">
        {value ?? "—"}
      </p>
      <p className="mt-1 text-xs text-ink-tertiary">{detail}</p>
    </section>
  );
}

function TrainingCollection({
  title,
  description,
  createHref,
  items,
  totalCount,
  page,
  isPending,
  isFetching,
  error,
  onRetry,
  onPageChange,
  selectedId,
  onSelect,
  kind,
}: {
  title: string;
  description: string;
  createHref: string;
  items: TrainingListItem[];
  totalCount: number;
  page: number;
  isPending: boolean;
  isFetching: boolean;
  error: Error | null;
  onRetry: () => void;
  onPageChange: (page: number) => void;
  selectedId: string;
  onSelect: (id: string) => void;
  kind: "modelo" | "plano";
}) {
  const pageCount = Math.max(1, Math.ceil(totalCount / DEFAULT_TRAINING_FILTER.pageSize));
  const mobileTitle = kind === "modelo" ? "Modelos de treino" : "Planos semanais";

  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-border bg-surface">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border p-4 lg:p-5">
        <div>
          <h2 className="font-display text-xl tracking-normal text-ink-primary">
            <span className="lg:hidden">{mobileTitle}</span>
            <span className="hidden lg:inline">{title}</span>
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">{description}</p>
        </div>
        <Button asChild variant="outline">
          <Link href={createHref} aria-label={`Criar ${kind}`}>
            <IconPlus aria-hidden="true" size={16} />
            Criar
          </Link>
        </Button>
      </header>

      {isPending ? (
        <p role="status" className="p-4 text-sm text-ink-secondary lg:p-5">
          Carregando…
        </p>
      ) : error ? (
        <CollectionError error={error} onRetry={onRetry} />
      ) : items.length === 0 ? (
        <div className="p-6 text-center">
          <IconBarbell aria-hidden="true" className="mx-auto text-ink-brand" size={28} />
          <h3 className="mt-3 font-semibold text-ink-primary">
            {kind === "modelo"
              ? "Sua biblioteca está vazia"
              : "Nenhum plano semanal ainda"}
          </h3>
          <p className="mt-1 text-sm text-ink-secondary">
            {kind === "modelo"
              ? "Crie seu primeiro treino para reutilizar em diferentes planos."
              : "Combine treinos publicados em uma sequência semanal."}
          </p>
          <Button asChild className="mt-4" variant="outline">
            <Link href={createHref}>
              {kind === "modelo" ? "Criar primeiro treino" : "Criar primeiro plano"}
            </Link>
          </Button>
        </div>
      ) : (
        <>
          <div className="hidden overflow-x-auto lg:block">
            <Table aria-label={title}>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Nome</TableHead>
                  <TableHead scope="col">Status</TableHead>
                  <TableHead scope="col">Versão</TableHead>
                  <TableHead scope="col">Atualizado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <Link
                        className="font-semibold text-ink-primary underline-offset-4 hover:text-ink-brand hover:underline"
                        href={`/personal/workouts/${item.id}?tipo=${kind}`}
                      >
                        {item.name}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <TrainingStatusBadge status={item.status} />
                    </TableCell>
                    <TableCell>v{item.version}</TableCell>
                    <TableCell>{formatDate(item.updatedAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <ul className="space-y-3 p-4 lg:hidden" aria-label={mobileTitle}>
            {items.map((item) => {
              const selected = selectedId === item.id;
              return (
                <li key={item.id}>
                  <button
                    aria-pressed={selected}
                    className={cn(
                      "w-full rounded-xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
                      selected
                        ? "border-brand-600 bg-hover"
                        : "border-border-muted bg-surface hover:bg-hover",
                    )}
                    onClick={() => onSelect(item.id)}
                    type="button"
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="min-w-0 flex-1 break-words text-base font-extrabold leading-5 text-ink-primary">
                        {item.name}
                      </span>
                      <TrainingStatusBadge appearance="app" status={item.status} />
                    </span>
                    <span className="mt-1 block text-xs text-ink-secondary">
                      Versão {item.version} · Atualizado {formatDate(item.updatedAt)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {pageCount > 1 ? (
            <nav
              aria-label={`Paginação: ${title}`}
              className="flex items-center justify-between border-t border-border p-3"
            >
              <Button
                variant="outline"
                disabled={page <= 1 || isFetching}
                onClick={() => onPageChange(page - 1)}
              >
                <IconChevronLeft aria-hidden="true" size={16} /> Anterior
              </Button>
              <span className="text-xs text-ink-secondary">
                Página {page} de {pageCount}
              </span>
              <Button
                variant="outline"
                disabled={page >= pageCount || isFetching}
                onClick={() => onPageChange(page + 1)}
              >
                Próxima <IconChevronRight aria-hidden="true" size={16} />
              </Button>
            </nav>
          ) : null}
        </>
      )}
      {!isPending && !error ? (
        <p className="border-t border-border px-5 py-3 text-xs text-ink-tertiary">
          {totalCount} {totalCount === 1 ? "item" : "itens"}
        </p>
      ) : null}
    </section>
  );
}

function MobileResourceDetail({
  id,
  kind,
  onClose,
  templateNameByVersion,
}: {
  id: string;
  kind: "modelo" | "plano";
  onClose: () => void;
  templateNameByVersion: Map<string, string>;
}) {
  const query = useQuery<WorkoutTemplate | TrainingPlan>({
    queryKey:
      kind === "modelo"
        ? trainingQueryKeys.templateDetail(id)
        : trainingQueryKeys.planDetail(id),
    queryFn: ({ signal }) =>
      kind === "modelo" ? getWorkoutTemplate(id, signal) : getTrainingPlan(id, signal),
  });

  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface p-4 lg:hidden">
      <div className="flex items-center justify-between gap-2">
        <Button
          className="min-h-11 px-2 text-ink-brand lg:min-h-11"
          onClick={onClose}
          variant="ghost"
        >
          Fechar detalhes
        </Button>
        <Link
          className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-ink-brand underline-offset-4 hover:bg-hover hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          href={`/personal/workouts/${id}?tipo=${kind}`}
        >
          {kind === "modelo" ? "Editar modelo" : "Editar plano"}
        </Link>
      </div>
      {query.isPending ? (
        <p className="py-3 text-center text-sm text-ink-secondary" role="status">
          Carregando detalhes…
        </p>
      ) : null}
      {query.isError ? (
        <div
          className="rounded-xl border border-border bg-page p-4 text-center"
          role="alert"
        >
          <p className="font-semibold text-ink-primary">
            Não foi possível carregar os detalhes
          </p>
          <p className="mt-1 text-sm text-ink-secondary">
            {query.error instanceof NodusApiError
              ? query.error.message
              : "Tente novamente."}
          </p>
          <Button
            className="mt-3 w-full rounded-[14px]"
            onClick={() => void query.refetch()}
            variant="outline"
          >
            Tentar novamente
          </Button>
        </div>
      ) : null}
      {query.data && kind === "modelo" ? (
        <MobileTemplateDetail template={query.data as WorkoutTemplate} />
      ) : null}
      {query.data && kind === "plano" ? (
        <MobilePlanDetail
          plan={query.data as TrainingPlan}
          templateNameByVersion={templateNameByVersion}
        />
      ) : null}
    </div>
  );
}

function MobileTemplateDetail({ template }: { template: WorkoutTemplate }) {
  const exerciseCount = template.blocks.reduce(
    (total, block) => total + block.exercises.length,
    0,
  );
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 flex-1 break-words text-lg font-extrabold leading-6 text-ink-primary">
          {template.name}
        </h3>
        <TrainingStatusBadge appearance="app" status={template.status} />
      </div>
      {template.notes ? (
        <p className="text-sm leading-5 text-ink-secondary">{template.notes}</p>
      ) : null}
      <p className="text-sm text-ink-secondary">
        {countLabel(template.blocks.length, "bloco", "blocos")} ·{" "}
        {countLabel(exerciseCount, "exercício", "exercícios")}
      </p>
      {template.blocks.length === 0 ? (
        <p className="rounded-xl border border-border-muted bg-page p-3 text-sm text-ink-secondary">
          Nenhum bloco cadastrado neste modelo.
        </p>
      ) : (
        template.blocks.map((block) => (
          <div className="space-y-1 border-t border-border-muted pt-2" key={block.id}>
            <p className="text-sm font-extrabold text-ink-primary">
              {block.label || `Bloco ${block.position}`}
            </p>
            {block.exercises.map((exercise) => (
              <p className="text-sm leading-5 text-ink-secondary" key={exercise.id}>
                {exercise.prescription.sets} séries · {exercise.prescription.repsMin}–
                {exercise.prescription.repsMax} reps · {exercise.prescription.restSeconds}
                s descanso
              </p>
            ))}
          </div>
        ))
      )}
    </div>
  );
}

function MobilePlanDetail({
  plan,
  templateNameByVersion,
}: {
  plan: TrainingPlan;
  templateNameByVersion: Map<string, string>;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 flex-1 break-words text-lg font-extrabold leading-6 text-ink-primary">
          {plan.name}
        </h3>
        <TrainingStatusBadge appearance="app" status={plan.status} />
      </div>
      <p className="text-sm text-ink-secondary">
        Versão {plan.version} ·{" "}
        {countLabel(plan.workouts.length, "sessão semanal", "sessões semanais")}
      </p>
      {plan.workouts.length === 0 ? (
        <p className="rounded-xl border border-border-muted bg-page p-3 text-sm text-ink-secondary">
          Nenhuma sessão semanal cadastrada neste plano.
        </p>
      ) : (
        plan.workouts
          .slice()
          .sort((left, right) => left.position - right.position)
          .map((workout) => (
            <div
              className="space-y-0.5 border-t border-border-muted pt-2"
              key={workout.id}
            >
              <p className="text-sm font-extrabold text-ink-primary">
                {weekdayName(workout.weekday)}
              </p>
              <p className="text-sm leading-5 text-ink-secondary">
                {templateNameByVersion.get(workout.workoutTemplateVersionId) ??
                  "Treino de versão anterior"}
                {workout.label ? ` · ${workout.label}` : ""}
              </p>
            </div>
          ))
      )}
    </div>
  );
}

function TrainingStatusBadge({
  appearance = "default",
  status,
}: {
  appearance?: "default" | "app";
  status: TrainingStatus;
}) {
  const label =
    status === "PUBLISHED"
      ? "Publicado"
      : status === "ARCHIVED"
        ? "Arquivado"
        : "Rascunho";
  const className =
    appearance === "app"
      ? status === "PUBLISHED"
        ? "inline-flex shrink-0 rounded-full bg-success-bg px-2.5 py-1 text-[11px] font-extrabold tracking-[0.3px] text-success-text"
        : status === "ARCHIVED"
          ? "inline-flex shrink-0 rounded-full bg-warning-bg px-2.5 py-1 text-[11px] font-extrabold tracking-[0.3px] text-warning-text"
          : "inline-flex shrink-0 rounded-full bg-info-bg px-2.5 py-1 text-[11px] font-extrabold tracking-[0.3px] text-info-text"
      : status === "PUBLISHED"
        ? "inline-flex rounded-full bg-success-bg px-2.5 py-1 text-xs font-semibold text-success-text"
        : status === "ARCHIVED"
          ? "inline-flex rounded-full bg-page px-2.5 py-1 text-xs font-semibold text-ink-tertiary"
          : "inline-flex rounded-full border border-border px-2.5 py-1 text-xs font-semibold text-ink-secondary";
  return <span className={className}>{label}</span>;
}

function CollectionError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const api = error instanceof NodusApiError ? error : null;
  return (
    <div role="alert" className="p-5">
      <p className="font-semibold text-ink-primary">
        Não foi possível carregar esta lista
      </p>
      <p className="mt-1 text-sm text-ink-secondary">
        {api?.message ?? "Tente novamente."}
      </p>
      {api?.status === 401 ? (
        <Button asChild className="mt-3">
          <Link href="/acesso?perfil=personal">Entrar novamente</Link>
        </Button>
      ) : (
        <Button className="mt-3" variant="outline" onClick={onRetry}>
          Tentar novamente
        </Button>
      )}
    </div>
  );
}

function countLabel(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function weekdayName(weekday: number) {
  return (
    [
      "Segunda-feira",
      "Terça-feira",
      "Quarta-feira",
      "Quinta-feira",
      "Sexta-feira",
      "Sábado",
      "Domingo",
    ][weekday - 1] ?? "Dia inválido"
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "medium",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(value));
}
