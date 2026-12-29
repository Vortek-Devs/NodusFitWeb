"use client";

import { useMemo, useRef, useState } from "react";
import { navigateWhenPwaOpeningDone } from "@/components/pwa/opening/opening-gate";
import { useMountEffect } from "@/hooks/use-mount-effect";
import {
  type AccessAccountState,
  getAccessAccountState,
} from "@/lib/auth/access-account";
import {
  type AuthActionResult,
  type AuthRole,
  completeVerifiedStudentInvite,
  type InviteValidation,
  personalEmailLogin,
  personalEmailRegister,
  personalGoogleLogin,
  personalGoogleStart,
  readCanonicalMe,
  requestVerificationEmail,
  resolveAuthenticatedAccess,
  studentGoogleLogin,
  studentGoogleRegister,
  studentLogin,
  studentRegister,
} from "@/lib/auth/access-actions";
import {
  type InviteCompletionResult,
  verificationRequired,
} from "@/lib/auth/auth-result";
import { getPasswordStrength, isEmail } from "@/lib/auth/password-policy";
import { buildVerificationCallback } from "@/lib/auth/verification-callback";
import { authClient } from "@/lib/auth-client";

// Lógica compartilhada entre /acesso (visual desktop) e /acesso-pwa (visual App).
// Nenhuma regra de autenticação é duplicada: os dois clientes usam este controlador,
// as mesmas actions e o mesmo SessionCompletion.

export const ACCESS_HEADING_ID = "auth-panel-heading";
export const ACCESS_CONFIRMATION_FAILURE =
  "Não foi possível confirmar seu acesso. Tente novamente.";
const CREDENTIAL_FAILURE_CODE = "INVALID_EMAIL_OR_PASSWORD";
export const ALLOWED_POST_AUTH_DESTINATIONS = new Set([
  "/personal",
  "/onboarding",
  "/student",
]);

export type OAuthNotice = { tone: "status" | "alert"; message: string };
export type PanelTab = "login" | "register";
export type SubmitTarget =
  | "personal-login"
  | "personal-google-login"
  | "personal-google-register"
  | "personal-register"
  | "student-login"
  | "student-google-login"
  | "student-google-register"
  | "student-register"
  | "verification-resend";
export type SubmitResult = {
  target: SubmitTarget;
  response: AuthActionResult;
};
export type InviteAttempts = {
  identity?: string;
  completions: Map<string, Promise<InviteCompletionResult>>;
};
export type PersonalRegisterForm = {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  confirmPassword: string;
};
export type StudentForm = {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
};

export const emptyPersonalRegister: PersonalRegisterForm = {
  firstName: "",
  lastName: "",
  email: "",
  password: "",
  confirmPassword: "",
};
export const emptyStudentForm: StudentForm = {
  name: "",
  email: "",
  password: "",
  confirmPassword: "",
};

export interface AccessFlowProps {
  initialRole: AuthRole;
  invite: InviteValidation;
  token?: string;
  emailVerifiedCallback?: boolean;
  verificationPending?: boolean;
  accountError?: string;
  oauthError?: string;
  oauthFlow?: "login" | "signup";
  /** Navegação após login/cadastro autenticado; padrão: window.location.assign. */
  navigate?: (url: string) => void;
}

export function getOAuthNotice({
  canRegisterStudent,
  oauthError,
  oauthFlow,
  role,
}: {
  oauthError?: string;
  oauthFlow?: "login" | "signup";
  role: AuthRole;
  canRegisterStudent: boolean;
}): OAuthNotice | null {
  if (!oauthError) return null;
  if (oauthError === "signup_disabled" && oauthFlow !== "signup") {
    if (role === "aluno" && !canRegisterStudent)
      return {
        tone: "status",
        message: "Use o link de convite do seu personal para criar sua conta de aluno.",
      };
    return {
      tone: "status",
      message: "Conclua a criação da sua conta para continuar com o Google.",
    };
  }
  return {
    tone: "alert",
    message: "Não foi possível concluir o acesso com Google. Tente novamente.",
  };
}

export function isAllowedPostAuthDestination(path: string): boolean {
  return ALLOWED_POST_AUTH_DESTINATIONS.has(path);
}

