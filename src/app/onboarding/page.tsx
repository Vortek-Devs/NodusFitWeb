"use client";

import { type FormEvent, useState } from "react";

const specialties = [
  "Hipertrofia",
  "Emagrecimento",
  "Performance",
  "Reabilitacao",
  "Funcional",
];

type ProblemDetails = {
  detail?: string;
  errors?: Record<string, string[]>;
};

const fieldClassName =
  "min-h-11 w-full rounded-lg border border-border bg-surface px-3 py-2 text-base text-ink-primary placeholder:text-ink-tertiary transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger aria-invalid:focus-visible:outline-danger";
const labelClassName = "flex flex-col gap-1.5 text-sm font-semibold text-ink-primary";

export default function OnboardingPage() {
  const [form, setForm] = useState({
    cpf: "",
    cref: "",
    telefone: "",
    especialidade: "Hipertrofia",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/backend/v1/me/personal-profile", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify(form),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as ProblemDetails;
        const fieldErrors = Object.values(body.errors ?? {}).flat();
        setError(fieldErrors[0] ?? body.detail ?? "Não foi possível salvar o perfil.");
        return;
      }

      window.location.assign("/alunos");
    } catch {
      setError("Não foi possível salvar o perfil. Tente novamente.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-page px-4 py-10 text-ink-primary sm:px-6">
      <section
        className="w-full max-w-lg rounded-2xl border border-border bg-elevated p-5 shadow-card sm:p-8"
        aria-labelledby="onboarding-title"
      >
        <p className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-ink-brand">
          NODUS FIT
        </p>
        <h1
          className="mt-2 font-display text-3xl tracking-normal text-ink-primary"
          id="onboarding-title"
        >
          Complete seu perfil profissional
        </h1>
        <p className="mt-2 text-sm leading-6 text-ink-secondary">
          Esses dados liberam o cadastro de alunos e a operacao do personal.
        </p>

        <form className="mt-6 flex flex-col gap-4" onSubmit={submit}>
          <label className={labelClassName}>
            CPF
            <input
              className={fieldClassName}
              required
              value={form.cpf}
              onChange={(event) => setForm({ ...form, cpf: event.target.value })}
              placeholder="123.456.789-00"
            />
          </label>
          <label className={labelClassName}>
            CREF
            <input
              className={fieldClassName}
              required
              value={form.cref}
              onChange={(event) => setForm({ ...form, cref: event.target.value })}
              placeholder="123456-G/SP"
            />
          </label>
          <label className={labelClassName}>
            Telefone
            <input
              className={fieldClassName}
              required
              value={form.telefone}
              onChange={(event) => setForm({ ...form, telefone: event.target.value })}
              placeholder="+5511999999999"
            />
          </label>
          <label className={labelClassName}>
            Especialidade
            <select
              className={fieldClassName}
              value={form.especialidade}
              onChange={(event) =>
                setForm({ ...form, especialidade: event.target.value })
              }
            >
              {specialties.map((specialty) => (
                <option key={specialty}>{specialty}</option>
              ))}
            </select>
          </label>

          {error ? (
            <p
              className="rounded-lg border border-danger/30 bg-danger-bg px-3 py-2 text-sm font-semibold text-danger-text"
              role="alert"
            >
              {error}
            </p>
          ) : null}
          <button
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
