import type { Metadata } from "next";
import { PersonalInvitesClient } from "@/components/students/personal-invites-client";

export const metadata: Metadata = {
  title: "Convites | Nodus Fit",
  robots: { index: false, follow: false },
};

export default function PersonalInvitesPage() {
  return <PersonalInvitesClient />;
}