export function isCredentialFailureResponse(response: AuthActionResult): boolean {
  return response.status === "error" && response.code === CREDENTIAL_FAILURE_CODE;
}

export function focusAuthHeading(): void {
  if (typeof window === "undefined") return;
  const focus = () => document.getElementById(ACCESS_HEADING_ID)?.focus();
  if (typeof window.requestAnimationFrame === "function") {
    window.requestAnimationFrame(focus);
    return;
  }
  setTimeout(focus, 0);
}

export function retryInviteValidation(): void {
  if (typeof window === "undefined") return;
  if (typeof window.location?.reload === "function") {
    window.location.reload();
  }
}

export function togglePassword(
  key: string,
  setVisiblePasswords: React.Dispatch<React.SetStateAction<Record<string, boolean>>>,
) {
  setVisiblePasswords((current) => ({ ...current, [key]: !current[key] }));
}

export function validatePersonalStep(step: number, form: PersonalRegisterForm) {
  const errors: Record<string, string> = {};

  if (step === 1) {
    if (!form.firstName.trim()) {
      errors.firstName = "Informe seu nome.";
    }
    if (!form.lastName.trim()) {
      errors.lastName = "Informe seu sobrenome.";
    }
    if (!isEmail(form.email)) {
      errors.personalEmail = "Informe um e-mail válido.";
    }
  }

  if (step === 3) {
    if (getPasswordStrength(form.password).score < 2) {
      errors.password = "Use ao menos 8 caracteres e combine letras ou números.";
    }
    if (form.password !== form.confirmPassword) {
      errors.confirmPassword = "As senhas não conferem.";
    }
  }

  return errors;
}

export function validateStudentRegister(form: StudentForm) {
  const errors: Record<string, string> = {};

  if (!form.name.trim()) {
    errors.studentName = "Informe seu nome completo.";
  }
  if (!isEmail(form.email)) {
    errors.studentEmail = "Informe um e-mail válido.";
  }
  if (getPasswordStrength(form.password).score < 2) {
    errors.studentPassword = "Use ao menos 8 caracteres e combine letras ou números.";
  }
  if (form.password !== form.confirmPassword) {
    errors.studentConfirmPassword = "As senhas não conferem.";
  }

  return errors;
}

export function getInviteMessage(status: InviteValidation["status"]) {
  if (status === "unavailable") {
    return {
      title: "Serviço de convite indisponível",
      description:
        "Não foi possível validar o convite agora. Tente novamente em instantes.",
    };
  }

  if (status === "expired") {
    return {
      title: "Convite expirado",
      description: "Este link não está mais ativo. Peça um novo convite ao seu personal.",
    };
  }

  if (status === "invalid") {
    return {
      title: "Convite inválido",
      description: "Não encontramos este convite. Confira o link recebido no WhatsApp.",
    };
  }

  return {
    title: "Convite necessário",
    description:
      "Abra esta página pelo link enviado pelo seu personal para liberar o cadastro.",
  };
}

export function safeVerificationCallback(role: AuthRole, token?: string) {
  if (role === "aluno" && !token) return "/acesso?perfil=aluno&emailVerificado=1";
  try {
    return buildVerificationCallback(role, token);
  } catch {
    return null;
  }
}

export interface SessionAccessSuccess {
  status: "authenticated";
  redirectTo: string;
  userRole: AuthRole;
}
export interface SessionAccessAccountState {
  status: "account-state";
  state: AccessAccountState;
}
export interface SessionAccessError {
  status: "error";
  message: string;
}
export type SessionAccessResolution =
  | SessionAccessSuccess
  | SessionAccessAccountState
  | SessionAccessError;

export type SessionResolveAccess = (
  sessionUserId: string,
  verifiedCallback: boolean,
) => Promise<SessionAccessResolution>;

async function defaultResolveAccess(
  sessionUserId: string,
  verifiedCallback: boolean,
): Promise<SessionAccessResolution> {
  const result = await resolveAuthenticatedAccess(
    sessionUserId,
    verifiedCallback ? "email" : "google",
  );
  if (result.status === "authenticated") {
    return {
      status: "authenticated",
      redirectTo: result.redirectTo,
      userRole: result.user.role,
    };
  }
  return { status: "error", message: result.message };
}

