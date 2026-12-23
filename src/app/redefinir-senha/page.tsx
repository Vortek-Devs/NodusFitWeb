import type { Metadata } from "next";
import { PasswordResetConfirmClient } from "@/components/auth/password-reset-confirm-client";
import { normalizeRecoveryRole } from "@/lib/auth/password-recovery";

export const metadata: Metadata = {
  title: { absolute: "Criar nova senha | Sulco FitApp" },
  description: "Crie uma nova senha para acessar o Sulco FitApp.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type PasswordResetConfirmPageProps = {
  searchParams: Promise<{ perfil?: string | string[] }>;
};

export default async function PasswordResetConfirmPage({
  searchParams,
}: PasswordResetConfirmPageProps) {
  const { perfil } = await searchParams;

  return <PasswordResetConfirmClient initialRole={normalizeRecoveryRole(perfil)} />;
}
