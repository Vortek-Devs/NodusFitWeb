"use client";

import { IconPlus } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { StudentInviteForm } from "./student-invite-form";
import { StudentInvitesPanel } from "./student-invites-panel";

export function PersonalInvitesClient() {
  const [inviteFormOpen, setInviteFormOpen] = useState(false);
  const [inviteSeedEmail, setInviteSeedEmail] = useState("");
  const [inviteFormKey, setInviteFormKey] = useState(0);
  const formContainerRef = useRef<HTMLDivElement | null>(null);
  const focusFormRef = useRef(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run scroll/focus when a renewed invite remounts the form with a new key
  useEffect(() => {
    if (!inviteFormOpen || !focusFormRef.current) return;
    focusFormRef.current = false;
    const container = formContainerRef.current;
    if (!container) return;
    if (typeof container.scrollIntoView === "function") {
      container.scrollIntoView({ block: "start" });
    }
    container.querySelector<HTMLInputElement>("#student-invite-email")?.focus();
  }, [inviteFormKey, inviteFormOpen]);

  function openBlankInviteForm() {
    setInviteSeedEmail("");
    setInviteFormKey((key) => key + 1);
    setInviteFormOpen(true);
  }

  function toggleInviteForm() {
    if (inviteFormOpen) {
      setInviteFormOpen(false);
      return;
    }
    openBlankInviteForm();
  }

  function renewInvite(email: string) {
    focusFormRef.current = true;
    setInviteSeedEmail(email);
    setInviteFormKey((key) => key + 1);
    setInviteFormOpen(true);
  }

  return (
    <div className="space-y-4 lg:space-y-5">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:border-b lg:border-border lg:pb-5">
        <div className="hidden lg:block">
          <p className="text-sm font-semibold text-ink-brand">Acompanhamento</p>
          <h1 className="mt-1 font-display text-3xl tracking-normal text-ink-primary">
            Convites
          </h1>
          <p className="mt-2 max-w-xl text-sm text-ink-secondary">
            Crie convites individuais para alunos e acompanhe o status de cada link.
          </p>
        </div>
        <Button
          className="min-h-[52px] w-full rounded-[14px] text-[15px] font-extrabold lg:min-h-11 lg:w-auto lg:rounded-lg lg:text-sm lg:font-semibold"
          onClick={toggleInviteForm}
          type="button"
          variant={inviteFormOpen ? "outline" : "default"}
        >
          {!inviteFormOpen ? <IconPlus aria-hidden="true" size={18} /> : null}
          {inviteFormOpen ? "Fechar convite" : "Convidar aluno"}
        </Button>
      </header>
      {inviteFormOpen ? (
        <div ref={formContainerRef}>
          <StudentInviteForm initialEmail={inviteSeedEmail} key={inviteFormKey} />
        </div>
      ) : null}
      <StudentInvitesPanel onRenewInvite={renewInvite} showHeader={false} />
    </div>
  );
}
