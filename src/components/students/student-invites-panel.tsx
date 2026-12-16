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
  REVOKED: "bg-page text-ink-tertiary",
};

export function InviteStatusBadge({ status }: { status: InviteStatus }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_CLASSES[status]}`}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}

export function StudentInvitesPanel() {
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
      aria-labelledby="student-invites-title"
      className="rounded-xl border border-border bg-surface p-4 sm:p-5"
    >
      <header>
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

      <div className="mt-4">
        {query.isPending ? (
          <p className="text-sm text-ink-secondary" role="status">
            Carregando convites…
          </p>
        ) : query.isError ? (
          <div className="rounded-lg border border-border-muted bg-page p-4" role="alert">
            <p className="font-semibold text-ink-primary">
              Não foi possível carregar os convites
            </p>
            <p className="mt-1 text-sm text-ink-secondary">
              {query.error instanceof NodusApiError
                ? query.error.message
                : "Tente novamente."}
            </p>
            <Button
              className="mt-3"
              onClick={() => void query.refetch()}
              type="button"
              variant="outline"
            >
              Tentar novamente
            </Button>
          </div>
        ) : data && data.items.length === 0 ? (
          <div className="rounded-lg border border-border-muted bg-page p-5 text-center">
            <IconMail
              aria-hidden="true"
              className="mx-auto text-ink-tertiary"
              size={24}
              stroke={1.8}
            />
            <p className="mt-2 font-semibold text-ink-primary">Nenhum convite enviado</p>
            <p className="mt-1 text-sm text-ink-secondary">
              Use “Convidar aluno” para gerar um link de cadastro.
            </p>
          </div>
        ) : data ? (
          <>
            {revokeError ? (
              <p
                className="mb-3 rounded-md border border-danger-bg bg-danger-bg/40 px-3 py-2 text-sm text-danger-text"
                role="alert"
              >
                {revokeError}
              </p>
            ) : null}
            <ul
              aria-label="Convites enviados"
              aria-busy={query.isFetching}
              className="divide-y divide-border-muted rounded-lg border border-border-muted bg-page"
            >
              {data.items.map((invite) => (
                <li
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                  key={invite.id}
                >
                  <div className="min-w-0">
                    <p className="break-all font-semibold text-ink-primary">
                      {invite.email}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <InviteStatusBadge status={invite.status} />
                      <span className="text-sm text-ink-secondary">
                        Expira em {formatNodusDate(invite.expiresAt)}
                      </span>
                    </div>
                  </div>
                  {invite.status === "PENDING" ? (
                    confirmingId === invite.id ? (
                      <div className="flex flex-col gap-2 sm:items-end">
                        <p className="text-sm text-ink-secondary">
                          Revogar este convite? O link deixa de funcionar.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            aria-label={`Confirmar revogação do convite de ${invite.email}`}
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
                        className="shrink-0 self-start sm:self-auto"
                        disabled={revokingId === invite.id}
                        onClick={() => {
                          setConfirmingId(invite.id);
                          setRevokeError("");
                        }}
                        type="button"
                        variant="outline"
                      >
                        Revogar convite
                      </Button>
                    )
                  ) : null}
                </li>
              ))}
            </ul>
            {pageCount > 1 ? (
              <nav
                aria-label="Paginação dos convites"
                className="mt-3 flex items-center justify-between gap-2"
              >
                <Button
                  aria-label="Página anterior de convites"
                  disabled={page <= 1 || query.isFetching}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  type="button"
                  variant="outline"
                >
                  <IconChevronLeft aria-hidden="true" size={18} />
                  Anterior
                </Button>
                <span className="text-sm text-ink-secondary">
                  Página {page} de {pageCount}
                </span>
                <Button
                  aria-label="Próxima página de convites"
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
