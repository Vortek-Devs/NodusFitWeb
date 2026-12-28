"use client";

import { IconChevronLeft, IconChevronRight, IconMail } from "@tabler/icons-react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatNodusDate } from "@/features/students/format-student-date";
import {
  DEFAULT_INVITE_FILTER,
  inviteQueryKeys,
  listInvites,
  revokeInvite,
} from "@/features/students/students-api";
import { NodusApiError } from "@/lib/api/nodus-api-client";
import type { InviteStatus } from "@/lib/contracts/nodus-api";

const STATUS_LABELS: Record<InviteStatus, string> = {
  PENDING: "Pendente",
  EXPIRED: "Expirado",
  USED: "Utilizado",
  REVOKED: "Revogado",
};

const STATUS_CLASSES: Record<InviteStatus, string> = {
  PENDING: "border border-brand-400/30 bg-brand-400/10 text-ink-brand",
  EXPIRED: "bg-danger-bg text-danger-text",
  USED: "bg-success-bg text-success-text",
  REVOKED: "bg-hover text-ink-tertiary lg:bg-page",
};

export function InviteStatusBadge({ status }: { status: InviteStatus }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-[0.3px] lg:text-xs lg:font-semibold lg:normal-case lg:tracking-normal ${STATUS_CLASSES[status]}`}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}

export function StudentInvitesPanel({
  showHeader = true,
}: {
  showHeader?: boolean;
} = {}) {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokeError, setRevokeError] = useState("");

  const filter = { ...DEFAULT_INVITE_FILTER, page };
  const query = useQuery({
    queryKey: inviteQueryKeys.list(filter),
    queryFn: ({ signal }) => listInvites(filter, signal),
    placeholderData: keepPreviousData,
  });

  async function confirmRevoke(inviteId: string) {
    setRevokingId(inviteId);
    setRevokeError("");
    try {
      await revokeInvite(inviteId);
      await queryClient.invalidateQueries({ queryKey: inviteQueryKeys.all });
      setConfirmingId(null);
    } catch (error) {
      setRevokeError(
        error instanceof NodusApiError && error.status === 409
          ? "Este convite não pode mais ser revogado porque já foi utilizado ou expirou."
          : error instanceof NodusApiError && error.status === 404
            ? "Convite não encontrado. Atualize a lista e tente novamente."
            : "Não foi possível revogar o convite. Tente novamente.",
      );
    } finally {
      setRevokingId(null);
    }
  }

  const data = query.data;
  const pageCount = data ? Math.max(1, Math.ceil(data.totalCount / filter.pageSize)) : 1;

  return (
    <section
      aria-labelledby={showHeader ? "student-invites-title" : undefined}
      className="rounded-none border-0 bg-transparent p-0 lg:rounded-xl lg:border lg:border-border lg:bg-surface lg:p-5"
    >
      {showHeader ? (
        <header className="hidden lg:block">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-tertiary">
            Acompanhamento
          </p>
          <h2
            className="mt-1 font-display text-xl tracking-normal text-ink-primary"
            id="student-invites-title"
          >
            Convites
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            Convites enviados pelo seu espaço e seu status atual.
          </p>
        </header>
      ) : null}

      <div className="lg:mt-4">
        {query.isPending ? (
          <p
            className="rounded-[20px] border border-border bg-surface p-4 text-center text-sm text-ink-secondary lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:text-left"
            role="status"
          >
            Carregando convites…
          </p>
        ) : query.isError ? (
          <div
            className="rounded-[20px] border border-border bg-surface p-4 lg:rounded-lg lg:border-border-muted lg:bg-page"
            role="alert"
          >
            <p className="font-semibold text-ink-primary">
              Não foi possível carregar os convites
            </p>
            <p className="mt-1 text-sm text-ink-secondary">
              {query.error instanceof NodusApiError
                ? query.error.message
                : "Tente novamente."}
            </p>
            <Button
              className="mt-3 w-full rounded-[14px] lg:w-auto lg:rounded-lg"
              onClick={() => void query.refetch()}
              type="button"
              variant="outline"
            >
              Tentar novamente
            </Button>
          </div>
        ) : data && data.items.length === 0 ? (
          <div className="rounded-[20px] border border-border bg-surface p-5 text-center lg:rounded-lg lg:border-border-muted lg:bg-page">
            <IconMail
              aria-hidden="true"
              className="mx-auto text-ink-brand lg:text-ink-tertiary"
              size={24}
              stroke={1.8}
            />
            <p className="mt-2 font-display text-[22px] uppercase tracking-[0.3px] text-ink-primary lg:mt-2 lg:font-sans lg:text-base lg:font-semibold lg:normal-case lg:tracking-normal">
              Nenhum convite enviado
            </p>
            <p className="mt-1 text-sm text-ink-secondary">
              Use “Convidar aluno” para gerar um link de cadastro.
            </p>
          </div>
        ) : data ? (
          <>
            {revokeError ? (
              <p
                className="mb-3 rounded-xl border border-danger-bg bg-danger-bg/40 px-3 py-2 text-sm text-danger-text lg:rounded-md"
                role="alert"
              >
                {revokeError}
              </p>
            ) : null}
            <ul
              aria-label="Convites enviados"
              aria-busy={query.isFetching}
              className="divide-y divide-border-muted overflow-hidden rounded-[20px] border border-border bg-surface lg:rounded-lg lg:border-border-muted lg:bg-page"
            >
              {data.items.map((invite) => {
                const confirming = confirmingId === invite.id;
                return (
                  <li
                    className={
                      confirming
                        ? "flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between"
                        : "flex flex-row items-center justify-between gap-3 p-4 lg:flex-row"
                    }
                    key={invite.id}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="break-all text-[16px] font-extrabold text-ink-primary lg:font-semibold">
                        {invite.email}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2 lg:mt-1">
                        <InviteStatusBadge status={invite.status} />
                        <span className="text-[13px] text-ink-secondary lg:text-sm">
                          <span className="lg:hidden">
                            {mobileInviteDateLabel(invite)}
                          </span>
                          <span className="hidden lg:inline">
                            Expira em {formatNodusDate(invite.expiresAt)}
                          </span>
                        </span>
                      </div>
                    </div>
                    {invite.status === "PENDING" ? (
                      confirming ? (
                        <div className="flex w-full flex-col gap-2 lg:w-auto lg:items-end">
                          <p className="text-sm text-ink-secondary">
                            Revogar este convite? O link deixa de funcionar.
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              aria-label={`Confirmar revogação do convite de ${invite.email}`}
                              className="min-h-11 rounded-[12px] lg:rounded-lg"
                              disabled={revokingId === invite.id}
                              onClick={() => void confirmRevoke(invite.id)}
                              type="button"
                              variant="destructive"
                            >
                              {revokingId === invite.id
                                ? "Revogando…"
                                : "Confirmar revogação"}
                            </Button>
                            <Button
                              className="min-h-11 rounded-[12px] lg:rounded-lg"
                              disabled={revokingId === invite.id}
                              onClick={() => {
                                setConfirmingId(null);
                                setRevokeError("");
                              }}
                              type="button"
                              variant="ghost"
                            >
                              Cancelar
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <Button
                          aria-label={`Revogar convite de ${invite.email}`}
                          className="shrink-0 self-start rounded-md border-transparent bg-transparent px-2 text-[13px] font-extrabold text-ink-brand hover:bg-hover lg:self-auto lg:rounded-lg lg:border lg:border-border lg:bg-surface lg:px-4 lg:text-sm lg:font-semibold lg:text-ink-primary"
                          disabled={revokingId === invite.id}
                          onClick={() => {
                            setConfirmingId(invite.id);
                            setRevokeError("");
                          }}
                          type="button"
                          variant="outline"
                        >
                          <span className="lg:hidden">Revogar</span>
                          <span className="hidden lg:inline">Revogar convite</span>
                        </Button>
                      )
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {pageCount > 1 ? (
              <nav
                aria-label="Paginação dos convites"
                className="mt-3 flex items-center justify-between gap-2"
              >
                <Button
                  aria-label="Página anterior de convites"
                  className="min-h-11 rounded-[12px] lg:rounded-lg"
                  disabled={page <= 1 || query.isFetching}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  type="button"
                  variant="outline"
                >
                  <IconChevronLeft aria-hidden="true" size={18} />
                  Anterior
                </Button>
                <span className="text-center text-[13px] text-ink-secondary lg:text-sm">
                  Página {page} de {pageCount}
                </span>
                <Button
                  aria-label="Próxima página de convites"
                  className="min-h-11 rounded-[12px] lg:rounded-lg"
                  disabled={page >= pageCount || query.isFetching}
                  onClick={() => setPage((current) => current + 1)}
                  type="button"
                  variant="outline"
                >
                  Próxima
                  <IconChevronRight aria-hidden="true" size={18} />
                </Button>
              </nav>
            ) : null}
          </>
        ) : null}
      </div>
    </section>
  );
}

function mobileInviteDateLabel(invite: {
  status: InviteStatus;
  expiresAt: string;
  usedAt: string | null;
}) {
  if (invite.status === "EXPIRED") {
    return `Venceu em ${formatNodusDate(invite.expiresAt)}`;
  }
  if (invite.status === "USED") {
    return `Usado em ${formatNodusDate(invite.usedAt ?? invite.expiresAt)}`;
  }
  if (invite.status === "REVOKED") {
    return "Convite revogado";
  }
  return `Vence em ${formatNodusDate(invite.expiresAt)}`;
}
