"use client";

import {
  IconAlertCircle,
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconChevronRight,
  IconEye,
  IconEyeOff,
  IconLock,
  IconMail,
} from "@tabler/icons-react";
import { type FormEvent, useState } from "react";
import { InstallAppCta } from "@/components/pwa/install/install-cta";
import { navigateWhenPwaOpeningDone } from "@/components/pwa/opening/opening-gate";
import { clearServiceWorkerCaches } from "@/features/student/student-navigation";
import {
  type AccessAccountState,
  getAccessAccountState,
} from "@/lib/auth/access-account";
import { readCanonicalMe, requestVerificationEmail } from "@/lib/auth/access-actions";
import { isEmail } from "@/lib/auth/password-policy";
import { authClient } from "@/lib/auth-client";
import {
  ACCESS_HEADING_ID,
  type AccessAuthFlow,
  type AccessFlowProps,
  getInviteMessage,
  isCredentialFailureResponse,
  resolveAccessAccount,
  SessionCompletion,
  type SubmitTarget,
  safeVerificationCallback,
  togglePassword,
  useAccessAuthFlow,
} from "./access-shared";

type AccessPwaClientProps = AccessFlowProps;
type PwaView = "signin" | "register-personal" | "invite-code" | "invite-confirmed";
type UnverifiedState = Extract<AccessAccountState, { kind: "email-unverified" }>;

function initialPwaView(props: AccessPwaClientProps): PwaView {
  if (props.initialRole === "aluno" && props.token !== undefined) {
    return props.invite.status === "valid" ? "invite-confirmed" : "invite-code";
  }
  if (props.oauthFlow === "signup" || props.oauthError === "signup_disabled") {
    return "register-personal";
  }
  return "signin";
}

/**
 * Acesso do PWA instalado (/acesso-pwa): mesma lógica de autenticação de /acesso
 * (useAccessAuthFlow + SessionCompletion), com o visual escuro das telas do App:
 * Entrar, cadastro de Personal em 3 etapas, convite de aluno, 5 estados de conta e
 * recuperação de senha em /recuperar-senha.
 */
