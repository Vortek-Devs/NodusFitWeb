import type { Metadata } from "next";
import { AccessPwaClient } from "@/components/auth/access-pwa-client";
import { PwaOpening } from "@/components/pwa/opening/pwa-opening";
import { type AccessSearchParams, parseAccessParams } from "@/lib/auth/access-params";
import { validateInviteToken } from "@/lib/auth/invite-validation";

export const metadata: Metadata = {
  title: { absolute: "Acesso | Sulco FitApp" },
  description:
    "Entre ou crie sua conta no Sulco FitApp como personal trainer ou aluno convidado.",
  // Tela do PWA instalado; pode ser aberta no navegador, mas não deve ser indexada.
  robots: { index: false, follow: false },
};

type AccessPwaPageProps = {
  searchParams: Promise<AccessSearchParams>;
};

export default async function AccessPwaPage({ searchParams }: AccessPwaPageProps) {
  const params = parseAccessParams(await searchParams);
  const invite = await validateInviteToken(params.token);

  return (
    <>
      {/* Só toca no PWA instalado em /acesso-pwa; no navegador comum é uma camada oculta. */}
      <PwaOpening />
      <AccessPwaClient
        initialRole={params.initialRole}
        invite={invite}
        token={params.token}
        emailVerifiedCallback={params.emailVerifiedCallback}
        verificationPending={params.verificationPending}
        accountError={params.accountError}
        oauthError={params.oauthError}
        oauthFlow={params.oauthFlow}
      />
    </>
  );
}
