"use client";

import { IconBarbell, IconCalendar, IconChartBar } from "@tabler/icons-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { type StudentAccountIdentity, StudentAccountMenu } from "./student-account-menu";

export type StudentTabKey = "hoje" | "historico" | "progresso";

const TABS = [
  { key: "hoje", href: "/student", label: "Hoje", icon: IconBarbell },
  { key: "historico", href: "/student/history", label: "Histórico", icon: IconCalendar },
  { key: "progresso", href: "/student/progress", label: "Progresso", icon: IconChartBar },
] as const;

/**
 * Casca do Aluno (tema claro por escopo): cabeçalho opcional com menu da conta,
 * conteúdo e barra inferior Hoje / Histórico / Progresso.
 */
export function StudentShell({
  active,
  children,
  identity,
  title,
}: {
  active: StudentTabKey;
  children: ReactNode;
  identity: StudentAccountIdentity;
  title?: string;
}) {
  return (
    <div
      className="student-theme student-page lg:hidden"
      data-student-mobile=""
      data-student-theme="light"
    >
      <main className="student-content">
        {title ? (
          <header className="student-shell-header">
            <h1 className="student-shell-title">{title}</h1>
            <StudentAccountMenu identity={identity} />
          </header>
        ) : null}
        {children}
      </main>
      <nav aria-label="Navegação do aluno" className="student-tabbar">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const current = tab.key === active;
          return (
            <Link
              aria-current={current ? "page" : undefined}
              className="student-tab"
              href={tab.href}
              key={tab.key}
            >
              <Icon aria-hidden="true" size={24} stroke={2} />
              <span className="student-tab-label">{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