export function AccessPwaClient(props: AccessPwaClientProps) {
  const flow = useAccessAuthFlow({
    ...props,
    navigate: (url) =>
      navigateWhenPwaOpeningDone(url, (target) => window.location.assign(target)),
  });
  const [view, setView] = useState<PwaView>(() => initialPwaView(props));
  const [inviteCode, setInviteCode] = useState(props.token ?? "");
  const [inviteCodeError, setInviteCodeError] = useState("");
  const [accountState, setAccountState] = useState<AccessAccountState | null>(null);
  const [suppressSessionGate, setSuppressSessionGate] = useState(false);
  const [accountFeedback, setAccountFeedback] = useState("");
  const [resending, setResending] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");

  const sessionUser = flow.session.data?.user;
  const sessionReady = !flow.session.isPending && Boolean(sessionUser);
  const stateMode = Boolean(props.accountError) || Boolean(props.verificationPending);
  const showSessionGate =
    !suppressSessionGate &&
    sessionReady &&
    !flow.submitting &&
    !flow.result &&
    !accountState;

  const inviteError =
    flow.token !== undefined &&
    flow.invite.status !== "valid" &&
    flow.invite.status !== "missing"
      ? getInviteMessage(flow.invite.status)
      : null;

  async function signOutAndReturn() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const { error } = await authClient.signOut();
      if (error) {
        // Sem confirmação de saída, a sessão pode seguir ativa: mantém a tela e
        // permite nova tentativa em vez de recarregar a mesma falha.
        setSignOutError("Não foi possível sair. Tente novamente.");
        return;
      }
      setSignOutError("");
      // sai da página do treino guardada (HTML personalizado); falha não impede a saída
      await clearServiceWorkerCaches();
      window.location.replace("/acesso-pwa");
    } catch {
      setSignOutError("Não foi possível sair. Tente novamente.");
    } finally {
      setSigningOut(false);
    }
  }

  async function handleAccountResend(state: UnverifiedState) {
    if (resending) return;
    setResending(true);
    setAccountFeedback("");
    const callbackURL =
      safeVerificationCallback(state.role, props.token) ??
      "/acesso?perfil=aluno&emailVerificado=1";
    try {
      const response = await requestVerificationEmail(state.email, callbackURL);
      setAccountFeedback(response.message);
    } catch {
      setAccountFeedback("Não foi possível solicitar um novo e-mail. Tente novamente.");
    } finally {
      setResending(false);
    }
  }

  async function handleRecheck(sessionUserId: string) {
    if (rechecking) return;
    setRechecking(true);
    setAccountFeedback("");
    const read = await readCanonicalMe(sessionUserId);
    if (read.status !== "ok") {
      setAccountFeedback(
        "Não foi possível confirmar seu cadastro agora. Tente novamente.",
      );
      setRechecking(false);
      return;
    }
    const state = getAccessAccountState(read.me);
    if (state.kind === "ready") {
      navigateWhenPwaOpeningDone(state.destination, (url) =>
        window.location.replace(url),
      );
      return;
    }
    if (state.kind === "personal-incomplete") {
      setAccountFeedback(
        "Seu cadastro ainda está incompleto. Complete no site e tente novamente.",
      );
    } else {
      setAccountState(state);
    }
    setRechecking(false);
  }

  function goToSignIn() {
    flow.retryFromResult();
    flow.setFieldErrors({});
    setInviteCodeError("");
    setView("signin");
  }

  function goToInviteCode() {
    flow.retryFromResult();
    flow.setFieldErrors({});
    setInviteCodeError("");
    setInviteCode(flow.token ?? "");
    setView("invite-code");
  }

  function goToPersonalRegister() {
    flow.changeTab("register");
    setView("register-personal");
  }

  function handleOpenCreateAccount() {
    if (flow.activeRole === "aluno") {
      if (flow.invite.status === "valid" && flow.token) {
        flow.changeTab("register");
        setView("invite-confirmed");
      } else {
        goToInviteCode();
      }
      return;
    }
    goToPersonalRegister();
  }

  function submitInviteCode() {
    const code = inviteCode.trim();
    if (!code) {
      setInviteCodeError("Confira o código recebido e tente novamente.");
      return;
    }
    setInviteCodeError("");
    window.location.assign(`/acesso-pwa?perfil=aluno&token=${encodeURIComponent(code)}`);
  }

  function handleResultAction(target: SubmitTarget, action: "create" | "retry") {
    if (action === "retry") {
      flow.retryFromResult();
      return;
    }
    flow.createAccountFromLogin(target);
    if (flow.activeRole === "aluno") {
      setView(
        flow.invite.status === "valid" && flow.token ? "invite-confirmed" : "invite-code",
      );
    } else {
      setView("register-personal");
    }
  }

  function openInviteFromState() {
    setAccountState(null);
    setSuppressSessionGate(true);
    setAccountFeedback("");
    setInviteCodeError("");
    setInviteCode("");
    setView("invite-code");
  }

  function openOnboarding() {
    navigateWhenPwaOpeningDone("/onboarding", (url) => window.location.assign(url));
  }

  return (
    <main
      className="acesso-pwa-main"
      data-pwa-access-content=""
      data-role={flow.activeRole}
    >
      <div className="acesso-pwa-screen">
        <p
          className="acesso-pwa-sr-only"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          {flow.stepAnnouncement}
        </p>

        {signOutError ? (
          <div className="acesso-pwa-result error" role="alert">
            <span>{signOutError}</span>
            <button
              className="acesso-pwa-result-action"
              disabled={signingOut}
              onClick={() => void signOutAndReturn()}
              type="button"
            >
              Tentar sair novamente
            </button>
          </div>
        ) : null}

        {accountState ? (
          <AccountStateScreen
            feedback={accountFeedback}
            onOpenInvite={openInviteFromState}
            onOpenOnboarding={openOnboarding}
            onRecheck={handleRecheck}
            onResend={handleAccountResend}
            onSignOut={signOutAndReturn}
            rechecking={rechecking}
            resending={resending}
            sessionUserId={sessionUser?.id ?? ""}
            state={accountState}
          />
        ) : showSessionGate && sessionUser ? (
          <section aria-label="Confirmação de acesso" className="acesso-pwa-session">
            <PwaBrandLogo />
            <div className="acesso-pwa-card acesso-pwa-session-card">
              <SessionCompletion
                key={`${sessionUser.id}:${flow.token ?? ""}`}
                attempts={flow.inviteAttempts}
                errorClassName="acesso-pwa-result error"
                onAccountState={(state) => {
                  if (!suppressSessionGate) setAccountState(state);
                }}
                onSignOut={signOutAndReturn}
                resolveAccess={(sessionUserId) =>
                  resolveAccessAccount(sessionUserId, {
                    personalIncompleteAsState: stateMode,
                  })
                }
                resultClassName="acesso-pwa-result"
                actionClassName="acesso-pwa-result-action"
                sessionUserId={sessionUser.id}
                token={flow.token}
                verifiedCallback={props.emailVerifiedCallback ?? false}
              />
            </div>
          </section>
        ) : flow.verification?.status === "verification-required" && view !== "signin" ? (
          <VerificationScreen flow={flow} onBack={goToSignIn} />
        ) : view === "invite-code" ? (
          <InviteCodeScreen
            code={inviteCode}
            codeError={inviteCodeError}
            inviteError={inviteError}
            onBack={goToSignIn}
            onCodeChange={(value) => {
              setInviteCode(value);
              setInviteCodeError("");
            }}
            onSubmit={submitInviteCode}
          />
        ) : view === "invite-confirmed" &&
          flow.invite.status === "valid" &&
          flow.token ? (
          <InviteConfirmedScreen
            flow={flow}
            onResultAction={handleResultAction}
            onSwitchToSignIn={goToSignIn}
          />
        ) : view === "register-personal" ? (
          <PersonalRegisterScreen
            flow={flow}
            onBack={goToSignIn}
            onResultAction={handleResultAction}
          />
        ) : (
          <SignInScreen
            flow={flow}
            onOpenCreateAccount={handleOpenCreateAccount}
            onOpenInviteCode={goToInviteCode}
            onResultAction={handleResultAction}
          />
        )}
      </div>
    </main>
  );
}

