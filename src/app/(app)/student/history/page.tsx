import type { Metadata } from "next";
import { StudentDesktopUnavailable } from "@/components/student/student-desktop";
import { StudentShell } from "@/components/student/student-shell";
import { StudentUnavailablePanel } from "@/components/student/student-ui";
import { requireStudentAccess } from "@/lib/auth/student-access";

const DESCRIPTION = "Esta função ainda não está disponível no aplicativo.";
const TITLE = "Histórico de treinos ainda não disponível";

export const metadata: Metadata = {
  title: "Histórico | Área do aluno",
  robots: { index: false, follow: false },
};

export default async function StudentHistoryPage() {
  const student = await requireStudentAccess();

  return (
    <>
      <StudentShell
        active="historico"
        identity={{ name: student.name, email: student.email }}
        title="Histórico"
      >
        <StudentUnavailablePanel description={DESCRIPTION} title={TITLE} />
      </StudentShell>
      <StudentDesktopUnavailable description={DESCRIPTION} title={TITLE} />
    </>
  );
}
