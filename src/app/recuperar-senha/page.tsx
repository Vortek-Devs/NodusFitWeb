import type { Metadata } from "next";
import { PasswordResetRequestClient } from "@/components/auth/password-reset-request-client";
import { normalizeRecoveryRole } from "@/lib/auth/password-recovery";

export const metadata: Metadata = {
  title: { absolute: "Recuperar senha | Sulco FitApp" },
  description: "Peça um link para criar uma nova senha do Sulco FitApp.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type PasswordResetRequestPageProps = {
  searchParams: Promise<{ perfil?: string | string[] }>;
};

export default async function PasswordResetRequestPage({
  searchParams,
}: PasswordResetRequestPageProps) {
  const { perfil } = await searchParams;

  return <PasswordResetRequestClient initialRole={normalizeRecoveryRole(perfil)} />;
}
