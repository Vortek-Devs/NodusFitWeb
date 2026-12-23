"use client";

import {
  IconArrowRight,
  IconCheck,
  IconEye,
  IconEyeOff,
  IconLock,
  IconShieldCheck,
} from "@tabler/icons-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { AuthRecoveryShell } from "@/components/auth/auth-recovery-shell";
import { useMountEffect } from "@/hooks/use-mount-effect";
import { getPasswordStrength, validateNewPassword } from "@/lib/auth/password-policy";
import {
  accessPathForRole,
  parsePasswordResetToken,
  passwordResetRequestPathForRole,
  type RecoveryRole,
} from "@/lib/auth/password-recovery";
import { confirmNodusPasswordReset } from "@/lib/auth/password-recovery-actions";

type ConfirmPhase = "form" | "success" | "invalid-link";

type ConfirmFeedback = { message: string };

export function PasswordResetConfirmClient({
  initialRole,
}: {
  initialRole: RecoveryRole;
}) {
  const role = initialRole;
  const tone = role === "personal" ? "dark" : "light";
  const [tokenRead, setTokenRead] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [phase, setPhase] = useState<ConfirmPhase>("form");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [visiblePassword, setVisiblePassword] = useState(false);
  const [visibleConfirm, setVisibleConfirm] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    password?: string;
    confirmPassword?: string;
  }>({});
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<ConfirmFeedback | null>(null);
  const requestVersion = useRef(0);

  useMountEffect(() => {
    setToken(parsePasswordResetToken(window.location.hash));
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}`,
    );
    setTokenRead(true);
    return () => {
      requestVersion.current += 1;
    };
  });

  const strength = getPasswordStrength(password);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || phase !== "form") return;
    if (!token) {
      setPhase("invalid-link");
      return;
    }

    const errors = validateNewPassword(password, confirmPassword);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;
    setFeedback(null);

    const version = ++requestVersion.current;
    setPending(true);
    const result = await confirmNodusPasswordReset({ token, newPassword: password });
    if (version !== requestVersion.current) return;
    setPending(false);
    if (result.status === "reset") {
      setPassword("");
      setConfirmPassword("");
      setFieldErrors({});
      setPhase("success");
      return;
    }
    if (result.status === "invalid-link") {
      setPassword("");
      setConfirmPassword("");
      setFieldErrors({});
      setPhase("invalid-link");
      return;
    }
    if (result.status === "weak-password") {
      setFieldErrors({ password: result.message });
      return;
    }
    setFeedback({ message: result.message });
  }

  const invalidLink = tokenRead && (phase === "invalid-link" || !token);
  const title =
    phase === "success"
      ? "Senha trocada."
      : invalidLink
        ? "Este link não vale mais."
        : "Crie uma nova senha.";
  const description =
    phase === "success" || invalidLink
      ? undefined
      : "A nova senha precisa de ao menos 8 caracteres. O link vale por 1 hora e só pode ser usado uma vez.";

  return (
    <AuthRecoveryShell role={role} title={title} description={description}>
      {!tokenRead ? (
        <p className={`auth-helper ${tone}`} role="status">
          Verificando o link...
        </p>
      ) : phase === "success" ? (
        <section className="auth-recovery-state" aria-live="polite">
          <div className="auth-result success" role="status">
            <IconCheck aria-hidden="true" />
            <span>
              Todas as sessões abertas foram encerradas. Entre novamente com a nova senha.
            </span>
          </div>
          <Link className={`auth-submit ${tone}`} href={accessPathForRole(role)}>
            <span>Entrar com a nova senha</span>
          </Link>
        </section>
      ) : invalidLink ? (
        <section className="auth-recovery-state" aria-live="polite">
          <Link
            className={`auth-submit ${tone}`}
            href={passwordResetRequestPathForRole(role)}
          >
            <span>Pedir novo link</span>
          </Link>
          <div className="auth-recovery-links">
            <Link className={`auth-forgot ${tone}`} href={accessPathForRole(role)}>
              Voltar ao login
            </Link>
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
            data-invalid={Boolean(fieldErrors.password)}
            htmlFor="password-reset-new-password"
          >
            <span className={`auth-label ${tone}`}>Nova senha</span>
            <span className="auth-input-wrap">
              <IconLock className={`auth-input-icon ${tone}`} aria-hidden="true" />
              <input
                aria-describedby={
                  fieldErrors.password ? "password-reset-new-password-hint" : undefined
                }
                aria-invalid={Boolean(fieldErrors.password)}
                autoComplete="new-password"
                className={`auth-input ${tone}`}
                disabled={pending}
                id="password-reset-new-password"
                name="new-password"
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (fieldErrors.password) {
                    setFieldErrors((current) => ({ ...current, password: undefined }));
                  }
                }}
                placeholder="Mínimo 8 caracteres"
                type={visiblePassword ? "text" : "password"}
                value={password}
              />
              <button
                type="button"
                className={`password-toggle ${tone}`}
                disabled={pending}
                onClick={() => setVisiblePassword((visible) => !visible)}
                aria-label={visiblePassword ? "Ocultar senha" : "Mostrar senha"}
              >
                {visiblePassword ? (
                  <IconEyeOff aria-hidden="true" />
                ) : (
                  <IconEye aria-hidden="true" />
                )}
              </button>
            </span>
            {fieldErrors.password ? (
              <span className="auth-helper error" id="password-reset-new-password-hint">
                {fieldErrors.password}
              </span>
            ) : null}
          </label>

          {password.length > 0 ? (
            <div
              className={`password-strength ${tone} score-${strength.score}`}
              aria-live="polite"
            >
              <div>
                {[1, 2, 3, 4].map((bar) => (
                  <span
                    className={bar <= strength.score ? "active" : ""}
                    key={`reset-strength-${bar}`}
                  />
                ))}
              </div>
              <small>{strength.label}</small>
            </div>
          ) : null}

          <label
            className="auth-field"
            data-invalid={Boolean(fieldErrors.confirmPassword)}
            htmlFor="password-reset-confirm-password"
          >
            <span className={`auth-label ${tone}`}>Confirmar nova senha</span>
            <span className="auth-input-wrap">
              <IconLock className={`auth-input-icon ${tone}`} aria-hidden="true" />
              <input
                aria-describedby={
                  fieldErrors.confirmPassword
                    ? "password-reset-confirm-password-hint"
                    : undefined
                }
                aria-invalid={Boolean(fieldErrors.confirmPassword)}
                autoComplete="new-password"
                className={`auth-input ${tone}`}
                disabled={pending}
                id="password-reset-confirm-password"
                name="confirm-password"
                onChange={(event) => {
                  setConfirmPassword(event.target.value);
                  if (fieldErrors.confirmPassword) {
                    setFieldErrors((current) => ({
                      ...current,
                      confirmPassword: undefined,
                    }));
                  }
                }}
                placeholder="Mínimo 8 caracteres"
                type={visibleConfirm ? "text" : "password"}
                value={confirmPassword}
              />
              <button
                type="button"
                className={`password-toggle ${tone}`}
                disabled={pending}
                onClick={() => setVisibleConfirm((visible) => !visible)}
                aria-label={
                  visibleConfirm
                    ? "Ocultar confirmação de senha"
                    : "Mostrar confirmação de senha"
                }
              >
                {visibleConfirm ? (
                  <IconEyeOff aria-hidden="true" />
                ) : (
                  <IconEye aria-hidden="true" />
                )}
              </button>
            </span>
            {fieldErrors.confirmPassword ? (
              <span
                className="auth-helper error"
                id="password-reset-confirm-password-hint"
              >
                {fieldErrors.confirmPassword}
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
              {pending ? "Criando senha..." : "Criar nova senha"}
              {!pending ? <IconArrowRight aria-hidden="true" /> : null}
            </span>
          </button>

          <div className="auth-recovery-links">
            <Link className={`auth-forgot ${tone}`} href={accessPathForRole(role)}>
              Voltar ao login
            </Link>
          </div>
        </form>
      )}
    </AuthRecoveryShell>
  );
}