function SignInScreen({
  flow,
  onOpenCreateAccount,
  onOpenInviteCode,
  onResultAction,
}: {
  flow: AccessAuthFlow;
  onOpenCreateAccount: () => void;
  onOpenInviteCode: () => void;
  onResultAction: (target: SubmitTarget, action: "create" | "retry") => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const isStudent = flow.activeRole === "aluno";
  const busy = Boolean(flow.submitting);
  const pending =
    flow.submitting === "personal-login" || flow.submitting === "student-login";
  const verificationFromResult = flow.result?.response.status === "verification-required";
  const accountAlert =
    flow.accountError === "conta-indisponivel"
      ? "Sua conta está indisponível. Entre em contato com o suporte."
      : flow.accountError === "acesso-negado"
        ? "Você não tem permissão para acessar esta área."
        : null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedEmail = email.trim();
    let invalid = false;
    if (!isEmail(trimmedEmail)) {
      setEmailError("E-mail inválido");
      invalid = true;
    }
    if (!password) {
      setPasswordError("Informe sua senha");
      invalid = true;
    }
    if (invalid) return;

    const formData = new FormData();
    if (isStudent) {
      formData.set("student-login-email", trimmedEmail);
      formData.set("student-login-password", password);
      await flow.submitStudentLogin(formData);
    } else {
      formData.set("personal-login-email", trimmedEmail);
      formData.set("personal-login-password", password);
      await flow.submitPersonalLogin(formData);
    }
  }

  async function handleGoogle() {
    if (isStudent) await flow.submitStudentGoogleLogin();
    else await flow.submitGoogleLogin();
  }

  const forgotHref = `/recuperar-senha?perfil=${isStudent ? "aluno" : "personal"}`;

  return (
    <section aria-label="Acesso Sulco FitApp">
      <header className="acesso-pwa-hero">
        <PwaBrandLogo />
        <h1
          aria-label="Acesse sua conta"
          className="acesso-pwa-title"
          id={ACCESS_HEADING_ID}
          tabIndex={-1}
        >
          <span>ACESSE SUA</span>
          <span>CONTA.</span>
        </h1>
        <p className="acesso-pwa-subtitle">
          Entre para acompanhar treinos, alunos e evolução.
        </p>
      </header>

      <div className="acesso-pwa-card">
        <form
          className="acesso-pwa-form"
          noValidate
          onSubmit={(event) => void handleSubmit(event)}
        >
          {accountAlert ? <PwaErrorBanner message={accountAlert} /> : null}
          {flow.oauthNotice && !flow.result ? (
            <p
              className={`acesso-pwa-notice ${flow.oauthNotice.tone === "alert" ? "error" : ""}`}
              role={flow.oauthNotice.tone === "alert" ? "alert" : "status"}
            >
              {flow.oauthNotice.message}
            </p>
          ) : null}
          <ResultBlock flow={flow} onAction={onResultAction} />
          <div
            className="acesso-pwa-field"
            data-invalid={emailError ? "true" : undefined}
          >
            <label className="acesso-pwa-label" htmlFor="pwa-login-email">
              E-mail
            </label>
            <div className="acesso-pwa-input-wrap">
              <IconMail aria-hidden="true" size={24} />
              <input
                autoCapitalize="none"
                autoComplete="email"
                className="acesso-pwa-input"
                disabled={busy}
                id="pwa-login-email"
                inputMode="email"
                onChange={(event) => {
                  setEmail(event.target.value);
                  setEmailError("");
                }}
                placeholder="voce@exemplo.com"
                type="email"
                value={email}
              />
            </div>
            {emailError ? (
              <span className="acesso-pwa-error-text" role="alert">
                {emailError}
              </span>
            ) : null}
          </div>
          <div
            className="acesso-pwa-field"
            data-invalid={passwordError ? "true" : undefined}
          >
            <label className="acesso-pwa-label" htmlFor="pwa-login-password">
              Senha
            </label>
            <div className="acesso-pwa-input-wrap">
              <IconLock aria-hidden="true" size={24} />
              <input
                autoComplete="current-password"
                className="acesso-pwa-input"
                disabled={busy}
                id="pwa-login-password"
                onChange={(event) => {
                  setPassword(event.target.value);
                  setPasswordError("");
                }}
                placeholder="Digite sua senha"
                type={showPassword ? "text" : "password"}
                value={password}
              />
              <button
                aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                className="acesso-pwa-eye"
                disabled={busy}
                onClick={() => setShowPassword((current) => !current)}
                type="button"
              >
                {showPassword ? (
                  <IconEyeOff aria-hidden="true" size={24} />
                ) : (
                  <IconEye aria-hidden="true" size={24} />
                )}
              </button>
            </div>
            {passwordError ? (
              <span className="acesso-pwa-error-text" role="alert">
                {passwordError}
              </span>
            ) : null}
          </div>
          <a className="acesso-pwa-forgot" href={forgotHref}>
            Esqueci minha senha
          </a>
          <button
            aria-busy={pending || undefined}
            className="acesso-pwa-submit"
            disabled={busy}
            type="submit"
          >
            <span>{pending ? "Entrando..." : "Entrar"}</span>
            <span aria-hidden="true" className="acesso-pwa-submit-arrow">
              {pending ? (
                <span className="acesso-pwa-spinner" />
              ) : (
                <IconArrowRight size={24} />
              )}
            </span>
          </button>
        </form>

        {pending ? (
          <p className="acesso-pwa-validating" role="status">
            Validando seu acesso com segurança.
          </p>
        ) : (
          <div className="acesso-pwa-note">
            <span className="acesso-pwa-note-line" />
            <small>ou continue com</small>
            <span className="acesso-pwa-note-line" />
          </div>
        )}
      </div>

      <button
        className="acesso-pwa-google"
        disabled={busy}
        onClick={() => void handleGoogle()}
        type="button"
      >
        <GoogleIcon />
        <span>Continuar com Google</span>
      </button>

      {flow.verification?.status === "verification-required" &&
      (verificationFromResult || !flow.session.data?.user) ? (
        <div className="acesso-pwa-confirm-wrap">
          <ConfirmEmailCard
            disabled={busy}
            email={flow.verification.email}
            feedback={flow.verificationFeedback}
            isResending={flow.submitting === "verification-resend"}
            onBackToLogin={() => flow.retryFromResult()}
            onResend={() => void flow.handleResend()}
          />
        </div>
      ) : null}

      <button
        className="acesso-pwa-invite-link"
        disabled={busy}
        onClick={onOpenInviteCode}
        type="button"
      >
        <span>Recebeu um convite?</span>
        <strong>Validar convite</strong>
        <IconChevronRight aria-hidden="true" size={24} />
      </button>

      <div className="acesso-pwa-signup-row">
        <span>Não tem conta?</span>
        <button
          className="acesso-pwa-link"
          disabled={busy}
          onClick={onOpenCreateAccount}
          type="button"
        >
          Criar conta
        </button>
      </div>

      <LegalLine />
      <InstallAppCta tone="dark" />
    </section>
  );
}

