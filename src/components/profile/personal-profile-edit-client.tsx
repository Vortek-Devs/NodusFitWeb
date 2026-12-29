"use client";

import { useRouter } from "next/navigation";
import {
  type ChangeEvent,
  type FormEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { PersonalProfilePhoto } from "@/components/profile/personal-profile-photo";
import {
  buildPersonalProfilePayload,
  formatFieldWithCaret,
  formatPersonalProfileField,
  hasPersonalProfileErrors,
  PERSONAL_PROFILE_FIELD_HINTS,
  PERSONAL_PROFILE_FIELD_LABELS,
  PERSONAL_PROFILE_FIELD_ORDER,
  type PersonalProfileField,
  type PersonalProfileFormValues,
  validatePersonalProfileField,
  validatePersonalProfileValues,
} from "@/features/onboarding/personal-profile-form";
import {
  type EditableProfileField,
  type EditableProfileFieldErrors,
  fetchPersonalProfile,
  type PersonalProfile,
  PersonalProfileLoadError,
  savePersonalProfile,
} from "@/features/profile/profile-api";
import {
  type AvatarSource,
  isAvatarImageUrl,
  isAvatarSource,
} from "@/lib/contracts/nodus-api";
import { cn } from "@/lib/utils";

const useSafeLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const specialties = [
  "Hipertrofia",
  "Emagrecimento",
  "Performance",
  "Reabilitacao",
  "Funcional",
];

const fieldClassName =
  "min-h-12 w-full rounded-xl border border-border bg-surface px-3 py-2 text-[16px] text-ink-primary placeholder:text-ink-tertiary transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger aria-invalid:focus-visible:outline-danger lg:min-h-11 lg:rounded-lg lg:text-base";
const labelClassName = "text-sm font-semibold text-ink-primary";

const fieldConfig: Record<
  PersonalProfileField,
  {
    autoCapitalize: "characters" | "none";
    autoComplete: string;
    inputMode: "numeric" | "text";
    placeholder: string;
    type: "text" | "tel";
  }
> = {
  cpf: {
    autoCapitalize: "none",
    autoComplete: "off",
    inputMode: "numeric",
    placeholder: "529.982.247-25",
    type: "text",
  },
  cref: {
    autoCapitalize: "characters",
    autoComplete: "off",
    inputMode: "text",
    placeholder: "123456-G/SP",
    type: "text",
  },
  telefone: {
    autoCapitalize: "none",
    autoComplete: "tel-national",
    inputMode: "numeric",
    placeholder: "(11) 99999-9999",
    type: "tel",
  },
};

const SUMMARY_FIELD_ORDER: readonly EditableProfileField[] = [
  ...PERSONAL_PROFILE_FIELD_ORDER,
  "especialidade",
];

const FIELD_LABELS: Record<EditableProfileField, string> = {
  ...PERSONAL_PROFILE_FIELD_LABELS,
  especialidade: "Especialidade",
};

const SESSION_REDIRECT = "/acesso?perfil=personal";
const ONBOARDING_REDIRECT = "/onboarding";
const ACCOUNT_MISMATCH_MESSAGE =
  "Não foi possível confirmar o perfil desta conta. Recarregue a página.";
const REFRESH_DIRTY_HINT = "Salve ou descarte suas alterações para atualizar os dados.";

function profileToFormValues(profile: PersonalProfile): PersonalProfileFormValues {
  return {
    cpf: formatPersonalProfileField("cpf", profile.cpf),
    cref: formatPersonalProfileField("cref", profile.cref),
    telefone: formatPersonalProfileField("telefone", profile.telefone),
    especialidade: profile.especialidade ?? "",
  };
}

function sameProfileValues(
  left: PersonalProfileFormValues,
  right: PersonalProfileFormValues,
): boolean {
  return (
    left.cpf === right.cpf &&
    left.cref === right.cref &&
    left.telefone === right.telefone &&
    left.especialidade === right.especialidade
  );
}

function hasFieldErrors(errors: EditableProfileFieldErrors): boolean {
  return hasPersonalProfileErrors(errors) || typeof errors.especialidade === "string";
}

interface PersonalProfileEditClientProps {
  expectedUserId: string;
  expectedProfileId: string;
}

interface ProfilePhotoState {
  image: string | null;
  avatarSource: AvatarSource;
}

/**
 * Sanitiza a borda de consumo do contrato proposto VOR-178: só habilita a
 * foto quando avatarSource é um valor conhecido. Com avatarSource válido, uma
 * image inválida degrada apenas a imagem para o fallback de iniciais (mantendo
 * os controles para trocar a foto); avatarSource ausente/inválido desabilita a
 * seção inteira (tela como hoje).
 */
function readProfilePhotoState(user: {
  image?: unknown;
  avatarSource?: unknown;
}): ProfilePhotoState | null {
  if (!isAvatarSource(user.avatarSource)) return null;
  const { avatarSource } = user;
  if (user.image === undefined || user.image === null || !isAvatarImageUrl(user.image)) {
    return { image: null, avatarSource };
  }
  return { image: user.image, avatarSource };
}

export function PersonalProfileEditClient({
  expectedUserId,
  expectedProfileId,
}: PersonalProfileEditClientProps) {
  const router = useRouter();
  const [values, setValues] = useState<PersonalProfileFormValues>({
    cpf: "",
    cref: "",
    telefone: "",
    especialidade: "",
  });
  const [baseline, setBaseline] = useState<PersonalProfileFormValues>({
    cpf: "",
    cref: "",
    telefone: "",
    especialidade: "",
  });
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [redirectTarget, setRedirectTarget] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [photo, setPhoto] = useState<ProfilePhotoState | null>(null);
  const [accountName, setAccountName] = useState("");
  const [touched, setTouched] = useState<Partial<Record<PersonalProfileField, boolean>>>(
    {},
  );
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<EditableProfileFieldErrors>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inputRefs = useRef<
    Partial<Record<PersonalProfileField, HTMLInputElement | null>>
  >({});
  const selectRef = useRef<HTMLSelectElement | null>(null);
  const pendingCarets = useRef<Partial<Record<PersonalProfileField, number>>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const generalErrorRef = useRef<HTMLParagraphElement>(null);
  const focusSummaryRef = useRef(false);
  const focusGeneralErrorRef = useRef(false);
  const pendingFocusFieldRef = useRef<EditableProfileField | null>(null);
  const hasLoadedRef = useRef(false);
  const redirectedToRef = useRef<string | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: loadAttempt re-dispara o carregamento/atualização manual.
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    if (hasLoadedRef.current) {
      setRefreshing(true);
      setRefreshError(null);
    } else {
      setLoadError(null);
    }

    fetchPersonalProfile(controller.signal)
      .then((me) => {
        if (!active) return;
        if (me.user.userId !== expectedUserId || me.user.role !== "PERSONAL") {
          hasLoadedRef.current = false;
          setReady(false);
          setRefreshing(false);
          setRefreshError(null);
          setLoadError(ACCOUNT_MISMATCH_MESSAGE);
          return;
        }
        if (
          me.onboarding.required ||
          me.personalProfile === null ||
          me.user.personalProfileId === null
        ) {
          setRefreshing(false);
          setRedirectTarget(ONBOARDING_REDIRECT);
          return;
        }
        const profile = me.personalProfile;
        if (
          me.user.personalProfileId !== profile.id ||
          profile.id !== expectedProfileId
        ) {
          hasLoadedRef.current = false;
          setReady(false);
          setRefreshing(false);
          setRefreshError(null);
          setLoadError(ACCOUNT_MISMATCH_MESSAGE);
          return;
        }
        hasLoadedRef.current = true;
        setAccountName(me.user.name);
        setPhoto(readProfilePhotoState(me.user));
        const nextValues = profileToFormValues(profile);
        setValues(nextValues);
        setBaseline(nextValues);
        setTouched({});
        setSubmitted(false);
        setServerErrors({});
        setGeneralError(null);
        setNotice(null);
        setRefreshError(null);
        setLoadError(null);
        setReady(true);
        setRefreshing(false);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof Error && error.name === "AbortError") return;
        if (error instanceof PersonalProfileLoadError && error.status === 401) {
          setRefreshing(false);
          setRedirectTarget(SESSION_REDIRECT);
          return;
        }
        if (hasLoadedRef.current) {
          setRefreshing(false);
          setRefreshError(
            "Não foi possível atualizar os dados profissionais. Tente novamente.",
          );
          return;
        }
        setLoadError("Não foi possível carregar seus dados profissionais.");
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [expectedUserId, expectedProfileId, loadAttempt]);

  useEffect(() => {
    if (!redirectTarget) return;
    if (redirectedToRef.current === redirectTarget) return;
    redirectedToRef.current = redirectTarget;
    router.replace(redirectTarget, { scroll: false });
  }, [redirectTarget, router]);

  function handlePhotoChange(next: {
    image: string | null;
    avatarSource: "NONE" | "CUSTOM";
  }) {
    setPhoto((current) =>
      current
        ? { ...current, image: next.image, avatarSource: next.avatarSource }
        : current,
    );
    router.refresh();
  }

  function requestRefresh() {
    if (pending || refreshing || dirty || redirectTarget) return;
    setRefreshError(null);
    if (hasLoadedRef.current) setRefreshing(true);
    else setLoadError(null);
    setLoadAttempt((current) => current + 1);
  }

  const clientErrors = validatePersonalProfileValues(values);
  const dirty = ready && !sameProfileValues(values, baseline);
  const displayedErrors: EditableProfileFieldErrors = {
    ...(submitted ? clientErrors : {}),
    ...serverErrors,
  };
  const summaryVisible = hasFieldErrors(displayedErrors);
  const invalidSummaryFields = SUMMARY_FIELD_ORDER.filter(
    (field) => displayedErrors[field] !== undefined,
  );
  const specialtyOptions =
    values.especialidade && !specialties.includes(values.especialidade)
      ? [values.especialidade, ...specialties]
      : specialties;

  useSafeLayoutEffect(() => {
    for (const field of PERSONAL_PROFILE_FIELD_ORDER) {
      const caret = pendingCarets.current[field];
      if (caret === undefined) continue;
      const input = inputRefs.current[field];
      if (input) input.setSelectionRange(caret, caret);
      pendingCarets.current[field] = undefined;
    }
  });

  useSafeLayoutEffect(() => {
    if (focusSummaryRef.current) {
      focusSummaryRef.current = false;
      summaryRef.current?.focus();
    }
    if (focusGeneralErrorRef.current) {
      focusGeneralErrorRef.current = false;
      generalErrorRef.current?.focus();
    }
    const pendingFocusField = pendingFocusFieldRef.current;
    if (pendingFocusField) {
      pendingFocusFieldRef.current = null;
      if (pendingFocusField === "especialidade") {
        selectRef.current?.focus();
      } else {
        inputRefs.current[pendingFocusField]?.focus();
      }
    }
  });

  function focusField(field: EditableProfileField) {
    if (field === "especialidade") {
      selectRef.current?.focus();
      return;
    }
    inputRefs.current[field]?.focus();
  }

  function clearServerError(field: EditableProfileField) {
    setServerErrors((current) => {
      if (current[field] === undefined) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function clearFeedback() {
    if (generalError) setGeneralError(null);
    if (notice) setNotice(null);
  }

  function handleFieldChange(
    field: PersonalProfileField,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    if (pending || refreshing) return;
    const input = event.currentTarget;
    // A máscara reescreve o valor a cada onChange, inclusive durante composição
    // IME; estes campos aceitam apenas ASCII, como no onboarding.
    const rawValue = input.value;
    const rawCaret = input.selectionStart ?? rawValue.length;
    const { value, caret } = formatFieldWithCaret(field, rawValue, rawCaret);
    pendingCarets.current[field] = caret;
    setValues((current) => ({ ...current, [field]: value }));
    clearServerError(field);
    clearFeedback();
  }

  function handleSpecialtyChange(value: string) {
    if (pending || refreshing) return;
    setValues((current) => ({ ...current, especialidade: value }));
    clearServerError("especialidade");
    clearFeedback();
  }

  function handleFieldBlur(field: PersonalProfileField) {
    setTouched((current) => (current[field] ? current : { ...current, [field]: true }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || refreshing) return;

    const errors = validatePersonalProfileValues(values);
    setSubmitted(true);
    setNotice(null);
    setGeneralError(null);
    setServerErrors({});
    if (hasPersonalProfileErrors(errors)) {
      focusSummaryRef.current = true;
      return;
    }

    setPending(true);
    try {
      const result = await savePersonalProfile(buildPersonalProfilePayload(values));
      if (!result.ok) {
        setServerErrors(result.fieldErrors);
        if (result.message) setGeneralError(result.message);
        const firstInvalid = SUMMARY_FIELD_ORDER.find(
          (field) => result.fieldErrors[field] !== undefined,
        );
        if (firstInvalid) pendingFocusFieldRef.current = firstInvalid;
        else if (result.message) focusGeneralErrorRef.current = true;
        return;
      }
      if (result.profile.id !== expectedProfileId) {
        hasLoadedRef.current = false;
        setReady(false);
        setRefreshing(false);
        setRefreshError(null);
        setTouched({});
        setSubmitted(false);
        setServerErrors({});
        setGeneralError(null);
        setNotice(null);
        setLoadError(ACCOUNT_MISMATCH_MESSAGE);
        return;
      }
      const nextValues = profileToFormValues(result.profile);
      setValues(nextValues);
      setBaseline(nextValues);
      setTouched({});
      setSubmitted(false);
      setServerErrors({});
      setNotice("Perfil atualizado com sucesso.");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  if (redirectTarget) {
    return (
      <p className="text-sm text-ink-secondary" role="status">
        {redirectTarget === SESSION_REDIRECT
          ? "Sessão encerrada. Voltando ao acesso."
          : "Complete seu perfil profissional. Redirecionando para o onboarding."}
      </p>
    );
  }

  if (loadError) {
    return (
      <div
        className="rounded-lg border border-danger/40 bg-danger-bg px-4 py-3 text-sm text-danger-text"
        role="alert"
      >
        <p className="font-semibold">{loadError}</p>
        <button
          className="mt-2 inline-flex min-h-11 items-center justify-center rounded-lg border border-danger/40 bg-surface px-4 text-sm font-bold text-danger-text transition-colors hover:border-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          onClick={requestRefresh}
          type="button"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  if (!ready) {
    return (
      <p className="text-sm text-ink-secondary lg:text-left" role="status">
        Carregando dados profissionais…
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {photo ? (
        <PersonalProfilePhoto
          avatarSource={photo.avatarSource}
          image={photo.image}
          name={accountName}
          onImageChange={handlePhotoChange}
        />
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-brand">
          Perfil profissional
        </p>
        <button
          aria-describedby={dirty ? "refresh-hint" : undefined}
          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-surface px-3 text-sm font-semibold text-ink-primary transition-colors hover:border-brand-400/40 hover:text-ink-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-50"
          disabled={pending || refreshing || dirty}
          onClick={requestRefresh}
          title={dirty ? REFRESH_DIRTY_HINT : undefined}
          type="button"
        >
          Atualizar dados
        </button>
      </div>
      {dirty ? (
        <p className="text-xs leading-5 text-ink-secondary" id="refresh-hint">
          {REFRESH_DIRTY_HINT}
        </p>
      ) : null}
      {refreshing ? (
        <p
          aria-live="polite"
          className="text-xs font-medium text-ink-secondary"
          role="status"
        >
          Atualizando…
        </p>
      ) : null}
      {refreshError ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger/30 bg-danger-bg px-3 py-2 text-sm font-semibold text-danger-text"
          role="alert"
        >
          <p>{refreshError}</p>
          <button
            aria-describedby={dirty ? "refresh-hint" : undefined}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-danger/40 bg-surface px-3 text-sm font-bold text-danger-text transition-colors hover:border-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-50"
            disabled={pending || refreshing || dirty}
            onClick={requestRefresh}
            title={dirty ? REFRESH_DIRTY_HINT : undefined}
            type="button"
          >
            Tentar novamente
          </button>
        </div>
      ) : null}
      <form
        aria-busy={pending || refreshing ? "true" : undefined}
        className="flex flex-col gap-4"
        noValidate
        onSubmit={submit}
      >
        {summaryVisible ? (
          <div
            className="rounded-lg border border-danger/40 bg-danger-bg px-4 py-3 text-sm text-danger-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            ref={summaryRef}
            role="alert"
            tabIndex={-1}
          >
            <p className="font-semibold">Revise os campos para continuar:</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {invalidSummaryFields.map((field) => (
                <li key={field}>
                  <a
                    className="rounded-sm underline underline-offset-2 hover:text-ink-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    href={`#${field}`}
                    onClick={(event) => {
                      event.preventDefault();
                      focusField(field);
                    }}
                  >
                    {FIELD_LABELS[field]}: {displayedErrors[field]}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {PERSONAL_PROFILE_FIELD_ORDER.map((field) => {
          const config = fieldConfig[field];
          const showClientError = submitted || touched[field];
          const errorMessage =
            serverErrors[field] ??
            (showClientError ? validatePersonalProfileField(field, values[field]) : null);
          const hintId = `${field}-hint`;
          const errorId = `${field}-error`;
          const describedBy = errorMessage ? `${hintId} ${errorId}` : hintId;

          return (
            <div className="flex flex-col gap-1.5" key={field}>
              <label className={labelClassName} htmlFor={field}>
                {PERSONAL_PROFILE_FIELD_LABELS[field]}
              </label>
              <div className="flex items-stretch">
                {field === "telefone" ? (
                  <span
                    aria-hidden="true"
                    className="inline-flex min-h-11 shrink-0 select-none items-center rounded-l-lg border border-r-0 border-border bg-surface px-3 text-base font-semibold text-ink-secondary"
                  >
                    +55
                  </span>
                ) : null}
                <input
                  aria-describedby={describedBy}
                  aria-errormessage={errorMessage ? errorId : undefined}
                  aria-invalid={errorMessage ? "true" : undefined}
                  autoCapitalize={config.autoCapitalize}
                  autoComplete={config.autoComplete}
                  className={cn(
                    fieldClassName,
                    field === "telefone" && "min-w-0 flex-1 rounded-l-none",
                  )}
                  disabled={pending || refreshing}
                  id={field}
                  inputMode={config.inputMode}
                  name={field}
                  onBlur={() => handleFieldBlur(field)}
                  onChange={(event) => handleFieldChange(field, event)}
                  placeholder={config.placeholder}
                  ref={(node) => {
                    inputRefs.current[field] = node;
                  }}
                  required
                  spellCheck={false}
                  type={config.type}
                  value={values[field]}
                />
              </div>
              <p className="text-xs leading-5 text-ink-tertiary" id={hintId}>
                {PERSONAL_PROFILE_FIELD_HINTS[field]}
              </p>
              {errorMessage ? (
                <p className="text-xs font-semibold text-danger-text" id={errorId}>
                  {errorMessage}
                </p>
              ) : null}
            </div>
          );
        })}

        <div className="flex flex-col gap-1.5">
          <label className={labelClassName} htmlFor="especialidade">
            Especialidade
          </label>
          <select
            aria-describedby={
              serverErrors.especialidade ? "especialidade-error" : undefined
            }
            aria-errormessage={
              serverErrors.especialidade ? "especialidade-error" : undefined
            }
            aria-invalid={serverErrors.especialidade ? "true" : undefined}
            className={fieldClassName}
            disabled={pending || refreshing}
            id="especialidade"
            name="especialidade"
            onChange={(event) => handleSpecialtyChange(event.currentTarget.value)}
            ref={selectRef}
            value={values.especialidade}
          >
            {values.especialidade === "" ? (
              <option value="">Selecione a especialidade</option>
            ) : null}
            {specialtyOptions.map((specialty) => (
              <option key={specialty} value={specialty}>
                {specialty}
              </option>
            ))}
          </select>
          {serverErrors.especialidade ? (
            <p
              className="text-xs font-semibold text-danger-text"
              id="especialidade-error"
            >
              {serverErrors.especialidade}
            </p>
          ) : null}
        </div>

        {notice ? (
          <p
            className="rounded-lg border border-brand-400/40 bg-brand-400/10 px-3 py-2 text-sm font-semibold text-ink-brand"
            role="status"
          >
            {notice}
          </p>
        ) : null}

        {generalError ? (
          <p
            className="rounded-lg border border-danger/30 bg-danger-bg px-3 py-2 text-sm font-semibold text-danger-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            ref={generalErrorRef}
            role="alert"
            tabIndex={-1}
          >
            {generalError}
          </p>
        ) : null}

        <button
          aria-busy={pending || undefined}
          className="inline-flex min-h-[52px] items-center justify-center rounded-[14px] bg-brand-400 px-5 text-[15px] font-extrabold text-on-brand transition-colors hover:bg-brand-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:pointer-events-none disabled:opacity-50 lg:min-h-12 lg:rounded-lg lg:text-sm lg:font-bold"
          disabled={pending || refreshing}
          type="submit"
        >
          {pending ? "Salvando..." : "Salvar perfil"}
        </button>
      </form>
    </div>
  );
}