/** Resolve o estado da conta do PWA a partir do /me canônico. */
export async function resolveAccessAccount(
  sessionUserId: string,
  options: { personalIncompleteAsState?: boolean; signal?: AbortSignal } = {},
): Promise<SessionAccessResolution> {
  const read = await readCanonicalMe(sessionUserId, options.signal);
  if (read.status !== "ok") {
    return { status: "error", message: ACCESS_CONFIRMATION_FAILURE };
  }
  const state = getAccessAccountState(read.me);
  if (state.kind === "unavailable") {
    return { status: "error", message: ACCESS_CONFIRMATION_FAILURE };
  }
  if (state.kind === "ready") {
    return {
      status: "authenticated",
      redirectTo: state.destination,
      userRole: read.me.user.role === "ALUNO" ? "aluno" : "personal",
    };
  }
  if (
    state.kind === "personal-incomplete" &&
    read.me.onboarding.required &&
    !options.personalIncompleteAsState
  ) {
    return { status: "authenticated", redirectTo: "/onboarding", userRole: "personal" };
  }
  return { status: "account-state", state };
}

/**
 * Um único dono da identidade/sessão aceita o convite e navega. O StrictMode
 * reconecta à mesma promessa; identidade trocada não aceita nem navega.
 */
export function SessionCompletion({
  sessionUserId,
  token,
  verifiedCallback,
  attempts,
  resolveAccess = defaultResolveAccess,
  onAccountState,
  onSignOut,
  resultClassName = "auth-result",
  errorClassName = "auth-result error",
  actionClassName = "auth-result-action",
  pendingMessage = "Confirmando seu acesso...",
}: {
  sessionUserId: string;
  token?: string;
  verifiedCallback: boolean;
  attempts: React.RefObject<InviteAttempts>;
  resolveAccess?: SessionResolveAccess;
  onAccountState?: (state: AccessAccountState) => void;
  /** Quando informado, a falha de confirmação oferece sair e entrar com outra conta. */
  onSignOut?: () => void | Promise<void>;
  resultClassName?: string;
  errorClassName?: string;
  actionClassName?: string;
  pendingMessage?: string;
}) {
  const active = useRef(false);
  const completion = useRef<Promise<void> | null>(null);
  const [message, setMessage] = useState(pendingMessage);
  const [failed, setFailed] = useState(false);
  useMountEffect(() => {
    active.current = true;
    if (attempts.current.identity !== sessionUserId) {
      attempts.current = { identity: sessionUserId, completions: new Map() };
    }
    const identityAttempts = attempts.current.completions;
    completion.current ??= (async function finish(): Promise<void> {
      const result = await resolveAccess(sessionUserId, verifiedCallback);
      if (!active.current) return;
      if (result.status === "error") {
        setMessage(result.message);
        setFailed(true);
        return;
      }
      // Aluno sem perfil (student-invite-pending) com token na URL ainda não foi
      // aceito: o perfil só nasce no aceite, então tenta aceitar antes de mostrar
      // a tela de convite pendente. Estados bloqueados/desativados/não verificados
      // continuam voltando como account-state e nunca chegam ao aceite.
      const pendingStudentInvite =
        result.status === "account-state" &&
        result.state.kind === "student-invite-pending";
      const shouldAcceptStudentInvite =
        Boolean(token) &&
        (pendingStudentInvite ||
          (result.status === "authenticated" && result.userRole === "aluno"));
      if (shouldAcceptStudentInvite && token) {
        const key = `${sessionUserId}:${token}`;
        let acceptance = identityAttempts.get(key);
        if (!acceptance) {
          // Bound this page's history; a different account receives a fresh map.
          if (identityAttempts.size >= 16) {
            const oldest = identityAttempts.keys().next().value;
            if (oldest) identityAttempts.delete(oldest);
          }
          acceptance = completeVerifiedStudentInvite(token, () => active.current);
          identityAttempts.set(key, acceptance);
        }
        const accepted = await acceptance;
        if (!active.current) return;
        if (accepted.status === "cancelled") {
          // No accept request started. Remove only that cancelled attempt;
          // this mounted identity must pass canonical validation again to retry.
          if (identityAttempts.get(key) === acceptance) identityAttempts.delete(key);
          return finish();
        }
        if (accepted.status === "error") {
          if (identityAttempts.get(key) === acceptance) identityAttempts.delete(key);
          setMessage(accepted.message);
          setFailed(true);
          return;
        }
        if (!isAllowedPostAuthDestination(accepted.redirectTo)) {
          setMessage(ACCESS_CONFIRMATION_FAILURE);
          setFailed(true);
          return;
        }
        // No PWA instalado a ida para a área espera a abertura animada terminar.
        navigateWhenPwaOpeningDone(accepted.redirectTo, (url) =>
          window.location.replace(url),
        );
        return;
      }
      if (result.status === "account-state") {
        if (onAccountState) {
          onAccountState(result.state);
          return;
        }
        setMessage(ACCESS_CONFIRMATION_FAILURE);
        setFailed(true);
        return;
      }
      if (!isAllowedPostAuthDestination(result.redirectTo)) {
        setMessage(ACCESS_CONFIRMATION_FAILURE);
        setFailed(true);
        return;
      }
      navigateWhenPwaOpeningDone(result.redirectTo, (url) =>
        window.location.replace(url),
      );
    })().catch(() => {
      if (!active.current) return;
      setMessage(ACCESS_CONFIRMATION_FAILURE);
      setFailed(true);
    });
    return () => {
      active.current = false;
    };
  });
  if (failed)
    return (
      <div role="alert" className={errorClassName}>
        <span>{message}</span>
        <button
          type="button"
          className={actionClassName}
          onClick={() => window.location.reload()}
        >
          Tentar novamente
        </button>
        {onSignOut ? (
          <button
            type="button"
            className={actionClassName}
            onClick={() => void onSignOut()}
          >
            Sair e entrar com outra conta
          </button>
        ) : null}
      </div>
    );
  return (
    <p role="status" className={resultClassName}>
      {message}
    </p>
  );
}

