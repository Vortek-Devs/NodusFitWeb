import type { Metadata } from "next";
import { AccessAuthClient } from "@/components/auth/access-auth-client";
import { type AccessSearchParams, parseAccessParams } from "@/lib/auth/access-params";
import { validateInviteToken } from "@/lib/auth/invite-validation";
import { createPublicPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPublicPageMetadata({
  title: "Acesso | Sulco FitApp",
  description:
    "Entre ou crie sua conta no Sulco FitApp como personal trainer ou aluno convidado.",
  path: "/acesso",
});

type AccessPageProps = {
  searchParams: Promise<AccessSearchParams>;
};

export default async function AccessPage({ searchParams }: AccessPageProps) {
  const params = parseAccessParams(await searchParams);
  const invite = await validateInviteToken(params.token);

  return (
    <AccessAuthClient
      initialRole={params.initialRole}
      invite={invite}
      token={params.token}
      emailVerifiedCallback={params.emailVerifiedCallback}
      verificationPending={params.verificationPending}
      accountError={params.accountError}
      oauthError={params.oauthError}
      oauthFlow={params.oauthFlow}
    />
  );
}
