import type { Metadata } from "next";
import { StudentShell } from "@/components/student/student-shell";
import { StudentUnavailablePanel } from "@/components/student/student-ui";
import { requireStudentAccess } from "@/lib/auth/student-access";

export const metadata: Metadata = {
  title: "Progresso | Área do aluno",
  robots: { index: false, follow: false },
};

export default async function StudentProgressPage() {
  const student = await requireStudentAccess();

  return (
    <StudentShell
      active="progresso"
      identity={{ name: student.name, email: student.email }}
      title="Progresso"
    >
      <StudentUnavailablePanel
        description="Esta função ainda não está disponível no aplicativo."
        title="Métricas de progresso ainda não disponíveis"
      />
    </StudentShell>
  );
}