/** Controlador único de estado e ações de autenticação das duas telas de acesso. */
export function useAccessAuthFlow({
  initialRole,
  invite,
  token,
  verificationPending = false,
  accountError,
  oauthError,
  oauthFlow,
  navigate,
}: AccessFlowProps) {
  const navigateTo = navigate ?? ((url: string) => window.location.assign(url));
  const startsOnRegister = oauthFlow === "signup" || oauthError === "signup_disabled";
  const [activeRole, setActiveRole] = useState<AuthRole>(initialRole);
  const [personalTab, setPersonalTab] = useState<PanelTab>(
    startsOnRegister ? "register" : "login",
  );
  const [studentTab, setStudentTab] = useState<PanelTab>(
    startsOnRegister && invite.status === "valid" ? "register" : "login",
  );
  const [personalStep, setPersonalStep] = useState(1);
  const [personalRegister, setPersonalRegister] =
    useState<PersonalRegisterForm>(emptyPersonalRegister);
  const [studentForm, setStudentForm] = useState<StudentForm>(emptyStudentForm);
  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState<SubmitTarget | null>(null);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [loginEmail, setLoginEmail] = useState("");
  const [stepAnnouncement, setStepAnnouncement] = useState("");
  const [oauthNotice, setOauthNotice] = useState<OAuthNotice | null>(() =>
    getOAuthNotice({
      oauthError,
      oauthFlow,
      role: initialRole,
      canRegisterStudent: invite.status === "valid",
    }),
  );
  const session = authClient.useSession();
  const inviteAttempts = useRef<InviteAttempts>({ completions: new Map() });
  const autoSignupFlows = useRef<Set<string>>(new Set());

  const [verificationFeedback, setVerificationFeedback] = useState("");
  const [dismissedVerification, setDismissedVerification] = useState(false);
  const requestVersion = useRef(0);
  useMountEffect(() => () => {
    requestVersion.current += 1;
  });
  const pendingEmail =
    verificationPending && !dismissedVerification ? session.data?.user.email : undefined;
  const pendingCallback =
    initialRole === "aluno" && !token
      ? "/acesso?perfil=aluno&emailVerificado=1"
      : safeVerificationCallback(initialRole, token);
  const verification =
    result?.response.status === "verification-required"
      ? result.response
      : pendingEmail && pendingCallback
        ? verificationRequired(pendingEmail, pendingCallback)
        : null;

  function resumeGoogleSignup(flow: AuthRole) {
    autoSignupFlows.current.add(flow);
    if (flow === "aluno" && token) void submitStudentGoogleRegister();
    else if (flow === "personal") void startGoogleRegister();
  }

  // A landing com signup_disabled veio de um login Google sem conta existente.
  // Retomar automaticamente o cadastro explicito (requestSignUp), uma unica vez
  // por papel e aba: o proprio retorno com erro de signup usa oauthFluxo=signup,
  // entao tentativas seguintes ficam no caminho manual (sem loop de redirect).
  useMountEffect(() => {
    if (oauthError !== "signup_disabled" || oauthFlow === "signup") return;
    if (session.data?.user) return;
    if (initialRole === "aluno" && (invite.status !== "valid" || !token)) return;
    const marker = `sulco-google-signup-auto:${initialRole}`;
    try {
      if (window.sessionStorage.getItem(marker)) return;
      window.sessionStorage.setItem(marker, "1");
    } catch {
      // Sem storage disponivel, o caminho manual permanece na etapa 1.
      return;
    }
    resumeGoogleSignup(initialRole);
  });

  async function handleResend() {
    if (verification?.status !== "verification-required" || submitting) return;
    const version = ++requestVersion.current;
    setSubmitting("verification-resend");
    setVerificationFeedback("");
    try {
      const response = await requestVerificationEmail(
        verification.email,
        verification.callbackURL,
      );
      if (version === requestVersion.current) setVerificationFeedback(response.message);
    } catch {
      if (version === requestVersion.current)
        setVerificationFeedback(
          "Não foi possível solicitar um novo e-mail. Tente novamente.",
        );
    } finally {
      if (version === requestVersion.current) setSubmitting(null);
    }
  }

  const personalStrength = useMemo(
    () => getPasswordStrength(personalRegister.password),
    [personalRegister.password],
  );
  const studentStrength = useMemo(
    () => getPasswordStrength(studentForm.password),
    [studentForm.password],
  );
  const canRegisterStudent = invite.status === "valid";
  const activeTab = activeRole === "personal" ? personalTab : studentTab;
  const tone: "dark" | "light" = activeRole === "personal" ? "dark" : "light";

  function switchRole(role: AuthRole) {
    requestVersion.current += 1;
    setSubmitting(null);
    setDismissedVerification(true);
    setActiveRole(role);
    setResult(null);
    setFieldErrors({});
    setOauthNotice(null);
    setStepAnnouncement("");
  }

  function setPersonalField<Key extends keyof PersonalRegisterForm>(
    key: Key,
    value: PersonalRegisterForm[Key],
  ) {
    setPersonalRegister((current) => ({ ...current, [key]: value }));
    if (key === "email" && fieldErrors.personalEmail) {
      setFieldErrors((current) => ({ ...current, personalEmail: "" }));
    }
  }

  function setStudentField<Key extends keyof StudentForm>(
    key: Key,
    value: StudentForm[Key],
  ) {
    setStudentForm((current) => ({ ...current, [key]: value }));
  }

  function changeTab(tab: PanelTab) {
    requestVersion.current += 1;
    setSubmitting(null);
    setDismissedVerification(true);
    setVerificationFeedback("");
    setOauthNotice(null);
    setStepAnnouncement("");
    if (activeRole === "aluno" && tab === "register" && !canRegisterStudent) {
      setResult({
        target: "student-register",
        response: {
          status: "error",
          message: getInviteMessage(invite.status).description,
        },
      });
      return;
    }

    if (activeRole === "personal") {
      setPersonalTab(tab);
      if (tab === "login") {
        setPersonalStep(1);
      }
    } else {
      setStudentTab(tab);
    }

    setResult(null);
    setFieldErrors({});
  }

  function createAccountFromLogin(target: SubmitTarget) {
    const canCreatePersonal = target === "personal-login";
    const canCreateStudent = target === "student-login" && canRegisterStudent;
    if (!canCreatePersonal && !canCreateStudent) return;
    const resultEmail =
      result?.response.status === "error" ? result.response.email : undefined;
    const email = (resultEmail ?? loginEmail).trim();
    requestVersion.current += 1;
    setSubmitting(null);
    setResult(null);
    setFieldErrors({});
    setOauthNotice(null);

    if (canCreatePersonal) {
      setPersonalRegister((current) => ({
        ...current,
        email,
        password: "",
        confirmPassword: "",
      }));
      setPersonalStep(1);
      setPersonalTab("register");
      setStepAnnouncement(
        "Etapa de cadastro aberta. Preencha os dados para criar sua conta.",
      );
    } else {
      setStudentForm((current) => ({
        ...current,
        email,
        password: "",
        confirmPassword: "",
      }));
      setStudentTab("register");
      setStepAnnouncement(
        "Etapa de cadastro por convite aberta. Preencha os dados para criar sua conta.",
      );
    }
    focusAuthHeading();
  }

  function retryFromResult() {
    requestVersion.current += 1;
    setSubmitting(null);
    setResult(null);
    setFieldErrors({});
    setOauthNotice(null);
    setStepAnnouncement("");
  }

  function nextPersonalStep() {
    const errors = validatePersonalStep(personalStep, personalRegister);

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setPersonalStep((step) => Math.min(step + 1, 3));
  }

  async function submitPersonalLogin(formData: FormData) {
    const email = String(formData.get("personal-login-email") ?? "").trim();
    setLoginEmail(email);
    await submit("personal-login", () =>
      personalEmailLogin(email, String(formData.get("personal-login-password") ?? "")),
    );
  }

  async function submitGoogleLogin() {
    await submit("personal-google-login", () => personalGoogleLogin());
  }

  async function startGoogleRegister() {
    // The Google signup itself happens on the provider callback: Better Auth
    // creates the account (requestSignUp), starts the session and redirects
    // back to this page, where SessionCompletion resolves the destination.
    await submit("personal-google-register", () => personalGoogleStart());
  }

  async function submitPersonalRegister() {
    const errors = validatePersonalStep(3, personalRegister);

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    await submit("personal-register", () =>
      personalEmailRegister({
        firstName: personalRegister.firstName,
        lastName: personalRegister.lastName,
        email: personalRegister.email,
        password: personalRegister.password,
      }),
    );
  }

  async function submitStudentLogin(formData: FormData) {
    const email = String(formData.get("student-login-email") ?? "").trim();
    setLoginEmail(email);
    await submit("student-login", () =>
      studentLogin(email, String(formData.get("student-login-password") ?? ""), token),
    );
  }

  async function submitStudentGoogleLogin() {
    await submit("student-google-login", () => studentGoogleLogin(token));
  }

  async function submitStudentGoogleRegister() {
    await submit("student-google-register", () => studentGoogleRegister(invite, token));
  }

  async function submitStudentRegister() {
    const errors = validateStudentRegister(studentForm);

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    await submit("student-register", () =>
      studentRegister(
        invite,
        studentForm.email,
        studentForm.name,
        studentForm.password,
        token,
      ),
    );
  }

  async function submit(
    target: SubmitTarget,
    action: () => Promise<AuthActionResult>,
    afterSubmit?: (response: AuthActionResult) => void,
  ) {
    if (submitting) return;
    const version = ++requestVersion.current;
    setSubmitting(target);
    setResult(null);
    setOauthNotice(null);
    setStepAnnouncement("");

    let response: AuthActionResult;
    try {
      response = await action();
    } catch {
      response = { status: "error", message: "Não foi possível concluir a operação." };
    }

    if (version !== requestVersion.current) return;
    setSubmitting(null);
    if (
      response.status === "authenticated" &&
      !isAllowedPostAuthDestination(response.redirectTo)
    ) {
      setResult({
        target,
        response: { status: "error", message: ACCESS_CONFIRMATION_FAILURE },
      });
      return;
    }
    setResult({ target, response });
    afterSubmit?.(response);

    if (response.status === "authenticated") {
      navigateTo(response.redirectTo);
      return;
    }

    if (response.status === "error" && response.field === "email") {
      setPersonalStep(1);
      setFieldErrors((current) => ({ ...current, personalEmail: response.message }));
    }
  }

  return {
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
    loginEmail,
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
    accountError,
    token,
    invite,
    initialRole,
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
    setResult,
    setFieldErrors,
    setSubmitting,
    setOauthNotice,
  };
}

export type AccessAuthFlow = ReturnType<typeof useAccessAuthFlow>;
