"use client";

import { IconAlertCircle } from "@tabler/icons-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useMountEffect } from "@/hooks/use-mount-effect";
import { NodusApiError } from "@/lib/api/nodus-api-client";

export function ExerciseLoading({ detail = false }: { detail?: boolean }) {
  return (
    <div
      role="status"
      aria-label={detail ? "Carregando exercício" : "Carregando exercícios"}
      className="f3b1-loading space-y-3"
    >
      <Skeleton className="h-20 w-full max-lg:h-[80px] max-lg:rounded-xl max-lg:border max-lg:border-border-muted max-lg:bg-surface" />
      <Skeleton className="h-20 w-full max-lg:h-[80px] max-lg:rounded-xl max-lg:border max-lg:border-border-muted max-lg:bg-surface" />
      <Skeleton className="h-20 w-full max-lg:h-[80px] max-lg:rounded-xl max-lg:border max-lg:border-border-muted max-lg:bg-surface" />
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

export function ExerciseQueryError({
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
  const forbidden = api?.status === 403;
  const remediation = api ? remediationFor(api.code) : null;
  const onboarding = api?.status === 409 && api.code === "ONBOARDING_REQUIRED";
  const showRetry = !notFound && !forbidden && !remediation;
  const primaryMessage = remediation
    ? remediation.detail
    : notFound
      ? "Verifique o endereço ou volte para o catálogo."
      : forbidden
        ? "Sua conta não tem permissão para consultar este catálogo."
        : (api?.message ?? "Tente novamente.");
  // Erros da API mantêm a mensagem recebida também no celular; a dica de conexão
  // fica só para falhas sem resposta (rede/TypeError).
  const mobileMessage =
    remediation || notFound || forbidden || api
      ? primaryMessage
      : "Verifique sua conexão e tente novamente.";

  return (
    <section
      role="alert"
      className="rounded-lg border border-border bg-surface p-5 max-lg:rounded-xl max-lg:px-4 max-lg:pb-2.5 max-lg:pt-5 max-lg:text-center"
    >
      <span
        aria-hidden="true"
        className="mx-auto hidden size-[70px] place-items-center rounded-full bg-hover text-ink-brand max-lg:grid"
      >
        <IconAlertCircle className="max-lg:size-7" size={24} stroke={1.8} />
      </span>
      <h2 className="text-lg font-bold text-ink-primary max-lg:mt-4 max-lg:font-display max-lg:text-[20px] max-lg:leading-[24px] max-lg:uppercase max-lg:tracking-normal">
        {remediation
          ? remediation.title
          : notFound
            ? "Exercício não encontrado"
            : forbidden
              ? "Catálogo indisponível para esta conta"
              : detail
                ? "Não foi possível carregar o exercício"
                : "Não foi possível carregar os exercícios"}
      </h2>
      <p className="mt-2 text-sm text-ink-secondary max-lg:mx-auto max-lg:mt-1.5 max-lg:max-w-[300px] max-lg:text-[13px] max-lg:leading-[17px]">
        <span className="max-lg:hidden">{primaryMessage}</span>
        <span className="hidden max-lg:inline">{mobileMessage}</span>
      </p>
      {api && (
        <p className="mt-2 break-all text-xs text-ink-secondary max-lg:mt-1.5 max-lg:leading-4">
          Código: {api.code}
          {api.traceId ? <span> · Correlação: {api.traceId}</span> : null}
        </p>
      )}
      {onboarding && (
        <Button
          variant="outline"
          className="mt-4 max-lg:mt-3.5 max-lg:-mb-5 max-lg:flex max-lg:mx-auto max-lg:min-h-11 max-lg:w-[310px] max-lg:max-w-full max-lg:rounded-[10px] max-lg:border-0 max-lg:bg-brand-400 max-lg:text-[15px] max-lg:font-extrabold max-lg:text-on-brand max-lg:hover:bg-brand-300"
          asChild
        >
          <Link href="/onboarding">Completar perfil</Link>
        </Button>
      )}
      {showRetry && (
        <Button
          variant="outline"
          className="mt-4 max-lg:mt-3.5 max-lg:-mb-5 max-lg:flex max-lg:mx-auto max-lg:min-h-11 max-lg:w-[310px] max-lg:max-w-full max-lg:rounded-[10px] max-lg:border-0 max-lg:bg-brand-400 max-lg:text-[15px] max-lg:font-extrabold max-lg:text-on-brand max-lg:hover:bg-brand-300"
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
        detail: "Finalize os dados obrigatórios antes de acessar o catálogo.",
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
        detail: "Esta conta não pode acessar o catálogo enquanto estiver bloqueada.",
      },
      PERSONAL_ROLE_REQUIRED: {
        title: "Área exclusiva do personal",
        detail: "Entre com uma conta de personal para acessar este conteúdo.",
      },
      EXERCISE_FORBIDDEN: {
        title: "Catálogo indisponível para esta conta",
        detail: "Sua conta não tem permissão para consultar este catálogo.",
      },
    } as const
  )[code];
}
