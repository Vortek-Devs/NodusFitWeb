"use client";

import Link from "next/link";
import {
  type ChangeEvent,
  type FormEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  buildPersonalProfilePayload,
  formatFieldWithCaret,
  hasPersonalProfileErrors,
  PERSONAL_PROFILE_FIELD_HINTS,
  PERSONAL_PROFILE_FIELD_LABELS,
  PERSONAL_PROFILE_FIELD_ORDER,
  type PersonalProfileField,
  type PersonalProfileFieldErrors,
  type PersonalProfileFormValues,
  validatePersonalProfileField,
  validatePersonalProfileValues,
} from "@/features/onboarding/personal-profile-form";
import { cn } from "@/lib/utils";

const useSafeLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const specialties = [
  "Hipertrofia",
  "Emagrecimento",
  "Performance",
  "Reabilitacao",
  "Funcional",
];

type ProblemDetails = {
  code?: string;
  detail?: string;
  errors?: Record<string, string[]>;
};

const fieldClassName =
  "min-h-11 w-full rounded-lg border border-border bg-surface px-3 py-2 text-base text-ink-primary placeholder:text-ink-tertiary transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger aria-invalid:focus-visible:outline-danger";
const labelClassName = "text-sm font-semibold text-ink-primary";

const fieldConfig: Record<
  PersonalProfileField,
  {
    autoCapitalize: "characters" | "none";
    autoComplete: string;
    inputMode: "numeric" | "tel" | "text";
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

function readBackendError(body: ProblemDetails): string {
  const fieldErrors = Object.values(body.errors ?? {})
    .flat()
    .filter(
      (message): message is string => typeof message === "string" && !!message.trim(),
    );
  if (fieldErrors[0]) return fieldErrors[0];
  if (typeof body.detail === "string" && body.detail.trim()) return body.detail;
  return "Não foi possível salvar o perfil.";
}

export default function OnboardingPage() {
  const [values, setValues] = useState<PersonalProfileFormValues>({
    cpf: "",
    cref: "",
    telefone: "",
    especialidade: "Hipertrofia",
  });
  const [touched, setTouched] = useState<Partial<Record<PersonalProfileField, boolean>>>(
    {},
  );
  const [submitted, setSubmitted] = useState(false);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inputRefs = useRef<
    Partial<Record<PersonalProfileField, HTMLInputElement | null>>
  >({});
  const pendingCarets = useRef<Partial<Record<PersonalProfileField, number>>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const focusSummaryRef = useRef(false);

  const validationErrors: PersonalProfileFieldErrors =
    validatePersonalProfileValues(values);
  const invalidFields = PERSONAL_PROFILE_FIELD_ORDER.filter(
    (field) => validationErrors[field] !== undefined,
  );
  const summaryVisible = submitted && hasPersonalProfileErrors(validationErrors);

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
    if (!focusSummaryRef.current) return;
    focusSummaryRef.current = false;
    summaryRef.current?.focus();
  });

  function handleFieldChange(
    field: PersonalProfileField,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const input = event.currentTarget;
    // Limitação documentada: a máscara reescreve o valor a cada onChange,
    // inclusive durante composição IME; estes campos aceitam apenas ASCII.
    const rawValue = input.value;
    const rawCaret = input.selectionStart ?? rawValue.length;
    const { value, caret } = formatFieldWithCaret(field, rawValue, rawCaret);
    pendingCarets.current[field] = caret;
    setValues((current) => ({ ...current, [field]: value }));
    if (backendError) setBackendError(null);
  }

  function handleFieldBlur(field: PersonalProfileField) {
    setTouched((current) => (current[field] ? current : { ...current, [field]: true }));
  }

  function focusInvalidField(field: PersonalProfileField) {
    inputRefs.current[field]?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const errors = validatePersonalProfileValues(values);
    setSubmitted(true);
    if (hasPersonalProfileErrors(errors)) {
      focusSummaryRef.current = true;
      return;
    }

    setPending(true);
    setBackendError(null);
    try {
      const response = await fetch("/api/backend/v1/me/personal-profile", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify(buildPersonalProfilePayload(values)),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as ProblemDetails;
        setBackendError(readBackendError(body));
        return;
      }

      window.location.assign("/personal/students");
    } catch {
      setBackendError("Não foi possível salvar o perfil. Tente novamente.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-page px-4 pt-[calc(2.5rem+env(safe-area-inset-top))] pb-10 text-ink-primary sm:px-6">
      <section
        aria-labelledby="onboarding-title"
        className="w-full max-w-lg rounded-2xl border border-border bg-elevated p-5 shadow-card sm:p-8"
      >
        <Link
          aria-label="Sulco FitApp"
          className="inline-flex min-h-11 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          href="/"
        >
          {/* biome-ignore lint/performance/noImgElement: brand mark loads without the next/image loader, which breaks without a configured image pipeline */}
          <img
            alt=""
            className="h-11 w-auto"
            decoding="async"
            height={181}
            src="/brand/sulco-fitapp-logo.png"
            width={427}
          />
        </Link>
        <p className="mt-4 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-ink-brand">
          Perfil profissional
        </p>
        <h1
          className="mt-2 font-display text-3xl tracking-normal text-ink-primary"
          id="onboarding-title"
        >
          Complete seu perfil profissional
        </h1>
        <p className="mt-2 text-sm leading-6 text-ink-secondary">
          Esses dados liberam o cadastro de alunos e a operação do personal.
        </p>

        <form className="mt-6 flex flex-col gap-4" noValidate onSubmit={submit}>
          {summaryVisible ? (
            <div
              className="rounded-lg border border-danger/40 bg-danger-bg px-4 py-3 text-sm text-danger-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              ref={summaryRef}
              role="alert"
              tabIndex={-1}
            >
              <p className="font-semibold">Revise os campos para continuar:</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {invalidFields.map((field) => (
                  <li key={field}>
                    <a
                      className="underline underline-offset-2 hover:text-ink-primary"
                      href={`#${field}`}
                      onClick={(event) => {
                        event.preventDefault();
                        focusInvalidField(field);
                      }}
                    >
                      {PERSONAL_PROFILE_FIELD_LABELS[field]}: {validationErrors[field]}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {PERSONAL_PROFILE_FIELD_ORDER.map((field) => {
            const config = fieldConfig[field];
            const showError = submitted || touched[field];
            const errorMessage = showError
              ? validatePersonalProfileField(field, values[field])
              : null;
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
              className={fieldClassName}
              id="especialidade"
              name="especialidade"
              onChange={(event) =>
                setValues((current) => ({
                  ...current,
                  especialidade: event.target.value,
                }))
              }
              value={values.especialidade}
            >
              {specialties.map((specialty) => (
                <option key={specialty}>{specialty}</option>
              ))}
            </select>
          </div>

          {backendError ? (
            <p
              className="rounded-lg border border-danger/30 bg-danger-bg px-3 py-2 text-sm font-semibold text-danger-text"
              role="alert"
            >
              {backendError}
            </p>
          ) : null}
          <button
            aria-busy={pending || undefined}
            className="inline-flex min-h-12 items-center justify-center rounded-lg bg-brand-400 px-5 text-sm font-bold text-on-brand transition-colors hover:bg-brand-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:pointer-events-none disabled:opacity-50"
            disabled={pending}
            type="submit"
          >
            {pending ? "Salvando..." : "Salvar perfil"}
          </button>
        </form>
      </section>
    </main>
  );
}
