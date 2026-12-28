import type { Metadata } from "next";
import { StudentShell } from "@/components/student/student-shell";
import { StudentUnavailablePanel } from "@/components/student/student-ui";
import { requireStudentAccess } from "@/lib/auth/student-access";

export const metadata: Metadata = {
  title: "Histórico | Área do aluno",
  robots: { index: false, follow: false },
};

export default async function StudentHistoryPage() {
  const student = await requireStudentAccess();

  return (
    <StudentShell
      active="historico"
      identity={{ name: student.name, email: student.email }}
      title="Histórico"
    >
      <StudentUnavailablePanel
        description="Esta função ainda não está disponível no aplicativo."
        title="Histórico de treinos ainda não disponível"
      />
    </StudentShell>
  );
}
