"use client";

import { IconCopy, IconShare3 } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatNodusDate } from "@/features/students/format-student-date";
import { createStudentInvite, inviteQueryKeys } from "@/features/students/students-api";
import { useModalSheet } from "@/hooks/use-modal-sheet";
import type { CreatedInvite } from "@/lib/contracts/nodus-api";
import { cn } from "@/lib/utils";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

export function StudentInviteForm({ initialEmail = "" }: { initialEmail?: string }) {
  const queryClient = useQueryClient();
  const [inviteEmail, setInviteEmail] = useState(initialEmail);
  const [invitePending, setInvitePending] = useState(false);
  const [inviteError, setInviteError] = useState("");
  const [inviteCopyError, setInviteCopyError] = useState("");
  const [inviteCopied, setInviteCopied] = useState(false);
  const [inviteResult, setInviteResult] = useState<{
    invite: CreatedInvite;
    email: string;
  } | null>(null);
  const inviteOperation = useRef<{ email: string; id: string } | null>(null);
  const readySheetRef = useRef<HTMLElement | null>(null);

  const closeReadySheet = useCallback(() => {
    setInviteResult(null);
    setInviteCopied(false);
    setInviteCopyError("");
  }, []);

  const { modalActive } = useModalSheet({
    open: Boolean(inviteResult),
    onClose: closeReadySheet,
    panelRef: readySheetRef,
  });

  async function submitInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = inviteEmail.trim().toLowerCase();
    if (!email) return;

    if (!inviteOperation.current || inviteOperation.current.email !== email) {
      inviteOperation.current = { email, id: crypto.randomUUID() };
    }
    setInvitePending(true);
    setInviteError("");
    setInviteCopyError("");
    setInviteCopied(false);
    try {
      const result = await createStudentInvite({
        email,
        operationId: inviteOperation.current.id,
      });
      setInviteResult({ invite: result, email });
      inviteOperation.current = null;
      void queryClient.invalidateQueries({ queryKey: inviteQueryKeys.all });
    } catch {
      setInviteError(
        "Não foi possível gerar o convite. Confira o e-mail e tente novamente.",
      );
    } finally {
      setInvitePending(false);
    }
  }

  async function copyInviteLink() {
    if (!inviteResult) return;
    try {
      await navigator.clipboard.writeText(inviteResult.invite.link);
      setInviteCopied(true);
      setInviteCopyError("");
    } catch {
      setInviteCopied(false);
      setInviteCopyError("Não foi possível copiar. Selecione o link para copiá-lo.");
    }
  }

  async function shareInviteLink() {
    if (!inviteResult) return;
    const link = inviteResult.invite.link;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "Convite Sulco FitApp",
          text: `Convite para ${inviteResult.email}`,
          url: link,
        });
      } catch {
        // Compartilhamento cancelado ou indisponível: o link continua visível.
      }
      return;
    }
    await copyInviteLink();
  }

  return (
    <section
      aria-labelledby="student-invite-title"
      className="rounded-[20px] border border-border bg-surface p-4 lg:rounded-xl lg:p-5"
    >
      <h2 className="font-bold text-ink-primary" id="student-invite-title">
        Convite para aluno
      </h2>
      <p className="mt-1 text-sm text-ink-secondary">
        Gere um link individual para o aluno criar a conta e se vincular ao seu espaço.
      </p>
      <form
        className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
        onSubmit={(event) => void submitInvite(event)}
      >
        <div>
          <label
            className="mb-1 block text-sm font-semibold text-ink-primary"
            htmlFor="student-invite-email"
          >
            E-mail do aluno
          </label>
          <Input
            autoComplete="off"
            className="min-h-12 rounded-xl text-[16px] lg:min-h-11 lg:rounded-lg lg:text-base"
            disabled={invitePending}
            id="student-invite-email"
            maxLength={254}
            onChange={(event) => {
              const value = event.target.value;
              if (inviteOperation.current?.email !== value.trim().toLowerCase())
                inviteOperation.current = null;
              setInviteEmail(value);
              setInviteResult(null);
              setInviteError("");
              setInviteCopyError("");
              setInviteCopied(false);
            }}
            required
            type="email"
            value={inviteEmail}
          />
        </div>
        <Button
          className="min-h-[52px] w-full rounded-[14px] text-[15px] font-extrabold lg:min-h-11 lg:w-auto lg:rounded-lg lg:text-sm lg:font-semibold"
          disabled={invitePending}
          type="submit"
        >
          {invitePending ? "Gerando convite…" : "Gerar convite"}
        </Button>
      </form>
      {inviteError ? (
        <p className="mt-3 text-sm text-danger-text" role="alert">
          {inviteError}
        </p>
      ) : null}
      {inviteResult ? (
        <>
          <div
            aria-hidden="true"
            className="fixed inset-0 z-40 bg-black/60 lg:hidden"
            data-testid="invite-ready-overlay"
          />
          <section
            aria-labelledby="student-invite-ready-title"
            aria-modal={modalActive ? "true" : undefined}
            className="fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-2xl border-t border-border bg-surface p-4 pb-[calc(16px+env(safe-area-inset-bottom,0px))] shadow-modal lg:static lg:z-auto lg:mt-4 lg:max-h-none lg:overflow-visible lg:rounded-none lg:border-0 lg:border-t lg:border-border lg:bg-transparent lg:p-0 lg:pb-0 lg:pt-4 lg:shadow-none"
            data-testid="invite-ready-sheet"
            ref={readySheetRef}
            role="dialog"
            tabIndex={modalActive ? -1 : undefined}
          >
            <h3
              className="font-display text-[24px] uppercase leading-7 tracking-normal text-ink-primary lg:hidden"
              id="student-invite-ready-title"
            >
              Convite pronto.
            </h3>
            <p className="mt-1 text-sm leading-5 text-ink-secondary lg:hidden">
              Para {inviteResult.email}. Vale até{" "}
              {formatNodusDate(inviteResult.invite.expiresAt)}.
            </p>
            <p
              className="hidden text-sm font-semibold text-ink-primary lg:block"
              role="status"
            >
              Convite criado para {inviteResult.email}.
            </p>
            <p className="mt-1 hidden text-sm text-ink-secondary lg:block">
              Expira em {new Date(inviteResult.invite.expiresAt).toLocaleString("pt-BR")}.
            </p>
            <label
              className="mb-1 mt-3 block text-[11px] font-bold uppercase tracking-[0.12em] text-ink-tertiary lg:text-sm lg:font-semibold lg:normal-case lg:tracking-normal lg:text-ink-primary"
              htmlFor="student-invite-link"
            >
              Link do convite
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                className="min-h-12 min-w-0 rounded-xl text-[16px] lg:min-h-11 lg:rounded-lg lg:text-base"
                id="student-invite-link"
                readOnly
                value={inviteResult.invite.link}
              />
              <Button
                className="min-h-[52px] w-full rounded-[14px] border-transparent bg-brand-400 text-[15px] font-extrabold text-on-brand hover:bg-brand-300 sm:w-auto lg:min-h-11 lg:rounded-lg lg:border-border lg:bg-surface lg:text-sm lg:font-semibold lg:text-ink-primary lg:hover:bg-hover"
                onClick={() => void copyInviteLink()}
                type="button"
                variant="outline"
              >
                <IconCopy aria-hidden="true" size={17} />
                {inviteCopied ? "Copiado" : "Copiar link"}
              </Button>
            </div>
            <p className="mt-2 text-[13px] leading-5 text-ink-secondary lg:hidden">
              O link só aparece agora. Se sair desta tela, gere outro.
            </p>
            <div className="mt-3 flex flex-col gap-2 lg:hidden">
              <Button
                className="min-h-[52px] w-full rounded-[14px] text-[15px] font-extrabold"
                onClick={() => void shareInviteLink()}
                type="button"
                variant="outline"
              >
                <IconShare3 aria-hidden="true" size={18} />
                Compartilhar
              </Button>
            </div>
            {inviteCopyError ? (
              <p className="mt-2 text-sm text-danger-text" role="alert">
                {inviteCopyError}
              </p>
            ) : null}
            <a
              className={cn(
                "mt-3 inline-flex min-h-11 items-center rounded-md px-1 text-sm font-semibold text-ink-brand underline underline-offset-4 lg:px-3",
                focus,
              )}
              href={inviteResult.invite.link}
              rel="noopener noreferrer"
              target="_blank"
            >
              Abrir convite
            </a>
            <button
              className={cn(
                "mt-2 block min-h-11 w-full rounded-lg px-2 text-left text-sm font-semibold text-ink-primary hover:bg-hover lg:hidden",
                focus,
              )}
              onClick={closeReadySheet}
              type="button"
            >
              Voltar
            </button>
          </section>
        </>
      ) : null}
    </section>
  );
}