function InviteCodeScreen({
  code,
  codeError,
  inviteError,
  onBack,
  onCodeChange,
  onSubmit,
}: {
  code: string;
  codeError: string;
  inviteError: { title: string; description: string } | null;
  onBack: () => void;
  onCodeChange: (value: string) => void;
  onSubmit: () => void;
}) {
  return (
    <section aria-label="Validar convite">
      <PwaAccessHeading
        backLabel="Voltar"
        first="VOCÊ FOI"
        label="Você foi convidado"
        onBack={onBack}
        second="CONVIDADO."
        subtitle="É o código que vem no link enviado pelo seu personal."
      />
      <div className="acesso-pwa-edge">
        <div className="acesso-pwa-edge-card">
          {inviteError ? (
            <PwaErrorBanner
              message={inviteError.description}
              title="Não foi possível validar o convite."
            />
          ) : null}
          <div className="acesso-pwa-field" data-invalid={codeError ? "true" : undefined}>
            <label className="acesso-pwa-label" htmlFor="pwa-invite-code">
              Código do convite
            </label>
            <div className="acesso-pwa-input-wrap">
              <input
                autoCapitalize="none"
                className="acesso-pwa-input acesso-pwa-input-plain"
                id="pwa-invite-code"
                onChange={(event) => onCodeChange(event.target.value)}
                placeholder="Cole o código do convite"
                type="text"
                value={code}
              />
            </div>
            {codeError ? (
              <span className="acesso-pwa-error-text" role="alert">
                {codeError}
              </span>
            ) : null}
          </div>
        </div>
        <div className="acesso-pwa-edge-action">
          <button
            className="acesso-pwa-button"
            disabled={!code.trim()}
            onClick={onSubmit}
            type="button"
          >
            Validar convite
          </button>
        </div>
      </div>

      <div className="acesso-pwa-info">
        <span className="acesso-pwa-kicker">O QUE ACONTECE DEPOIS</span>
        <p>
          Depois de validar, você cria sua conta e passa a ver os treinos do seu personal.
        </p>
      </div>

      <LegalLine />
      <InstallAppCta tone="dark" />
    </section>
  );
}

