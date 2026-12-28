"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useMountEffect } from "@/hooks/use-mount-effect";
import { NodusApiError } from "@/lib/api/nodus-api-client";

export function StudentLoading({ detail = false }: { detail?: boolean }) {
  return (
    <div role="status" aria-label={detail ? "Carregando aluno" : "Carregando alunos"}>
      <div className="flex items-center justify-center gap-2 rounded-[20px] border border-border bg-surface p-4 py-5 text-sm text-ink-secondary lg:hidden">
        <span
          aria-hidden="true"
          className="size-5 shrink-0 animate-spin rounded-full border-2 border-brand-400 border-t-transparent"
        />
        <span>{detail ? "Carregando dados do aluno…" : "Carregando alunos…"}</span>
      </div>
      <div className="hidden space-y-3 lg:block">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    </div>
  );
}
function SessionExpired() {
  const router = useRouter();
  useMountEffect(() => {
    router.replace("/acesso?perfil=personal", { scroll: false });
  });
  return <p role="status">Sessão encerrada. Voltando ao acesso.</p>;
}
export function StudentQueryError({
  error,
  retry,
  detail = false,
}: {
  error: Error;
  retry: () => void;
  detail?: boolean;
}) {
  const api = error instanceof NodusApiError ? error : null;
  if (api?.status === 401) return <SessionExpired />;
  const notFound = detail && api?.status === 404;
  const denied = api?.status === 403;
  const remediation = api ? remediationFor(api.code) : null;
  const onboarding = api?.status === 409 && api.code === "ONBOARDING_REQUIRED";
  return (
    <section
      role="alert"
      className="rounded-[20px] border border-border bg-surface p-4 lg:rounded-lg lg:p-5"
    >
      <h2 className="font-display text-[21px] uppercase tracking-[0.3px] text-ink-primary lg:font-sans lg:text-lg lg:font-bold lg:normal-case lg:tracking-normal">
        {remediation
          ? remediation.title
          : notFound
            ? "Aluno não encontrado"
            : denied
              ? "Acesso indisponível"
              : detail
                ? "Não foi possível carregar o aluno"
                : "Não foi possível carregar os alunos"}
      </h2>
      <p className="mt-2 text-sm text-ink-secondary">
        {remediation
          ? remediation.detail
          : notFound
            ? "Verifique o endereço ou volte para a lista."
            : denied
              ? "Sua conta não tem acesso a este conteúdo. Verifique a confirmação do e-mail e a situação da conta."
              : (api?.message ?? "Tente novamente.")}
      </p>
      {api && (
        <p className="mt-2 break-all text-xs text-ink-tertiary">
          Código: {api.code}
          {api.traceId ? ` · Correlação: ${api.traceId}` : ""}
        </p>
      )}
      {onboarding && (
        <Button
          variant="outline"
          className="mt-4 min-h-[52px] w-full rounded-[14px] text-[15px] font-extrabold lg:min-h-11 lg:w-auto lg:rounded-lg lg:text-sm lg:font-semibold"
          asChild
        >
          <Link href="/onboarding">Completar perfil</Link>
        </Button>
      )}
      {!notFound && !denied && !remediation && (
        <Button
          variant="outline"
          className="mt-4 min-h-[52px] w-full rounded-[14px] text-[15px] font-extrabold lg:min-h-11 lg:w-auto lg:rounded-lg lg:text-sm lg:font-semibold"
          onClick={retry}
        >
          Tentar novamente
        </Button>
      )}
    </section>
  );
}

function remediationFor(code: string) {
  return (
    {
      ONBOARDING_REQUIRED: {
        title: "Complete seu perfil profissional",
        detail: "Finalize os dados obrigatórios antes de acessar seus alunos.",
      },
      EMAIL_NOT_VERIFIED: {
        title: "E-mail ainda não confirmado",
        detail: "Confirme seu e-mail para acessar esta área.",
      },
      ACCOUNT_INACTIVE: {
        title: "Conta inativa",
        detail: "O acesso volta a ficar disponível quando a conta for reativada.",
      },
      ACCOUNT_BANNED: {
        title: "Conta bloqueada",
        detail: "Esta conta não pode acessar o conteúdo enquanto estiver bloqueada.",
      },
      PERSONAL_ROLE_REQUIRED: {
        title: "Área exclusiva do personal",
        detail: "Entre com uma conta de personal para acessar este conteúdo.",
      },
    } as const
  )[code];
}
