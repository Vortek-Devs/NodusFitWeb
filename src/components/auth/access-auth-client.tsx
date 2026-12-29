"use client";

import {
  IconArrowLeft,
  IconArrowRight,
  IconBarbell,
  IconBrandGoogle,
  IconCheck,
  IconChevronRight,
  IconEye,
  IconEyeOff,
  IconLock,
  IconMail,
  IconRun,
  IconShieldCheck,
  IconUser,
} from "@tabler/icons-react";
import Link from "next/link";
import { useRef } from "react";
import { InstallAppCta } from "@/components/pwa/install/install-cta";
import { Button } from "@/components/ui/button";
import { useMountEffect } from "@/hooks/use-mount-effect";
import type { AuthRole, InviteValidation } from "@/lib/auth/access-actions";
import {
  ACCESS_HEADING_ID,
  type AccessFlowProps,
  getInviteMessage,
  isCredentialFailureResponse,
  type PanelTab,
  type PersonalRegisterForm,
  retryInviteValidation,
  SessionCompletion,
  type StudentForm,
  type SubmitResult,
  type SubmitTarget,
  togglePassword,
  useAccessAuthFlow,
} from "./access-shared";

type AccessAuthClientProps = AccessFlowProps;

/**
 * Tela de acesso do navegador comum (/acesso): casca split-shell desktop com a mesma
 * lógica compartilhada de /acesso-pwa (useAccessAuthFlow + SessionCompletion).
 */
export function AccessAuthClient(props: AccessAuthClientProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const flow = useAccessAuthFlow(props);
  const {
    activeRole,
    personalTab,
    studentTab,
    personalStep,
    personalRegister,
    studentForm,
    visiblePasswords,
    submitting,
    result,
    fieldErrors,
    stepAnnouncement,
    oauthNotice,
    session,
    inviteAttempts,
    verificationFeedback,
    verification,
    personalStrength,
    studentStrength,
    canRegisterStudent,
    activeTab,
    tone,
    invite,
    token,
    accountError,
    setVisiblePasswords,
    setPersonalStep,
    setPersonalField,
    setStudentField,
    switchRole,
    changeTab,
    createAccountFromLogin,
    retryFromResult,
    nextPersonalStep,
    submitPersonalLogin,
    submitGoogleLogin,
    startGoogleRegister,
    submitPersonalRegister,
    submitStudentLogin,
    submitStudentGoogleLogin,
    submitStudentGoogleRegister,
    submitStudentRegister,
    handleResend,
  } = flow;

  useRevealMotion(rootRef);

  return (
    <main
      className="auth-vor70"
      data-pwa-access-content=""
      data-role={activeRole}
      ref={rootRef}
    >
      <section className="auth-split-shell" aria-label="Acesso Sulco FitApp">
        <VisualPanel role={activeRole} invite={invite} />

        <section className={`auth-form-panel ${tone}`}>
          <div className="auth-form-shell">
            <BrandMark tone={tone} />
            <p
              className="auth-sr-only"
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              {stepAnnouncement}
            </p>

            <RoleToggle activeRole={activeRole} onChange={switchRole} />

            <PersonaBadge tone={tone} role={activeRole} />

            <PanelHeading tone={tone} role={activeRole} tab={activeTab} invite={invite} />

            <Tabs
              active={activeTab}
              canRegisterStudent={canRegisterStudent}
              onChange={changeTab}
              panelId={`auth-${activeRole}-tabpanel`}
              role={activeRole}
              tone={tone}
            />

            {accountError === "conta-indisponivel" || accountError === "acesso-negado" ? (
              <p role="alert" className="auth-result error">
                {accountError === "conta-indisponivel"
                  ? "Sua conta está indisponível. Entre em contato com o suporte."
                  : "Você não tem permissão para acessar esta área."}
              </p>
            ) : null}
            {oauthNotice && !result ? (
              <p
                role={oauthNotice.tone === "alert" ? "alert" : "status"}
                className={`auth-result ${oauthNotice.tone === "alert" ? "error" : "success"}`}
              >
                {oauthNotice.message}
              </p>
            ) : null}
            {!session.isPending &&
            session.data?.user &&
            !props.verificationPending &&
            !submitting &&
            !result &&
            !accountError ? (
              <SessionCompletion
                key={`${session.data.user.id}:${token ?? ""}`}
                sessionUserId={session.data.user.id}
                token={token}
                verifiedCallback={props.emailVerifiedCallback ?? false}
                attempts={inviteAttempts}
              />
            ) : null}
            <div
              aria-labelledby={`auth-${activeRole}-tab-${activeTab}`}
              id={`auth-${activeRole}-tabpanel`}
              role="tabpanel"
            >
              {verification?.status === "verification-required" ? (
                <section
                  aria-labelledby="verification-title"
                  className="rounded-lg border border-border bg-surface p-4"
                >
                  <h2
                    id="verification-title"
                    className="text-xl font-bold text-ink-primary"
                  >
                    Confirme seu e-mail
                  </h2>
                  <p className="mt-2 text-sm text-ink-secondary">
                    Confira a caixa de entrada de {verification.email} para confirmar seu
                    acesso.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button
                      disabled={submitting === "verification-resend"}
                      onClick={handleResend}
                    >
                      {submitting === "verification-resend"
                        ? "Solicitando..."
                        : "Reenviar e-mail"}
                    </Button>
                    <Button variant="outline" onClick={() => changeTab("login")}>
                      Voltar ao login
                    </Button>
                  </div>
                  <p aria-live="polite" className="mt-3 text-sm text-ink-secondary">
                    {verificationFeedback}
                  </p>
                </section>
              ) : activeRole === "personal" ? (
                <PersonalForms
                  fieldErrors={fieldErrors}
                  form={personalRegister}
                  onGoogleLogin={submitGoogleLogin}
                  onGoogleRegister={startGoogleRegister}
                  onLogin={submitPersonalLogin}
                  onRegister={submitPersonalRegister}
                  onStepBack={() => setPersonalStep((step) => Math.max(step - 1, 1))}
                  onStepNext={nextPersonalStep}
                  onUpdate={setPersonalField}
                  passwordStrength={personalStrength}
                  personalStep={personalStep}
                  submitting={submitting}
                  tab={personalTab}
                  visiblePasswords={visiblePasswords}
                  setVisiblePasswords={setVisiblePasswords}
                />
              ) : (
                <StudentForms
                  canRegisterStudent={canRegisterStudent}
                  fieldErrors={fieldErrors}
                  form={studentForm}
                  invite={invite}
                  onGoogleLogin={submitStudentGoogleLogin}
                  onGoogleRegister={submitStudentGoogleRegister}
                  onLogin={submitStudentLogin}
                  onRegister={submitStudentRegister}
                  onUpdate={setStudentField}
                  passwordStrength={studentStrength}
                  submitting={submitting}
                  tab={studentTab}
                  visiblePasswords={visiblePasswords}
                  setVisiblePasswords={setVisiblePasswords}
                />
              )}

              <PanelResult
                canCreateAccount={activeRole === "personal" || canRegisterStudent}
                hasSession={Boolean(session.data?.user)}
                onCreateAccount={createAccountFromLogin}
                onRetry={retryFromResult}
                result={result}
                role={activeRole}
              />
            </div>

            {/* Secundário em relação a "Entrar": abaixo dos campos, no tema do perfil. */}
            <InstallAppCta tone={tone} />
          </div>
        </section>
      </section>
    </main>
  );
}

