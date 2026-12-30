import type { Metadata } from "next";
import { WorkoutScreenPreview } from "./workout-screen-preview";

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

export default function StudentWorkoutPage() {
  return <WorkoutScreenPreview />;
}