function InviteConfirmedScreen({
  flow,
  onResultAction,
  onSwitchToSignIn,
}: {
  flow: AccessAuthFlow;
  onResultAction: (target: SubmitTarget, action: "create" | "retry") => void;
  onSwitchToSignIn: () => void;
}) {
  const busy = Boolean(flow.submitting);
  return (
    <section aria-label="Convite confirmado">
      <PwaAccessHeading
        first="VOCÊ FOI"
        label="Você foi convidado"
        second="CONVIDADO."
        subtitle="É o código que vem no link enviado pelo seu personal."
      />
      <div className="acesso-pwa-edge">
        <div className="acesso-pwa-edge-card">
          <ResultBlock flow={flow} onAction={onResultAction} />
          <div>
            <p className="acesso-pwa-confirm-title">Convite confirmado</p>
            <p className="acesso-pwa-confirm-text">
              {flow.invite.personal?.name ?? "Seu personal"} convidou você para treinar.
            </p>
          </div>
          <button
            className="acesso-pwa-google acesso-pwa-google-inset"
            disabled={busy || !flow.canRegisterStudent}
            onClick={() => void flow.submitStudentGoogleRegister()}
            type="button"
          >
            <GoogleIcon />
            <span>Criar conta com Google</span>
          </button>
          <div className="acesso-pwa-divider">
            <span />
            <small>ou crie com e-mail</small>
            <span />
          </div>
          <form
            className="acesso-pwa-form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void flow.submitStudentRegister();
            }}
          >
            <TextField
              disabled={busy || !flow.canRegisterStudent}
              error={flow.fieldErrors.studentName}
              id="pwa-student-name"
              label="Nome completo"
              onChange={(value) => flow.setStudentField("name", value)}
              placeholder="Seu nome"
              value={flow.studentForm.name}
            />
            <TextField
              autoComplete="email"
              disabled={busy || !flow.canRegisterStudent}
              error={flow.fieldErrors.studentEmail}
              id="pwa-student-email"
              label="E-mail"
              onChange={(value) => flow.setStudentField("email", value)}
              placeholder="aluno@exemplo.com"
              type="email"
              value={flow.studentForm.email}
            />
            <PasswordTextField
              autoComplete="new-password"
              disabled={busy || !flow.canRegisterStudent}
              error={flow.fieldErrors.studentPassword}
              id="pwa-student-password"
              label="Senha"
              onChange={(value) => flow.setStudentField("password", value)}
              onToggle={() => togglePassword("studentRegister", flow.setVisiblePasswords)}
              placeholder="Mínimo de 8 caracteres"
              value={flow.studentForm.password}
              visible={Boolean(flow.visiblePasswords.studentRegister)}
            />
            <PasswordStrength strength={flow.studentStrength} />
            <PasswordTextField
              autoComplete="new-password"
              disabled={busy || !flow.canRegisterStudent}
              error={flow.fieldErrors.studentConfirmPassword}
              id="pwa-student-confirm-password"
              label="Confirmar senha"
              onChange={(value) => flow.setStudentField("confirmPassword", value)}
              onToggle={() => togglePassword("studentConfirm", flow.setVisiblePasswords)}
              placeholder="Mínimo de 8 caracteres"
              value={flow.studentForm.confirmPassword}
              visible={Boolean(flow.visiblePasswords.studentConfirm)}
            />
            <button
              className="acesso-pwa-button"
              disabled={busy || !flow.canRegisterStudent}
              type="submit"
            >
              {flow.submitting === "student-register"
                ? "Criando conta..."
                : "Criar conta de aluno"}
            </button>
          </form>
        </div>
        <div className="acesso-pwa-edge-action">
          <button
            className="acesso-pwa-button outline"
            disabled={busy}
            onClick={onSwitchToSignIn}
            type="button"
          >
            Já tenho conta
          </button>
        </div>
      </div>
      <LegalLine />
      <InstallAppCta tone="dark" />
    </section>
  );
}

function PersonalRegisterScreen({
  flow,
  onBack,
  onResultAction,
}: {
  flow: AccessAuthFlow;
  onBack: () => void;
  onResultAction: (target: SubmitTarget, action: "create" | "retry") => void;
}) {
  const busy = Boolean(flow.submitting);
  const step = flow.personalStep;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 3) void flow.submitPersonalRegister();
    else flow.nextPersonalStep();
  }

  return (
    <section aria-label="Criar conta">
      <PwaAccessHeading
        backLabel="Voltar"
        first="CRIE SUA"
        label="Crie sua conta"
        onBack={onBack}
        second="CONTA."
        subtitle="Configure seu perfil profissional em três etapas guiadas."
      />
      <div className="acesso-pwa-card acesso-pwa-register-card">
        <form className="acesso-pwa-form" noValidate onSubmit={handleSubmit}>
          <ProgressDots step={step} total={3} />
          {flow.oauthNotice && !flow.result ? (
            <p
              className={`acesso-pwa-notice ${flow.oauthNotice.tone === "alert" ? "error" : ""}`}
              role={flow.oauthNotice.tone === "alert" ? "alert" : "status"}
            >
              {flow.oauthNotice.message}
            </p>
          ) : null}
          <ResultBlock flow={flow} onAction={onResultAction} />

          {step === 1 ? (
            <>
              <button
                className="acesso-pwa-google acesso-pwa-google-inset"
                disabled={busy}
                onClick={() => void flow.startGoogleRegister()}
                type="button"
              >
                <GoogleIcon />
                <span>Criar conta com Google</span>
              </button>
              <div className="acesso-pwa-divider">
                <span />
                <small>ou preencha os dados</small>
                <span />
              </div>
              <div className="acesso-pwa-grid">
                <TextField
                  disabled={busy}
                  error={flow.fieldErrors.firstName}
                  id="pwa-register-first-name"
                  label="Nome"
                  onChange={(value) => flow.setPersonalField("firstName", value)}
                  placeholder="Marcos"
                  value={flow.personalRegister.firstName}
                />
                <TextField
                  disabled={busy}
                  error={flow.fieldErrors.lastName}
                  id="pwa-register-last-name"
                  label="Sobrenome"
                  onChange={(value) => flow.setPersonalField("lastName", value)}
                  placeholder="Pereira"
                  value={flow.personalRegister.lastName}
                />
              </div>
              <TextField
                autoComplete="email"
                disabled={busy}
                error={flow.fieldErrors.personalEmail}
                id="pwa-register-email"
                label="Email profissional"
                onChange={(value) => flow.setPersonalField("email", value)}
                placeholder="personal@exemplo.com"
                type="email"
                value={flow.personalRegister.email}
              />
              <button className="acesso-pwa-button" disabled={busy} type="submit">
                Continuar
                <IconArrowRight aria-hidden="true" size={22} />
              </button>
            </>
          ) : null}

          {step === 2 ? (
            <>
              <p className="acesso-pwa-helper">
                Dados profissionais serão solicitados no onboarding, após confirmar sua
                conta.
              </p>
              <div className="acesso-pwa-actions">
                <button
                  className="acesso-pwa-button outline"
                  disabled={busy}
                  onClick={() => flow.setPersonalStep(1)}
                  type="button"
                >
                  <IconArrowLeft aria-hidden="true" size={22} />
                  Voltar
                </button>
                <button className="acesso-pwa-button" disabled={busy} type="submit">
                  Continuar
                  <IconArrowRight aria-hidden="true" size={22} />
                </button>
              </div>
            </>
          ) : null}

          {step === 3 ? (
            <>
              <PasswordTextField
                autoComplete="new-password"
                disabled={busy}
                error={flow.fieldErrors.password}
                id="pwa-register-password"
                label="Senha"
                onChange={(value) => flow.setPersonalField("password", value)}
                onToggle={() =>
                  togglePassword("personalRegister", flow.setVisiblePasswords)
                }
                placeholder="Mínimo 8 caracteres"
                value={flow.personalRegister.password}
                visible={Boolean(flow.visiblePasswords.personalRegister)}
              />
              <PasswordStrength strength={flow.personalStrength} />
              <PasswordTextField
                autoComplete="new-password"
                disabled={busy}
                error={flow.fieldErrors.confirmPassword}
                id="pwa-register-confirm-password"
                label="Confirmar senha"
                onChange={(value) => flow.setPersonalField("confirmPassword", value)}
                onToggle={() =>
                  togglePassword("personalConfirm", flow.setVisiblePasswords)
                }
                placeholder="Mínimo 8 caracteres"
                value={flow.personalRegister.confirmPassword}
                visible={Boolean(flow.visiblePasswords.personalConfirm)}
              />
              <div className="acesso-pwa-actions">
                <button
                  className="acesso-pwa-button outline"
                  disabled={busy}
                  onClick={() => flow.setPersonalStep(2)}
                  type="button"
                >
                  <IconArrowLeft aria-hidden="true" size={22} />
                  Voltar
                </button>
                <button className="acesso-pwa-button" disabled={busy} type="submit">
                  {flow.submitting === "personal-register"
                    ? "Processando"
                    : "Criar conta"}
                </button>
              </div>
            </>
          ) : null}
        </form>
      </div>
      <InstallAppCta tone="dark" />
    </section>
  );
}

