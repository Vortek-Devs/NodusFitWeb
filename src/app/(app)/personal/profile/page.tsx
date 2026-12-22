import Link from "next/link";
import { PersonalProfileEditClient } from "@/components/profile/personal-profile-edit-client";
import { Button } from "@/components/ui/button";
import { requirePersonalAccess } from "@/lib/auth/personal-access";

export default async function ProfilePage() {
  const identity = await requirePersonalAccess();
  const initials = identity.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toLocaleUpperCase("pt-BR");

  return (
    <div className="space-y-5">
      <header className="border-b border-border pb-5">
        <p className="text-sm font-semibold text-ink-brand">Conta</p>
        <h1 className="mt-1 font-display text-3xl tracking-normal text-ink-primary">
          Meu perfil
        </h1>
        <p className="mt-2 text-sm text-ink-secondary">
          Dados da conta usada para acessar o Nodus Fit.
        </p>
      </header>
      <section
        aria-labelledby="profile-card-title"
        className="max-w-2xl rounded-xl border border-border bg-surface p-5 sm:p-6"
      >
        <div className="flex min-w-0 items-center gap-4">
          <span
            aria-hidden="true"
            className="grid size-14 shrink-0 place-items-center rounded-full bg-brand-400 text-lg font-bold text-on-brand"
          >
            {initials || "NF"}
          </span>
          <div className="min-w-0">
            <h2
              className="truncate text-xl font-bold text-ink-primary"
              id="profile-card-title"
              title={identity.name}
            >
              {identity.name}
            </h2>
            <p className="mt-1 break-all text-sm text-ink-secondary">{identity.email}</p>
          </div>
        </div>
        <dl className="mt-6 grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-ink-secondary">Tipo de conta</dt>
            <dd className="mt-1 font-semibold text-ink-primary">Personal</dd>
          </div>
          <div>
            <dt className="text-sm text-ink-secondary">Acesso</dt>
            <dd className="mt-1 font-semibold text-ink-primary">Ativo</dd>
          </div>
        </dl>
      </section>
      <section
        aria-labelledby="profile-edit-title"
        className="max-w-2xl rounded-xl border border-border bg-surface p-5 sm:p-6"
      >
        <h2
          className="font-display text-2xl tracking-normal text-ink-primary"
          id="profile-edit-title"
        >
          Dados profissionais
        </h2>
        <p className="mt-1 text-sm leading-6 text-ink-secondary">
          CPF, CREF, telefone e especialidade usados no seu perfil de personal.
        </p>
        <div className="mt-5">
          <PersonalProfileEditClient
            expectedProfileId={identity.personalProfileId}
            expectedUserId={identity.userId}
          />
        </div>
      </section>
      <Button asChild variant="outline">
        <Link href="/personal">Voltar para o início</Link>
      </Button>
    </div>
  );
}
