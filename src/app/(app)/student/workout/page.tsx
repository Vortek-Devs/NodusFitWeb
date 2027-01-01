import type { Metadata } from "next";
import { requireStudentAccess } from "@/lib/auth/student-access";
import { WorkoutSessionClient } from "./workout-session-client";

export const metadata: Metadata = {
  title: {
    absolute: "Treino em andamento | Nodus Fit",
  },
  description:
    "Registre as séries do treino do dia, descanse e continue mesmo sem internet.",
  alternates: {
    canonical: "/student/workout",
  },
  robots: {
    index: false,
    follow: false,
  },
};

export default async function StudentWorkoutPage() {
  const student = await requireStudentAccess();
  return <WorkoutSessionClient studentEmail={student.email} studentId={student.userId} />;
}