function AccountStateScreen({
  feedback,
  onOpenInvite,
  onOpenOnboarding,
  onRecheck,
  onResend,
  onSignOut,
  rechecking,
  resending,
  sessionUserId,
  state,
}: {
  feedback: string;
  onOpenInvite: () => void;
  onOpenOnboarding: () => void;
  onRecheck: (sessionUserId: string) => Promise<void>;
  onResend: (state: UnverifiedState) => Promise<void>;
  onSignOut: () => Promise<void>;
  rechecking: boolean;
  resending: boolean;
  sessionUserId: string;
  state: AccessAccountState;
}) {
  if (state.kind === "banned" || state.kind === "inactive") {
    const banned = state.kind === "banned";
    return (
      <section aria-label={banned ? "Conta bloqueada" : "Conta desativada"}>
        <PwaAccessHeading
          first="ESTA CONTA ESTÁ"
          label={banned ? "Esta conta está bloqueada." : "Esta conta está desativada."}
          second={banned ? "BLOQUEADA." : "DESATIVADA."}
        />
        <div className="acesso-pwa-state-actions">
          <button
            className="acesso-pwa-button"
            onClick={() => void onSignOut()}
            type="button"
          >
            Voltar para o login
          </button>
        </div>
      </section>
    );
  }

  if (state.kind === "email-unverified") {
    return (
      <section aria-label="Confirme seu e-mail">
        <PwaAccessHeading
          first="CONFIRME"
          label="Confirme seu e-mail"
          second="SEU E-MAIL."
          subtitle={`Enviamos um link para ${state.email}. Abra o link para liberar seu acesso.`}
        />
        <div className="acesso-pwa-confirm-wrap">
          <ConfirmEmailCard
            disabled={false}
            email={state.email}
            feedback={feedback}
            isResending={resending}
            onBackToLogin={() => void onSignOut()}
            onResend={() => void onResend(state)}
            showHeading={false}
          />
        </div>
        <LegalLine />
      </section>
    );
  }

  if (state.kind === "personal-incomplete") {
    return (
      <section aria-label="Falta completar seu cadastro">
        <PwaAccessHeading
          first="FALTA COMPLETAR"
          label="Falta completar seu cadastro"
          second="SEU CADASTRO."
          subtitle={
            state.missingFields.length > 0
              ? `Campos que faltam: ${state.missingFields.join(", ")}.`
              : undefined
          }
        />
        <div className="acesso-pwa-edge">
          <div className="acesso-pwa-edge-card">
            {feedback ? (
              <p className="acesso-pwa-result error" role="alert">
                {feedback}
              </p>
            ) : null}
            <button
              className="acesso-pwa-button"
              onClick={() => void onOpenOnboarding()}
              type="button"
            >
              Completar cadastro
            </button>
          </div>
          <div className="acesso-pwa-edge-action">
            <button
              className="acesso-pwa-button outline"
              disabled={rechecking}
              onClick={() => void onRecheck(sessionUserId)}
              type="button"
            >
              {rechecking ? "Consultando..." : "Já completei"}
            </button>
          </div>
        </div>
        <div className="acesso-pwa-state-link">
          <button
            className="acesso-pwa-link acesso-pwa-link-neutral"
            onClick={() => void onSignOut()}
            type="button"
          >
            Sair
          </button>
        </div>
      </section>
    );
  }

  if (state.kind === "student-invite-pending") {
    return (
      <section aria-label="Falta aceitar o convite">
        <PwaAccessHeading
          first="FALTA ACEITAR"
          label="Falta aceitar o convite"
          second="O CONVITE."
          subtitle="Abra o link enviado pelo seu personal ou informe o código do convite."
        />
        <div className="acesso-pwa-state-actions">
          <button className="acesso-pwa-button" onClick={onOpenInvite} type="button">
            Informar código do convite
          </button>
        </div>
        <div className="acesso-pwa-state-link">
          <button
            className="acesso-pwa-link acesso-pwa-link-neutral"
            onClick={() => void onSignOut()}
            type="button"
          >
            Sair
          </button>
        </div>
      </section>
    );
  }

  return null;
}

