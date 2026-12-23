"use client";

import {
  IconArrowRight,
  IconCheck,
  IconMail,
  IconRun,
  IconShieldCheck,
  IconUser,
} from "@tabler/icons-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { AuthRecoveryShell } from "@/components/auth/auth-recovery-shell";
import { useMountEffect } from "@/hooks/use-mount-effect";
import { isEmail } from "@/lib/auth/password-policy";
import { accessPathForRole, type RecoveryRole } from "@/lib/auth/password-recovery";
import {
  PASSWORD_RESET_REQUEST_RECEIVED_MESSAGE,
  requestNodusPasswordReset,
} from "@/lib/auth/password-recovery-actions";

type RequestFeedback = { message: string };

export function PasswordResetRequestClient({
  initialRole,
}: {
  initialRole: RecoveryRole;
}) {
  const [role, setRole] = useState<RecoveryRole>(initialRole);
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [pending, setPending] = useState(false);
  const [received, setReceived] = useState(false);
  const [feedback, setFeedback] = useState<RequestFeedback | null>(null);
  const requestVersion = useRef(0);

  useMountEffect(() => () => {
    requestVersion.current += 1;
  });

  const tone = role === "personal" ? "dark" : "light";
  const loginPath = accessPathForRole(role);

  function changeRole(nextRole: RecoveryRole) {
    if (pending || nextRole === role) return;
    requestVersion.current += 1;
    setRole(nextRole);
    setEmailError("");
    setFeedback(null);
  }

  function handleUseAnotherEmail() {
    if (pending) return;
    requestVersion.current += 1;
    setReceived(false);
    setFeedback(null);
    setEmailError("");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || received) return;
    const normalizedEmail = email.trim();
    if (!isEmail(normalizedEmail)) {
      setEmailError("Informe um email válido.");
      return;
    }

    setEmailError("");
    setFeedback(null);
    const version = ++requestVersion.current;
    setPending(true);
    const result = await requestNodusPasswordReset(normalizedEmail);
    if (version !== requestVersion.current) return;
    setPending(false);
    if (result.status === "received") {
      setReceived(true);
      return;
    }
    setFeedback({ message: result.message });
  }

  return (
    <AuthRecoveryShell
      role={role}
      title={received ? "Confira seu e-mail." : "Recupere sua senha."}
      description={
        received
          ? undefined
          : "Informe o e-mail da sua conta. Se ele estiver cadastrado, você recebe um link para criar uma nova senha."
      }
      roleSwitch={
        received ? undefined : (
          <fieldset className="auth-role-toggle">
            <legend className="auth-sr-only">Escolha o tipo de acesso</legend>
            <span className={`auth-role-pill ${role}`} />
            <button
              type="button"
              className={role === "personal" ? "active" : ""}
              aria-pressed={role === "personal"}
              onClick={() => changeRole("personal")}
            >
              <IconUser aria-hidden="true" />
              Personal
            </button>
            <button
              type="button"
              className={role === "aluno" ? "active" : ""}
              aria-pressed={role === "aluno"}
              onClick={() => changeRole("aluno")}
            >
              <IconRun aria-hidden="true" />
              Aluno
            </button>
          </fieldset>
        )
      }
    >
      {received ? (
        <section className="auth-recovery-state" aria-live="polite">
          <div className="auth-result success" role="status">
            <IconCheck aria-hidden="true" />
            <span>{PASSWORD_RESET_REQUEST_RECEIVED_MESSAGE}</span>
          </div>
          <p className={`auth-helper ${tone}`}>Confira também a caixa de spam.</p>
          <Link className={`auth-submit ${tone}`} href={loginPath}>
            <span>Voltar ao login</span>
          </Link>
          <div className="auth-recovery-links">
            <button
              className={`auth-forgot ${tone}`}
              type="button"
              onClick={handleUseAnotherEmail}
            >
              Usar outro e-mail
            </button>
          </div>
        </section>
      ) : (
        <form
          className="auth-form"
          noValidate
          onSubmit={(event) => {
            void handleSubmit(event);
          }}
        >
          <label
            className="auth-field"
            data-invalid={Boolean(emailError)}
            htmlFor="password-reset-email"
          >
            <span className={`auth-label ${tone}`}>Email</span>
            <span className="auth-input-wrap">
              <span className={`auth-input-icon ${tone}`}>
                <IconMail aria-hidden="true" />
              </span>
              <input
                aria-describedby={emailError ? "password-reset-email-hint" : undefined}
                aria-invalid={Boolean(emailError)}
                autoComplete="email"
                className={`auth-input ${tone}`}
                disabled={pending}
                id="password-reset-email"
                name="email"
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (emailError) setEmailError("");
                }}
                placeholder="voce@exemplo.com"
                required
                type="email"
                value={email}
              />
            </span>
            {emailError ? (
              <span className="auth-helper error" id="password-reset-email-hint">
                {emailError}
              </span>
            ) : null}
          </label>

          {feedback ? (
            <div className="auth-result error" role="alert">
              <IconShieldCheck aria-hidden="true" />
              <span>{feedback.message}</span>
            </div>
          ) : null}

          <button
            className={`auth-submit ${tone}`}
            type="submit"
            aria-busy={pending}
            disabled={pending}
          >
            {pending ? <span className="auth-spinner" aria-hidden="true" /> : null}
            <span>
              {pending ? "Enviando..." : "Enviar link de recuperação"}
              {!pending ? <IconArrowRight aria-hidden="true" /> : null}
            </span>
          </button>

          <div className="auth-recovery-links">
            <Link className={`auth-forgot ${tone}`} href={loginPath}>
              Voltar ao login
            </Link>
          </div>
        </form>
      )}
    </AuthRecoveryShell>
  );
}