function VisualPanel({ invite, role }: { invite: InviteValidation; role: AuthRole }) {
  const isPersonal = role === "personal";

  return (
    <aside className="auth-visual-panel">
      <div
        className={`auth-visual-content ${isPersonal ? "personal" : "student"}`}
        data-r="up"
        key={role}
      >
        <span className="auth-visual-kicker">
          {isPersonal ? "Operação do personal" : "Experiência do aluno"}
        </span>
        <h2>
          {isPersonal ? (
            <>
              Controle a rotina
              <br />
              sem perder o aluno.
            </>
          ) : (
            <>
              O convite abre
              <br />o treino certo.
            </>
          )}
        </h2>
        <p>
          {isPersonal
            ? "Acesso profissional com cadastro completo, Google opcional e uma base pronta para enviar convites."
            : "Aluno usa email e senha no dia a dia. Cadastro novo so aparece quando o link do personal é válido."}
        </p>

        {isPersonal ? <PersonalScene /> : <StudentScene invite={invite} />}
      </div>
    </aside>
  );
}

function PersonalScene() {
  return (
    <div className="auth-scene personal" aria-hidden="true">
      <div className="scene-card scene-card-main">
        <div className="scene-card-top">
          <span>Hoje</span>
          <strong>18:30</strong>
        </div>
        <div className="scene-timeline">
          {["Check-in", "Treino B", "Pagamento"].map((item, index) => (
            <div className="scene-timeline-row" key={item}>
              <span>{index + 1}</span>
              <strong>{item}</strong>
              <small>
                {index === 0 ? "feito" : index === 1 ? "enviado" : "pendente"}
              </small>
            </div>
          ))}
        </div>
      </div>
      <div className="scene-card scene-card-side">
        <span>Convites ativos</span>
        <strong>27</strong>
        <small>8 cadastros esta semana</small>
      </div>
      <div className="scene-progress-ring">
        <span>74%</span>
        <small>adesão</small>
      </div>
      <div className="scene-thread">
        <i />
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}

function StudentScene({ invite }: { invite: InviteValidation }) {
  return (
    <div className="auth-scene student" aria-hidden="true">
      <div className="student-phone">
        <div className="student-phone-bar" />
        <div className="student-hero-card">
          <span>Treino de hoje</span>
          <strong>Força superior</strong>
          <small>42 min / 6 exercicios</small>
        </div>
        <div className="student-set-list">
          {["Aquecimento", "Supino reto", "Remada baixa"].map((item, index) => (
            <div key={item}>
              <span>{item}</span>
              <strong>{index === 0 ? "8 min" : index === 1 ? "4x10" : "3x12"}</strong>
            </div>
          ))}
        </div>
      </div>
      <div className="student-invite-card">
        <span>{invite.personal ? "Convite validado" : "Convite necessário"}</span>
        <strong>{invite.personal?.name ?? "Link do personal"}</strong>
        <small>{invite.personal?.title ?? "Cadastro bloqueado até validar"}</small>
      </div>
      <div className="student-orbit">
        <IconBarbell aria-hidden="true" />
      </div>
    </div>
  );
}

function RoleToggle({
  activeRole,
  onChange,
}: {
  activeRole: AuthRole;
  onChange: (role: AuthRole) => void;
}) {
  return (
    <fieldset className="auth-role-toggle">
      <legend className="auth-sr-only">Escolha o tipo de acesso</legend>
      <span className={`auth-role-pill ${activeRole}`} />
      <button
        type="button"
        className={activeRole === "personal" ? "active" : ""}
        onClick={() => onChange("personal")}
      >
        <IconUser aria-hidden="true" />
        Personal
      </button>
      <button
        type="button"
        className={activeRole === "aluno" ? "active" : ""}
        onClick={() => onChange("aluno")}
      >
        <IconRun aria-hidden="true" />
        Aluno
      </button>
    </fieldset>
  );
}

function BrandMark({ tone }: { tone: "dark" | "light" }) {
  return (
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
  );
}

function PersonaBadge({ role, tone }: { role: AuthRole; tone: "dark" | "light" }) {
  return (
    <span className={`persona-badge-auth ${tone}`}>
      {role === "personal" ? (
        <IconUser aria-hidden="true" />
      ) : (
        <IconRun aria-hidden="true" />
      )}
      {role === "personal" ? "Área do Personal" : "Área do Aluno"}
    </span>
  );
}

function PanelHeading({
  invite,
  role,
  tab,
  tone,
}: {
  invite: InviteValidation;
  role: AuthRole;
  tab: PanelTab;
  tone: "dark" | "light";
}) {
  const isPersonal = role === "personal";
  const hasInvite = invite.status === "valid";

  const title = isPersonal
    ? tab === "login"
      ? "Bem-vindo de volta."
      : "Crie sua conta."
    : tab === "login"
      ? "Seu treino te espera."
      : "Cadastro por convite.";

  const description = isPersonal
    ? tab === "login"
      ? "Acesse seu painel e gerencie alunos, treinos e pagamentos."
      : "Configure seu perfil profissional em três etapas guiadas."
    : tab === "login"
      ? "Entre com email e senha para acessar o app do aluno."
      : hasInvite
        ? "Complete seu acesso vinculado ao personal que te convidou."
        : "Abra o link enviado pelo seu personal para liberar o cadastro.";

  return (
    <header className={`auth-heading ${tone}`} data-r="up">
      <h1 id={ACCESS_HEADING_ID} tabIndex={-1}>
        {title}
      </h1>
      <p>{description}</p>
    </header>
  );
}

function Tabs({
  active,
  canRegisterStudent,
  onChange,
  panelId,
  role,
  tone,
}: {
  active: PanelTab;
  canRegisterStudent: boolean;
  onChange: (tab: PanelTab) => void;
  panelId: string;
  role: AuthRole;
  tone: "dark" | "light";
}) {
  const registerDisabled = role === "aluno" && !canRegisterStudent;
  const tabRefs = useRef<Record<PanelTab, HTMLButtonElement | null>>({
    login: null,
    register: null,
  });

  function tabId(tab: PanelTab) {
    return `auth-${role}-tab-${tab}`;
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const enabledTabs: PanelTab[] = registerDisabled ? ["login"] : ["login", "register"];
    const currentIndex = Math.max(enabledTabs.indexOf(active), 0);
    let nextTab: PanelTab;
    if (event.key === "Home") nextTab = enabledTabs[0];
    else if (event.key === "End") nextTab = enabledTabs[enabledTabs.length - 1];
    else {
      const offset = event.key === "ArrowRight" ? 1 : -1;
      nextTab =
        enabledTabs[(currentIndex + offset + enabledTabs.length) % enabledTabs.length];
    }
    tabRefs.current[nextTab]?.focus();
    if (nextTab !== active) onChange(nextTab);
  }

  return (
    <div
      className={`auth-tabs ${tone}`}
      role="tablist"
      aria-label="Tipo de acesso"
      onKeyDown={handleKeyDown}
    >
      <button
        ref={(node) => {
          tabRefs.current.login = node;
        }}
        type="button"
        role="tab"
        id={tabId("login")}
        aria-controls={panelId}
        aria-selected={active === "login"}
        tabIndex={active === "login" ? 0 : -1}
        className={active === "login" ? "active" : ""}
        onClick={() => onChange("login")}
      >
        Entrar
      </button>
      <button
        ref={(node) => {
          tabRefs.current.register = node;
        }}
        type="button"
        role="tab"
        id={tabId("register")}
        aria-controls={panelId}
        aria-selected={active === "register"}
        aria-disabled={registerDisabled || undefined}
        tabIndex={active === "register" ? 0 : -1}
        className={active === "register" ? "active" : ""}
        onClick={() => onChange("register")}
      >
        {role === "aluno" ? "Cadastrar via convite" : "Criar conta"}
      </button>
    </div>
  );
}

function PersonalForms({
  fieldErrors,
  form,
  onGoogleLogin,
  onGoogleRegister,
  onLogin,
  onRegister,
  onStepBack,
  onStepNext,
  onUpdate,
  passwordStrength,
  personalStep,
  setVisiblePasswords,
  submitting,
  tab,
  visiblePasswords,
}: {
  fieldErrors: Record<string, string>;
  form: PersonalRegisterForm;
  onGoogleLogin: () => Promise<void>;
  onGoogleRegister: () => Promise<void>;
  onLogin: (formData: FormData) => Promise<void>;
  onRegister: () => Promise<void>;
  onStepBack: () => void;
  onStepNext: () => void;
  onUpdate: <Key extends keyof PersonalRegisterForm>(
    key: Key,
    value: PersonalRegisterForm[Key],
  ) => void;
  passwordStrength: { score: number; label: string };
  personalStep: number;
  setVisiblePasswords: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  submitting: SubmitTarget | null;
  tab: PanelTab;
  visiblePasswords: Record<string, boolean>;
}) {
  if (tab === "login") {
    return (
      <form
        className="auth-form"
        onSubmit={(event) => {
          event.preventDefault();
          void onLogin(new FormData(event.currentTarget));
        }}
      >
        <GoogleButton
          disabled={submitting === "personal-google-login"}
          label="Entrar com Google"
          loadingLabel="Entrando com Google"
          onClick={onGoogleLogin}
        />
        <Divider label="ou entre com email" tone="dark" />
        <AuthField
          tone="dark"
          id="personal-login-email"
          label="Email profissional"
          type="email"
          autoComplete="email"
          icon={<IconMail aria-hidden="true" />}
          placeholder="personal@exemplo.com"
          required
        />
        <PasswordField
          tone="dark"
          id="personal-login-password"
          label="Senha"
          autoComplete="current-password"
          visible={visiblePasswords.personalLogin}
          onToggle={() => togglePassword("personalLogin", setVisiblePasswords)}
          required
        />
        <Link className="auth-forgot dark" href="/recuperar-senha?perfil=personal">
          Esqueci minha senha
        </Link>
        <SubmitButton
          tone="dark"
          pending={submitting === "personal-login"}
          label="Entrar no painel"
        />
      </form>
    );
  }

  return (
    <form
      className="auth-form"
      onSubmit={(event) => {
        event.preventDefault();
        void onRegister();
      }}
    >
      <ProgressDots tone="dark" step={personalStep} total={3} />

      {personalStep === 1 ? (
        <div className="auth-step" data-r="up">
          <GoogleButton
            disabled={submitting === "personal-google-register"}
            label="Criar conta com Google"
            loadingLabel="Conectando com Google"
            onClick={onGoogleRegister}
          />
          <Divider label="ou preencha os dados" tone="dark" />
          <div className="auth-grid">
            <ControlledField
              tone="dark"
              id="personal-first-name"
              label="Nome"
              value={form.firstName}
              onChange={(value) => onUpdate("firstName", value)}
              icon={<IconUser aria-hidden="true" />}
              placeholder="Marcos"
              error={fieldErrors.firstName}
              required
            />
            <ControlledField
              tone="dark"
              id="personal-last-name"
              label="Sobrenome"
              value={form.lastName}
              onChange={(value) => onUpdate("lastName", value)}
              icon={<IconUser aria-hidden="true" />}
              placeholder="Pereira"
              error={fieldErrors.lastName}
              required
            />
          </div>
          <ControlledField
            tone="dark"
            id="personal-register-email"
            label="Email profissional"
            type="email"
            value={form.email}
            onChange={(value) => onUpdate("email", value)}
            icon={<IconMail aria-hidden="true" />}
            placeholder="personal@exemplo.com"
            error={fieldErrors.personalEmail}
            autoComplete="email"
            required
          />
          <button className="auth-submit dark" type="button" onClick={onStepNext}>
            Continuar <IconArrowRight aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {personalStep === 2 ? (
        <div className="auth-step" data-r="up">
          <p className="auth-helper dark">
            Dados profissionais serão solicitados no onboarding, após confirmar sua conta.
          </p>
          <StepActions tone="dark" onBack={onStepBack} onNext={onStepNext} />
        </div>
      ) : null}

      {personalStep === 3 ? (
        <div className="auth-step" data-r="up">
          <ControlledPasswordField
            tone="dark"
            id="personal-register-password"
            label="Senha"
            value={form.password}
            onChange={(value) => onUpdate("password", value)}
            visible={visiblePasswords.personalRegister}
            onToggle={() => togglePassword("personalRegister", setVisiblePasswords)}
            error={fieldErrors.password}
          />
          <PasswordStrength tone="dark" strength={passwordStrength} />
          <ControlledPasswordField
            tone="dark"
            id="personal-confirm-password"
            label="Confirmar senha"
            value={form.confirmPassword}
            onChange={(value) => onUpdate("confirmPassword", value)}
            visible={visiblePasswords.personalConfirm}
            onToggle={() => togglePassword("personalConfirm", setVisiblePasswords)}
            error={fieldErrors.confirmPassword}
          />
          <div className="auth-actions">
            <button className="auth-back dark" type="button" onClick={onStepBack}>
              <IconArrowLeft aria-hidden="true" /> Voltar
            </button>
            <SubmitButton
              tone="dark"
              pending={submitting === "personal-register"}
              label="Criar conta"
            />
          </div>
        </div>
      ) : null}
    </form>
  );
}

function StudentForms({
  canRegisterStudent,
  fieldErrors,
  form,
  invite,
  onGoogleLogin,
  onGoogleRegister,
  onLogin,
  onRegister,
  onUpdate,
  passwordStrength,
  setVisiblePasswords,
  submitting,
  tab,
  visiblePasswords,
}: {
  canRegisterStudent: boolean;
  fieldErrors: Record<string, string>;
  form: StudentForm;
  invite: InviteValidation;
  onGoogleLogin: () => Promise<void>;
  onGoogleRegister: () => Promise<void>;
  onLogin: (formData: FormData) => Promise<void>;
  onRegister: () => Promise<void>;
  onUpdate: <Key extends keyof StudentForm>(key: Key, value: StudentForm[Key]) => void;
  passwordStrength: { score: number; label: string };
  setVisiblePasswords: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  submitting: SubmitTarget | null;
  tab: PanelTab;
  visiblePasswords: Record<string, boolean>;
}) {
  if (tab === "login") {
    return (
      <form
        className="auth-form"
        onSubmit={(event) => {
          event.preventDefault();
          void onLogin(new FormData(event.currentTarget));
        }}
      >
        <GoogleButton
          disabled={submitting === "student-google-login"}
          label="Entrar com Google"
          loadingLabel="Entrando com Google"
          onClick={onGoogleLogin}
        />
        <Divider label="ou entre com email" tone="light" />
        <AuthField
          tone="light"
          id="student-login-email"
          label="Email"
          type="email"
          autoComplete="email"
          icon={<IconMail aria-hidden="true" />}
          placeholder="aluno@exemplo.com"
          required
        />
        <PasswordField
          tone="light"
          id="student-login-password"
          label="Senha"
          autoComplete="current-password"
          visible={visiblePasswords.studentLogin}
          onToggle={() => togglePassword("studentLogin", setVisiblePasswords)}
          required
        />
        <Link className="auth-forgot light" href="/recuperar-senha?perfil=aluno">
          Esqueci minha senha
        </Link>
        <SubmitButton
          tone="light"
          pending={submitting === "student-login"}
          label="Entrar e treinar"
        />
        <InviteHint invite={invite} />
      </form>
    );
  }

  return (
    <div className="auth-form">
      <InviteHint invite={invite} expanded />
      <GoogleButton
        disabled={!canRegisterStudent || submitting === "student-google-register"}
        label="Criar conta com Google"
        loadingLabel="Conectando com Google"
        onClick={onGoogleRegister}
      />
      <Divider label="ou crie com email" tone="light" />
      <form
        className="auth-step"
        onSubmit={(event) => {
          event.preventDefault();
          void onRegister();
        }}
      >
        <ControlledField
          tone="light"
          id="student-name"
          label="Nome completo"
          value={form.name}
          onChange={(value) => onUpdate("name", value)}
          icon={<IconUser aria-hidden="true" />}
          placeholder="Ana Costa"
          error={fieldErrors.studentName}
          disabled={!canRegisterStudent}
          required
        />
        <ControlledField
          tone="light"
          id="student-email"
          label="Email"
          type="email"
          value={form.email}
          onChange={(value) => onUpdate("email", value)}
          icon={<IconMail aria-hidden="true" />}
          placeholder="aluno@exemplo.com"
          error={fieldErrors.studentEmail}
          disabled={!canRegisterStudent}
          required
        />
        <ControlledPasswordField
          tone="light"
          id="student-register-password"
          label="Senha"
          value={form.password}
          onChange={(value) => onUpdate("password", value)}
          visible={visiblePasswords.studentRegister}
          onToggle={() => togglePassword("studentRegister", setVisiblePasswords)}
          error={fieldErrors.studentPassword}
          disabled={!canRegisterStudent}
        />
        <PasswordStrength tone="light" strength={passwordStrength} />
        <ControlledPasswordField
          tone="light"
          id="student-confirm-password"
          label="Confirmar senha"
          value={form.confirmPassword}
          onChange={(value) => onUpdate("confirmPassword", value)}
          visible={visiblePasswords.studentConfirm}
          onToggle={() => togglePassword("studentConfirm", setVisiblePasswords)}
          error={fieldErrors.studentConfirmPassword}
          disabled={!canRegisterStudent}
        />
        <FeatureList disabled={!canRegisterStudent} />
        <SubmitButton
          tone="light"
          pending={submitting === "student-register"}
          label="Criar conta e começar"
          disabled={!canRegisterStudent}
        />
      </form>
    </div>
  );
}

function GoogleButton({
  disabled,
  label,
  loadingLabel,
  onClick,
}: {
  disabled: boolean;
  label: string;
  loadingLabel: string;
  onClick: () => Promise<void>;
}) {
  return (
    <button
      className="google-auth-btn"
      disabled={disabled}
      type="button"
      onClick={onClick}
    >
      <IconBrandGoogle aria-hidden="true" />
      {disabled ? loadingLabel : label}
      <IconChevronRight aria-hidden="true" />
    </button>
  );
}

function Divider({ label, tone }: { label: string; tone: "dark" | "light" }) {
  return (
    <div className={`auth-divider ${tone}`}>
      <span />
      <small>{label}</small>
      <span />
    </div>
  );
}

function InviteHint({
  expanded,
  invite,
}: {
  expanded?: boolean;
  invite: InviteValidation;
}) {
  const message = getInviteMessage(invite.status);

  if (invite.personal) {
    return (
      <div className={`invite-badge light ${expanded ? "expanded" : ""}`} data-r="up">
        <div className="invite-avatar">{invite.personal.initials}</div>
        <div>
          <span>Convite de</span>
          <strong>
            {invite.personal.name} - {invite.personal.title}
          </strong>
          <small>
            {invite.personal.city} · {invite.personal.students} alunos ativos
          </small>
        </div>
        <IconCheck aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className={`invite-blocked ${expanded ? "expanded" : ""}`} data-r="up">
      <IconShieldCheck aria-hidden="true" />
      <strong>{message.title}</strong>
      <p>{message.description}</p>
      {invite.status === "unavailable" ? (
        <button
          className="auth-result-action light"
          type="button"
          onClick={retryInviteValidation}
        >
          Tentar novamente
        </button>
      ) : null}
    </div>
  );
}

function AuthField({
  autoComplete,
  icon,
  id,
  label,
  placeholder,
  required,
  tone,
  type = "text",
}: {
  autoComplete?: string;
  icon: React.ReactNode;
  id: string;
  label: string;
  placeholder: string;
  required?: boolean;
  tone: "dark" | "light";
  type?: string;
}) {
  return (
    <label className="auth-field" htmlFor={id}>
      <span className={`auth-label ${tone}`}>{label}</span>
      <span className="auth-input-wrap">
        <span className={`auth-input-icon ${tone}`}>{icon}</span>
        <input
          autoComplete={autoComplete}
          className={`auth-input ${tone}`}
          id={id}
          name={id}
          placeholder={placeholder}
          required={required}
          type={type}
        />
      </span>
    </label>
  );
}

function ControlledField({
  autoComplete,
  disabled,
  error,
  helper,
  icon,
  id,
  label,
  onChange,
  placeholder,
  required,
  tone,
  type = "text",
  value,
}: {
  autoComplete?: string;
  disabled?: boolean;
  error?: string;
  helper?: string;
  icon: React.ReactNode;
  id: string;
  label: string;
  onChange: (value: string) => void;
  placeholder: string;
  required?: boolean;
  tone: "dark" | "light";
  type?: string;
  value: string;
}) {
  return (
    <label className="auth-field" data-invalid={Boolean(error)} htmlFor={id}>
      <span className={`auth-label ${tone}`}>{label}</span>
      <span className="auth-input-wrap">
        <span className={`auth-input-icon ${tone}`}>{icon}</span>
        <input
          aria-describedby={helper || error ? `${id}-hint` : undefined}
          aria-invalid={Boolean(error)}
          autoComplete={autoComplete}
          className={`auth-input ${tone}`}
          disabled={disabled}
          id={id}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          required={required}
          type={type}
          value={value}
        />
      </span>
      {helper || error ? (
        <span className={`auth-helper ${error ? "error" : tone}`} id={`${id}-hint`}>
          {error || helper}
        </span>
      ) : null}
    </label>
  );
}

function PasswordField({
  autoComplete,
  id,
  label,
  onToggle,
  required,
  tone,
  visible,
}: {
  autoComplete?: string;
  id: string;
  label: string;
  onToggle: () => void;
  required?: boolean;
  tone: "dark" | "light";
  visible?: boolean;
}) {
  return (
    <label className="auth-field" htmlFor={id}>
      <span className={`auth-label ${tone}`}>{label}</span>
      <span className="auth-input-wrap">
        <IconLock className={`auth-input-icon ${tone}`} aria-hidden="true" />
        <input
          autoComplete={autoComplete}
          className={`auth-input ${tone}`}
          id={id}
          name={id}
          placeholder="Mínimo 8 caracteres"
          required={required}
          type={visible ? "text" : "password"}
        />
        <button
          type="button"
          className={`password-toggle ${tone}`}
          onClick={onToggle}
          aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
        >
          {visible ? <IconEyeOff aria-hidden="true" /> : <IconEye aria-hidden="true" />}
        </button>
      </span>
    </label>
  );
}

function ControlledPasswordField({
  disabled,
  error,
  id,
  label,
  onChange,
  onToggle,
  tone,
  value,
  visible,
}: {
  disabled?: boolean;
  error?: string;
  id: string;
  label: string;
  onChange: (value: string) => void;
  onToggle: () => void;
  tone: "dark" | "light";
  value: string;
  visible?: boolean;
}) {
  return (
    <label className="auth-field" data-invalid={Boolean(error)} htmlFor={id}>
      <span className={`auth-label ${tone}`}>{label}</span>
      <span className="auth-input-wrap">
        <IconLock className={`auth-input-icon ${tone}`} aria-hidden="true" />
        <input
          aria-describedby={error ? `${id}-hint` : undefined}
          aria-invalid={Boolean(error)}
          autoComplete="new-password"
          className={`auth-input ${tone}`}
          disabled={disabled}
          id={id}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Mínimo 8 caracteres"
          type={visible ? "text" : "password"}
          value={value}
        />
        <button
          type="button"
          className={`password-toggle ${tone}`}
          disabled={disabled}
          onClick={onToggle}
          aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
        >
          {visible ? <IconEyeOff aria-hidden="true" /> : <IconEye aria-hidden="true" />}
        </button>
      </span>
      {error ? (
        <span className="auth-helper error" id={`${id}-hint`}>
          {error}
        </span>
      ) : null}
    </label>
  );
}

function ProgressDots({
  step,
  tone,
  total,
}: {
  step: number;
  tone: "dark" | "light";
  total: number;
}) {
  return (
    <div className={`auth-progress ${tone}`}>
      <p className="auth-sr-only">{`Etapa ${step} de ${total}`}</p>
      {Array.from({ length: total }, (_, item) => {
        const dot = item + 1;

        return (
          <span
            className={dot === step ? "active" : ""}
            key={`personal-register-step-${dot}`}
          />
        );
      })}
    </div>
  );
}

function PasswordStrength({
  strength,
  tone,
}: {
  strength: { score: number; label: string };
  tone: "dark" | "light";
}) {
  return (
    <div
      className={`password-strength ${tone} score-${strength.score}`}
      aria-live="polite"
    >
      <div>
        {[1, 2, 3, 4].map((bar) => (
          <span
            className={bar <= strength.score ? "active" : ""}
            key={`strength-${bar}`}
          />
        ))}
      </div>
      <small>{strength.label}</small>
    </div>
  );
}

function StepActions({
  onBack,
  onNext,
  tone,
}: {
  onBack: () => void;
  onNext: () => void;
  tone: "dark" | "light";
}) {
  return (
    <div className="auth-actions">
      <button className={`auth-back ${tone}`} type="button" onClick={onBack}>
        <IconArrowLeft aria-hidden="true" />
        Voltar
      </button>
      <button className={`auth-submit ${tone}`} type="button" onClick={onNext}>
        Continuar
        <IconArrowRight aria-hidden="true" />
      </button>
    </div>
  );
}

function SubmitButton({
  action,
  disabled,
  label,
  pending,
  tone,
}: {
  action?: () => void | Promise<void>;
  disabled?: boolean;
  label: string;
  pending: boolean;
  tone: "dark" | "light";
}) {
  return (
    <button
      className={`auth-submit ${tone}`}
      aria-busy={pending}
      disabled={disabled || pending}
      type={action ? "button" : "submit"}
      onClick={action}
    >
      {pending ? <span className="auth-spinner" aria-hidden="true" /> : null}
      <span>
        {pending ? "Processando" : label}
        {!pending ? <IconArrowRight aria-hidden="true" /> : null}
      </span>
    </button>
  );
}

function FeatureList({ disabled }: { disabled: boolean }) {
  const features = [
    "Treino do dia liberado após cadastro",
    "Histórico e cargas salvos no app",
    "100% gratuito para o aluno",
  ];

  return (
    <div className={`student-features ${disabled ? "disabled" : ""}`}>
      {features.map((feature) => (
        <span key={feature}>
          <IconCheck aria-hidden="true" />
          {feature}
        </span>
      ))}
    </div>
  );
}

function PanelResult({
  canCreateAccount,
  hasSession,
  onCreateAccount,
  onRetry,
  result,
  role,
}: {
  canCreateAccount: boolean;
  hasSession: boolean;
  onCreateAccount: (target: SubmitTarget) => void;
  onRetry: () => void;
  result: SubmitResult | null;
  role: AuthRole;
}) {
  const targetMatches =
    role === "personal"
      ? result?.target.startsWith("personal")
      : result?.target.startsWith("student");

  if (
    !result ||
    !targetMatches ||
    result.response.status === "verification-required" ||
    (result.response.status === "error" &&
      result.response.field === "email" &&
      role === "personal")
  ) {
    return null;
  }

  const isError = result.response.status === "error";
  const isLoginTarget =
    result.target === "personal-login" || result.target === "student-login";
  const isCredentialFailure =
    isError && isLoginTarget && isCredentialFailureResponse(result.response);
  const showCreateAccount = isCredentialFailure && canCreateAccount;
  // Clearing the result only retries something when a session exists and
  // SessionCompletion can re-run canonical /me (or invite acceptance).
  const showRetry = isError && !isCredentialFailure && isLoginTarget && hasSession;

  return (
    <div
      className={`auth-result ${isError ? "error" : "success"}`}
      role={isError ? "alert" : "status"}
    >
      {!isError ? (
        <IconCheck aria-hidden="true" />
      ) : (
        <IconShieldCheck aria-hidden="true" />
      )}
      <span>{result.response.message}</span>
      {showCreateAccount ? (
        <button
          type="button"
          className={`auth-result-action ${role === "personal" ? "dark" : "light"}`}
          onClick={() => onCreateAccount(result.target)}
        >
          Criar conta
        </button>
      ) : showRetry ? (
        <button
          type="button"
          className={`auth-result-action ${role === "personal" ? "dark" : "light"}`}
          onClick={onRetry}
        >
          Tentar novamente
        </button>
      ) : null}
    </div>
  );
}

function useRevealMotion(rootRef: React.RefObject<HTMLDivElement | null>) {
  useMountEffect(() => {
    const root = rootRef.current;

    if (!root) {
      return;
    }

    const scope: HTMLDivElement = root;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Elements mounted after this effect (step 2/3 of the register form, remounted
    // panels) never existed at mount time, so the initial scan alone is not
    // enough: without rescan they keep the hidden [data-r] state forever.
    let observer: IntersectionObserver | null = null;
    if (!reduceMotion && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              entry.target.classList.add("in");
              observer?.unobserve(entry.target);
            }
          }
        },
        { rootMargin: "0px 0px -24px 0px", threshold: 0.08 },
      );
    }

    function revealOrObserve(element: HTMLElement) {
      if (element.classList.contains("in")) return;
      if (observer) observer.observe(element);
      else element.classList.add("in");
    }

    function scan() {
      scope.querySelectorAll<HTMLElement>("[data-r]").forEach(revealOrObserve);
    }

    scan();

    let mutationObserver: MutationObserver | null = null;
    if (typeof MutationObserver !== "undefined") {
      mutationObserver = new MutationObserver(scan);
      mutationObserver.observe(scope, { childList: true, subtree: true });
    }

    const magneticElements = Array.from(
      scope.querySelectorAll<HTMLElement>(".auth-submit, .auth-logo-image"),
    );
    const cleanups = magneticElements.map((element) => {
      const handleMove = (event: MouseEvent) => {
        const rect = element.getBoundingClientRect();
        const dx = event.clientX - rect.left - rect.width / 2;
        const dy = event.clientY - rect.top - rect.height / 2;
        element.style.transform = `translate(${dx * 0.08}px, ${dy * 0.12}px)`;
      };
      const handleLeave = () => {
        element.style.transform = "";
      };

      element.addEventListener("mousemove", handleMove);
      element.addEventListener("mouseleave", handleLeave);

      return () => {
        element.removeEventListener("mousemove", handleMove);
        element.removeEventListener("mouseleave", handleLeave);
      };
    });

    return () => {
      observer?.disconnect();
      mutationObserver?.disconnect();
      for (const cleanup of cleanups) {
        cleanup();
      }
    };
  });
}
