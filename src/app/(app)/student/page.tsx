import type { Metadata } from "next";
import { StudentDesktopHome } from "@/components/student/student-desktop";
import { StudentShell } from "@/components/student/student-shell";
import { StudentTodayClient } from "@/components/student/student-today-client";
import { requireStudentAccess } from "@/lib/auth/student-access";

export const metadata: Metadata = {
  title: "Área do aluno | Nodus Fit",
  robots: { index: false, follow: false },
};

export default async function StudentHomePage() {
  const student = await requireStudentAccess();
  const identity = { name: student.name, email: student.email };

  return (
    <>
      {/* <lg: experiência Hoje do PWA/mobile (tema claro + abas). */}
      <StudentShell active="hoje" identity={identity}>
        <StudentTodayClient identity={identity} studentId={student.userId} />
      </StudentShell>
      {/* ≥lg: preserva a tela desktop anterior à F4b (cartão central, tema escuro global). */}
      <StudentDesktopHome name={student.name} />
    </>
  );
}