function PwaAccessHeading({
  backLabel = "Voltar",
  first,
  label,
  onBack,
  second,
  subtitle,
}: {
  backLabel?: string;
  first: string;
  label: string;
  onBack?: () => void;
  second: string;
  subtitle?: string;
}) {
  return (
    <header className="acesso-pwa-header">
      <div className="acesso-pwa-header-top">
        <PwaBrandLogo />
        {onBack ? (
          <button className="acesso-pwa-back" onClick={onBack} type="button">
            {backLabel}
          </button>
        ) : null}
      </div>
      <h1
        aria-label={label}
        className="acesso-pwa-title"
        id={ACCESS_HEADING_ID}
        tabIndex={-1}
      >
        <span>{first}</span>
        <span>{second}</span>
      </h1>
      {subtitle ? <p className="acesso-pwa-subtitle">{subtitle}</p> : null}
    </header>
  );
}

function PwaBrandLogo() {
  return (
    <span className="acesso-pwa-brand">
      {/* biome-ignore lint/performance/noImgElement: marca oficial PNG servida direto de /brand */}
      <img
        alt="Sulco FitApp"
        decoding="async"
        height={181}
        src="/brand/sulco-fitapp-logo.png"
        width={427}
      />
    </span>
  );
}

function GoogleIcon() {
  return (
    // biome-ignore lint/performance/noImgElement: PNG oficial do Google servido direto de /brand (não recolorir)
    <img
      alt=""
      aria-hidden="true"
      className="acesso-pwa-google-icon"
      decoding="async"
      height={32}
      src="/brand/google-g.png"
      width={32}
    />
  );
}

function PwaErrorBanner({
  message,
  title = "Não foi possível autenticar.",
}: {
  message: string;
  title?: string;
}) {
  return (
    <div className="acesso-pwa-error-banner" role="alert">
      <IconAlertCircle aria-hidden="true" size={24} />
      <div>
        <p className="acesso-pwa-error-title">{title}</p>
        <p className="acesso-pwa-error-message">{message}</p>
      </div>
    </div>
  );
}

function ResultBlock({
  flow,
  onAction,
}: {
  flow: AccessAuthFlow;
  onAction: (target: SubmitTarget, action: "create" | "retry") => void;
}) {
  const result = flow.result;
  if (!result || result.response.status === "verification-required") return null;
  const response = result.response;
  const isError = response.status === "error";
  const isLoginTarget =
    result.target === "personal-login" || result.target === "student-login";
  const credentialFailure =
    isError && isLoginTarget && isCredentialFailureResponse(response);
  const canCreate =
    credentialFailure && (flow.activeRole === "personal" || flow.canRegisterStudent);
  const showRetry =
    isError && !credentialFailure && isLoginTarget && Boolean(flow.session.data?.user);
  return (
    <div
      className={`acesso-pwa-result ${isError ? "error" : "success"}`}
      role={isError ? "alert" : "status"}
    >
      {!isError ? (
        <IconCheck aria-hidden="true" size={18} />
      ) : (
        <IconAlertCircle aria-hidden="true" size={18} />
      )}
      <span>{response.message}</span>
      {canCreate ? (
        <button
          className="acesso-pwa-result-action"
          onClick={() => onAction(result.target, "create")}
          type="button"
        >
          Criar conta
        </button>
      ) : showRetry ? (
        <button
          className="acesso-pwa-result-action"
          onClick={() => onAction(result.target, "retry")}
          type="button"
        >
          Tentar novamente
        </button>
      ) : null}
    </div>
  );
}

function VerificationScreen({
  flow,
  onBack,
}: {
  flow: AccessAuthFlow;
  onBack: () => void;
}) {
  const verification = flow.verification;
  if (!verification || verification.status !== "verification-required") return null;
  return (
    <section aria-label="Confirme seu e-mail">
      <PwaAccessHeading
        first="CONFIRME"
        label="Confirme seu e-mail"
        second="SEU E-MAIL."
        subtitle={`Enviamos um link para ${verification.email}. Abra o link para liberar seu acesso.`}
      />
      <div className="acesso-pwa-confirm-wrap">
        <ConfirmEmailCard
          disabled={Boolean(flow.submitting)}
          email={verification.email}
          feedback={flow.verificationFeedback}
          isResending={flow.submitting === "verification-resend"}
          onBackToLogin={onBack}
          onResend={() => void flow.handleResend()}
          showHeading={false}
        />
      </div>
      <LegalLine />
    </section>
  );
}

