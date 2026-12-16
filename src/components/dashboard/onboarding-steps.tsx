"use client";

import {
  IconArrowRight,
  IconCircle,
  IconCircleCheck,
  IconUserPlus,
} from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  trainingPlanListOptions,
  workoutTemplateListOptions,
} from "@/features/training/training-api";
import { DEFAULT_TRAINING_FILTER } from "@/features/training/training-query-keys";
import { useMountEffect } from "@/hooks/use-mount-effect";

export const ONBOARDING_DISMISSED_STORAGE_KEY = "nodusfit:onboarding-steps-dismissed";

interface OnboardingStepsProps {
  studentCount: number;
  exerciseCount: number | undefined;
}

type StepId = "students" | "exercises" | "training";

const STEPS: {
  id: StepId;
  title: string;
  description: string;
  href: string;
  cta: string;
}[] = [
  {
    id: "students",
    title: "Cadastre seu primeiro aluno",
    description: "Adicione um aluno à sua carteira para começar a montar os treinos.",
    href: "/alunos",
    cta: "Ir para alunos",
  },
  {
    id: "exercises",
    title: "Monte seu catálogo de exercícios",
    description: "Cadastre os movimentos que você usa nos treinos do seu espaço.",
    href: "/exercicios/novo",
    cta: "Cadastrar exercício",
  },
  {
    id: "training",
    title: "Crie seu primeiro treino ou modelo",
    description: "Monte um modelo reutilizável ou um plano semanal para seus alunos.",
    href: "/treinos/novo",
    cta: "Criar treino",
  },
];

export function OnboardingSteps({ studentCount, exerciseCount }: OnboardingStepsProps) {
  const [dismissed, setDismissed] = useState<boolean | null>(null);

  useMountEffect(() => {
    try {
      setDismissed(
        window.localStorage.getItem(ONBOARDING_DISMISSED_STORAGE_KEY) === "true",
      );
    } catch {
      setDismissed(false);
    }
  });

  if (dismissed !== false) return null;

  return (
    <OnboardingChecklist
      exerciseCount={exerciseCount}
      onDismiss={() => {
        try {
          window.localStorage.setItem(ONBOARDING_DISMISSED_STORAGE_KEY, "true");
        } catch {
          // Sem storage disponível: dispensa apenas nesta sessão.
        }
        setDismissed(true);
      }}
      studentCount={studentCount}
    />
  );
}

function OnboardingChecklist({
  exerciseCount,
  onDismiss,
  studentCount,
}: {
  exerciseCount: number | undefined;
  onDismiss: () => void;
  studentCount: number;
}) {
  const templates = useQuery(workoutTemplateListOptions(DEFAULT_TRAINING_FILTER));
  const plans = useQuery(trainingPlanListOptions(DEFAULT_TRAINING_FILTER));

  const studentDone = studentCount > 0;
  const exerciseDone = (exerciseCount ?? 0) > 0;
  const trainingDone =
    (templates.data?.totalCount ?? 0) > 0 || (plans.data?.totalCount ?? 0) > 0;
  const trainingPending = templates.isPending || plans.isPending;

  // Enquanto o passo de treinos não resolve, evita exibir o card já completo.
  if (trainingPending && studentDone && exerciseDone) return null;
  if (studentDone && exerciseDone && trainingDone) return null;

  const doneById: Record<StepId, boolean> = {
    students: studentDone,
    exercises: exerciseDone,
    training: trainingDone,
  };
  const completedCount = STEPS.filter((step) => doneById[step.id]).length;

  return (
    <section
      aria-labelledby="onboarding-steps-title"
      className="min-w-0 rounded-xl border border-brand-400/30 bg-surface p-5 shadow-card sm:p-6"
    >
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink-brand">
            Comece por aqui
          </p>
          <h2
            className="mt-1 font-display text-xl tracking-normal text-ink-primary"
            id="onboarding-steps-title"
          >
            Primeiros passos
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            {completedCount} de {STEPS.length} concluídos
          </p>
        </div>
        <Button className="shrink-0 self-start" onClick={onDismiss} variant="ghost">
          Dispensar
        </Button>
      </header>

      <ul className="mt-5 grid min-w-0 gap-3 md:grid-cols-3">
        {STEPS.map((step) => {
          const done = doneById[step.id];
          return (
            <li className="min-w-0" key={step.id}>
              {done ? (
                <div className="flex h-full min-h-11 items-start gap-3 rounded-xl border border-brand-400/25 bg-brand-400/5 p-4">
                  <IconCircleCheck
                    aria-hidden="true"
                    className="mt-0.5 shrink-0 text-ink-brand"
                    size={22}
                    stroke={1.8}
                  />
                  <span className="min-w-0">
                    <span className="block font-semibold text-ink-primary">
                      {step.title}
                    </span>
                    <span className="mt-1 block text-xs font-medium text-ink-brand">
                      Concluído
                    </span>
                  </span>
                </div>
              ) : (
                <Link
                  className="group flex h-full min-h-11 items-start gap-3 rounded-xl border border-border-muted bg-page p-4 transition-colors hover:border-brand-400/40 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                  href={step.href}
                >
                  <IconCircle
                    aria-hidden="true"
                    className="mt-0.5 shrink-0 text-ink-tertiary group-hover:text-ink-brand"
                    size={22}
                    stroke={1.8}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-ink-primary group-hover:text-ink-brand">
                      {step.title}
                    </span>
                    <span className="mt-1 block text-xs leading-5 text-ink-secondary">
                      {step.description}
                    </span>
                    <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-ink-brand">
                      {step.cta}
                      <IconArrowRight aria-hidden="true" size={14} />
                    </span>
                  </span>
                </Link>
              )}
            </li>
          );
        })}
      </ul>

      <p className="mt-4 flex items-start gap-2 text-sm text-ink-secondary">
        <IconUserPlus
          aria-hidden="true"
          className="mt-0.5 shrink-0 text-ink-brand"
          size={18}
          stroke={1.8}
        />
        <span>
          Dica: para vincular um aluno,{" "}
          <Link
            className="font-semibold text-ink-brand underline decoration-brand-400/50 underline-offset-4 hover:text-ink-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            href="/alunos"
          >
            Convide um aluno
          </Link>{" "}
          pelo painel de alunos.
        </span>
      </p>
    </section>
  );
}
