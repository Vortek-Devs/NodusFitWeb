"use client";

import { IconCopy } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createStudentInvite, inviteQueryKeys } from "@/features/students/students-api";
import type { CreatedInvite } from "@/lib/contracts/nodus-api";
import { cn } from "@/lib/utils";

const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

export function StudentInviteForm() {
  const queryClient = useQueryClient();
  const [inviteEmail, setInviteEmail] = useState("");
  const [invitePending, setInvitePending] = useState(false);
  const [inviteError, setInviteError] = useState("");
  const [inviteCopyError, setInviteCopyError] = useState("");
  const [inviteCopied, setInviteCopied] = useState(false);
  const [inviteResult, setInviteResult] = useState<{
    invite: CreatedInvite;
    email: string;
  } | null>(null);
  const inviteOperation = useRef<{ email: string; id: string } | null>(null);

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
        <div className="mt-4 border-t border-border pt-4">
          <p className="text-sm font-semibold text-ink-primary" role="status">
            Convite criado para {inviteResult.email}.
          </p>
          <p className="mt-1 text-sm text-ink-secondary">
            Expira em {new Date(inviteResult.invite.expiresAt).toLocaleString("pt-BR")}.
          </p>
          <label
            className="mb-1 mt-3 block text-sm font-semibold text-ink-primary"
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
              className="min-h-12 w-full rounded-[14px] text-[15px] font-extrabold sm:w-auto lg:min-h-11 lg:rounded-lg lg:text-sm lg:font-semibold"
              onClick={() => void copyInviteLink()}
              type="button"
              variant="outline"
            >
              <IconCopy aria-hidden="true" size={17} />
              {inviteCopied ? "Copiado" : "Copiar link"}
            </Button>
          </div>
          {inviteCopyError ? (
            <p className="mt-2 text-sm text-danger-text" role="alert">
              {inviteCopyError}
            </p>
          ) : null}
          <a
            className={cn(
              "mt-3 inline-flex min-h-11 items-center rounded-md px-3 text-sm font-semibold text-ink-brand underline underline-offset-4",
              focus,
            )}
            href={inviteResult.invite.link}
            rel="noopener noreferrer"
            target="_blank"
          >
            Abrir convite
          </a>
        </div>
      ) : null}
    </section>
  );
}