function ConfirmEmailCard({
  disabled,
  email,
  feedback,
  isResending,
  onBackToLogin,
  onResend,
  showHeading = true,
}: {
  disabled: boolean;
  email: string;
  feedback: string;
  isResending: boolean;
  onBackToLogin: () => void;
  onResend: () => void;
  showHeading?: boolean;
}) {
  const busy = disabled || isResending;
  return (
    <div className="acesso-pwa-edge">
      <div className="acesso-pwa-edge-card">
        {showHeading ? (
          <div>
            <p className="acesso-pwa-confirm-title">Confirme seu e-mail</p>
            <p className="acesso-pwa-confirm-text acesso-pwa-confirm-email">{email}</p>
          </div>
        ) : null}
        {feedback ? (
          <p aria-live="polite" className="acesso-pwa-confirm-text">
            {feedback}
          </p>
        ) : null}
        <button
          className="acesso-pwa-button"
          disabled={busy}
          onClick={onResend}
          type="button"
        >
          {isResending ? "Solicitando..." : "Reenviar e-mail"}
        </button>
      </div>
      <div className="acesso-pwa-edge-action">
        <button
          className="acesso-pwa-button outline"
          disabled={busy}
          onClick={onBackToLogin}
          type="button"
        >
          Voltar para o login
        </button>
      </div>
    </div>
  );
}

function TextField({
  autoComplete,
  disabled,
  error,
  id,
  label,
  onChange,
  placeholder,
  type = "text",
  value,
}: {
  autoComplete?: string;
  disabled?: boolean;
  error?: string;
  id: string;
  label: string;
  onChange: (value: string) => void;
  placeholder: string;
  type?: "text" | "email";
  value: string;
}) {
  return (
    <div className="acesso-pwa-field" data-invalid={error ? "true" : undefined}>
      <label className="acesso-pwa-label" htmlFor={id}>
        {label}
      </label>
      <div className="acesso-pwa-input-wrap">
        {type === "email" ? <IconMail aria-hidden="true" size={24} /> : null}
        <input
          aria-describedby={error ? `${id}-error` : undefined}
          aria-invalid={error ? true : undefined}
          autoCapitalize={type === "email" ? "none" : undefined}
          autoComplete={autoComplete}
          className="acesso-pwa-input"
          disabled={disabled}
          id={id}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          type={type}
          value={value}
        />
      </div>
      {error ? (
        <span className="acesso-pwa-error-text" id={`${id}-error`} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

function PasswordTextField({
  autoComplete,
  disabled,
  error,
  id,
  label,
  onChange,
  onToggle,
  placeholder,
  value,
  visible,
}: {
  autoComplete?: string;
  disabled?: boolean;
  error?: string;
  id: string;
  label: string;
  onChange: (value: string) => void;
  onToggle: () => void;
  placeholder: string;
  value: string;
  visible: boolean;
}) {
  return (
    <div className="acesso-pwa-field" data-invalid={error ? "true" : undefined}>
      <label className="acesso-pwa-label" htmlFor={id}>
        {label}
      </label>
      <div className="acesso-pwa-input-wrap">
        <IconLock aria-hidden="true" size={24} />
        <input
          aria-describedby={error ? `${id}-error` : undefined}
          aria-invalid={error ? true : undefined}
          autoComplete={autoComplete}
          className="acesso-pwa-input"
          disabled={disabled}
          id={id}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          type={visible ? "text" : "password"}
          value={value}
        />
        <button
          aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
          className="acesso-pwa-eye"
          disabled={disabled}
          onClick={onToggle}
          type="button"
        >
          {visible ? (
            <IconEyeOff aria-hidden="true" size={24} />
          ) : (
            <IconEye aria-hidden="true" size={24} />
          )}
        </button>
      </div>
      {error ? (
        <span className="acesso-pwa-error-text" id={`${id}-error`} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

function PasswordStrength({ strength }: { strength: { score: number; label: string } }) {
  return (
    <div aria-live="polite" className="acesso-pwa-strength">
      <div aria-hidden="true" className="acesso-pwa-strength-bars">
        {[1, 2, 3, 4].map((bar) => (
          <span className={bar <= strength.score ? "active" : ""} key={bar} />
        ))}
      </div>
      <small>{strength.label}</small>
    </div>
  );
}

function ProgressDots({ step, total }: { step: number; total: number }) {
  return (
    <div className="acesso-pwa-progress">
      <p className="acesso-pwa-sr-only">{`Etapa ${step} de ${total}`}</p>
      {Array.from({ length: total }, (_, index) => index + 1).map((dot) => (
        <span className={dot === step ? "active" : ""} key={`progress-dot-${dot}`} />
      ))}
    </div>
  );
}

function LegalLine() {
  return (
    <p className="acesso-pwa-legal">
      Ao continuar, você concorda com os <a href="/termos">Termos</a> e a{" "}
      <a href="/privacidade">Privacidade</a>.
    </p>
  );
}
