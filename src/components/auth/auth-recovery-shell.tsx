"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { RecoveryRole } from "@/lib/auth/password-recovery";

const AUTH_RECOVERY_HEADING_ID = "auth-recovery-heading";

const VISUAL_COPY: Record<
  RecoveryRole,
  { kicker: string; title: ReactNode; description: string }
> = {
  personal: {
    kicker: "Recuperação de acesso",
    title: (
      <>
        Volte ao painel
        <br />
        sem perder o ritmo.
      </>
    ),
    description:
      "O pedido de nova senha vai para o e-mail cadastrado. O link vale por 1 hora e só pode ser usado uma vez.",
  },
  aluno: {
    kicker: "Recuperação de acesso",
    title: (
      <>
        Volte ao treino
        <br />
        com a sua nova senha.
      </>
    ),
    description:
      "O pedido de nova senha vai para o e-mail cadastrado. O link vale por 1 hora e só pode ser usado uma vez.",
  },
};

export function AuthRecoveryShell({
  children,
  description,
  role,
  roleSwitch,
  title,
}: {
  children: ReactNode;
  description?: string;
  role: RecoveryRole;
  roleSwitch?: ReactNode;
  title: string;
}) {
  const tone = role === "personal" ? "dark" : "light";
  const copy = VISUAL_COPY[role];

  return (
    <main className="auth-vor70 auth-recovery" data-role={role}>
      <section
        className="auth-split-shell"
        aria-label="Recuperação de senha Sulco FitApp"
      >
        <aside className="auth-visual-panel">
          <div
            className={`auth-visual-content ${role === "personal" ? "personal" : "student"}`}
            key={role}
          >
            <span className="auth-visual-kicker">{copy.kicker}</span>
            <h2>{copy.title}</h2>
            <p>{copy.description}</p>
          </div>
        </aside>

        <section className={`auth-form-panel ${tone}`}>
          <div className="auth-form-shell">
            <Link className={`auth-logo ${tone}`} href="/" aria-label="Sulco FitApp">
              {/* biome-ignore lint/performance/noImgElement: brand mark loads without the next/image loader, which breaks without a configured image pipeline */}
              <img
                alt=""
                className="auth-logo-image"
                decoding="async"
                height={181}
                src="/brand/sulco-fitapp-logo.png"
                width={427}
              />
              <span className="auth-sr-only">Sulco FitApp</span>
            </Link>

            {roleSwitch}

            <header className={`auth-heading ${tone}`}>
              <h1 id={AUTH_RECOVERY_HEADING_ID} tabIndex={-1}>
                {title}
              </h1>
              {description ? <p>{description}</p> : null}
            </header>

            {children}
          </div>
        </section>
      </section>
    </main>
  );
}
