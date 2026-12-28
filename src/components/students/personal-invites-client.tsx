"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { StudentInviteForm } from "./student-invite-form";
import { StudentInvitesPanel } from "./student-invites-panel";

export function PersonalInvitesClient() {
  const [inviteFormOpen, setInviteFormOpen] = useState(false);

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
          onClick={() => setInviteFormOpen((open) => !open)}
          type="button"
          variant={inviteFormOpen ? "outline" : "default"}
        >
          {inviteFormOpen ? "Fechar convite" : "Convidar aluno"}
        </Button>
      </header>
      {inviteFormOpen ? <StudentInviteForm /> : null}
      <StudentInvitesPanel showHeader={false} />
    </div>
  );
}
