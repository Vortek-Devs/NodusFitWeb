"use client";

import { IconAlertCircle, IconWifiOff } from "@tabler/icons-react";
import type { ReactNode } from "react";
import type { StudentTodayErrorKind } from "@/features/student/student-home-api";
import { clearServiceWorkerCaches } from "@/features/student/student-navigation";

export type StudentBadgeTone = "success" | "warning" | "danger" | "info";

export function StudentSectionTitle({
  accent = false,
  as: Tag = "p",
  children,
}: {
  accent?: boolean;
  as?: "p" | "h2";
  children: ReactNode;
}) {
  return (
    <Tag
      className={
        accent
          ? "student-section-title student-section-title-accent"
          : "student-section-title"
      }
    >
      {children}
    </Tag>
  );
}

export function StudentStatusBadge({
  label,
  tone,
}: {
  label: string;
  tone: StudentBadgeTone;
}) {
  return <span className={`student-badge student-badge-${tone}`}>{label}</span>;
}

export function StudentEmptyState({
  description,
  icon,
  title,
}: {
  description: string;
  icon: ReactNode;
  title: string;
}) {
  return (
    <div className="student-empty">
      <span aria-hidden="true" className="student-empty-icon">
        {icon}
      </span>
      <h2 className="student-empty-title">{title}</h2>
      <p className="student-empty-description">{description}</p>
    </div>
  );
}

export function StudentUnavailablePanel({
  description,
  title,
}: {
  description: string;
  title: string;
}) {
  return (
    <section className="student-card student-unavailable" aria-label={title}>
      <StudentStatusBadge label="Indisponível" tone="warning" />
      <h2 className="student-unavailable-title">{title}</h2>
      <p className="student-unavailable-description">{description}</p>
    </section>
  );
}

export function StudentLoadingCard({ todayLabel }: { todayLabel?: string }) {
  return (
    <div
      aria-busy="true"
      aria-label="Carregando treino..."
      className="student-card"
      role="status"
    >
      <div className="student-card-row">
        <StudentSectionTitle>Treino de hoje</StudentSectionTitle>
        {todayLabel ? <span className="student-card-date">{todayLabel}</span> : null}
      </div>
      <div className="student-skeleton student-skeleton-hero" />
      <div className="student-skeleton-row">
        <div className="student-skeleton student-skeleton-half" />
        <div className="student-skeleton student-skeleton-half" />
      </div>
      <div className="student-skeleton student-skeleton-line" />
      <p className="student-loading-label">Carregando treino...</p>
    </div>
  );
}

type StudentErrorAction =
  | "retry"
  | "login"
  | "verify"
  | "support"
  | "access"
  | "onboarding"
  | "none";

interface StudentErrorContent {
  readonly title: string;
  readonly message: string;
  readonly action: StudentErrorAction;
  readonly network: boolean;
}

export const STUDENT_ERROR_COPY: Record<StudentTodayErrorKind, StudentErrorContent> = {
  network: {
    title: "Sem conexão",
    message: "Verifique sua conexão com a internet e tente novamente.",
    action: "retry",
    network: true,
  },
  "session-expired": {
    title: "Sessão expirada",
    message: "Sua sessão terminou. Entre novamente para ver seus treinos.",
    action: "login",
    network: false,
  },
  onboarding: {
    title: "Cadastro incompleto",
    message: "Conclua seu cadastro de aluno para acessar seus treinos.",
    action: "onboarding",
    network: false,
  },
  blocked: {
    title: "Conta bloqueada",
    message: "Sua conta está bloqueada. Entre em contato com o suporte.",
    action: "support",
    network: false,
  },
  inactive: {
    title: "Conta inativa",
    message: "Sua conta está inativa. Entre em contato com o suporte.",
    action: "support",
    network: false,
  },
  "email-unverified": {
    title: "Confirme seu e-mail",
    message: "Confirme seu e-mail para acessar seus treinos.",
    action: "verify",
    network: false,
  },
  forbidden: {
    title: "Acesso restrito",
    message: "Esta área é exclusiva para alunos.",
    action: "access",
    network: false,
  },
  unknown: {
    title: "Não foi possível carregar",
    message: "Não foi possível carregar seu treino agora. Tente novamente.",
    action: "retry",
    network: false,
  },
};

export function StudentErrorCard({
  kind,
  onRetry,
}: {
  kind: StudentTodayErrorKind;
  onRetry: () => void;
}) {
  const copy = STUDENT_ERROR_COPY[kind];
  const Icon = copy.network ? IconWifiOff : IconAlertCircle;
  return (
    <div className="student-error-card" role="alert">
      <span aria-hidden="true" className="student-empty-icon">
        <Icon size={28} stroke={2} />
      </span>
      <h2 className="student-error-title">{copy.title}</h2>
      <p className="student-error-message">{copy.message}</p>
      {copy.action === "retry" ? (
        <button className="student-error-action" onClick={onRetry} type="button">
          Tentar novamente
        </button>
      ) : null}
      {copy.action === "login" ? (
        <a
          className="student-error-action"
          href="/acesso?perfil=aluno"
          onClick={(event) => {
            // sessão expirada: limpa o cache da página do treino antes de sair; falha não impede
            event.preventDefault();
            const clear = clearServiceWorkerCaches();
            const go = () => window.location.assign("/acesso?perfil=aluno");
            if (clear) void clear.finally(go);
            else go();
          }}
        >
          Entrar novamente
        </a>
      ) : null}
      {copy.action === "verify" ? (
        <a
          className="student-error-action"
          href="/acesso?perfil=aluno&verificacao=pendente"
        >
          Confirmar e-mail
        </a>
      ) : null}
      {copy.action === "support" ? (
        <a className="student-error-action" href="/contato">
          Falar com o suporte
        </a>
      ) : null}
      {copy.action === "access" ? (
        <a className="student-error-action" href="/acesso?perfil=aluno">
          Voltar ao acesso
        </a>
      ) : null}
      {/* Aluno conclui o vínculo pelo acesso/convite (/onboarding é o formulário do Personal). */}
      {copy.action === "onboarding" ? (
        <a className="student-error-action" href="/acesso?perfil=aluno">
          Concluir cadastro
        </a>
      ) : null}
    </div>
  );
}
