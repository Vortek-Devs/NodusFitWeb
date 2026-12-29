import {
  blocksLabel,
  exercisesLabel,
  formatPrescription,
  weekdayName,
} from "@/features/student/student-home-presentation";
import type { AssignmentPlanWorkoutSnapshot } from "@/lib/contracts/training";
import { StudentStatusBadge } from "./student-ui";

/** Caixa "Hoje · <dia>" com o treino do dia (nome, contagem e etiqueta). */
export function StudentTodayWorkout({
  blockCount,
  exerciseCount,
  label,
  name,
  weekday,
}: {
  blockCount: number;
  exerciseCount: number;
  label: string | null;
  name: string;
  weekday: number;
}) {
  return (
    <div className="student-today-box">
      <p className="student-today-eyebrow">Hoje · {weekdayName(weekday)}</p>
      <h3 className="student-today-name">{name}</h3>
      <p className="student-today-meta">
        {exercisesLabel(exerciseCount)} · {blocksLabel(blockCount)}
        {label ? ` · ${label}` : ""}
      </p>
    </div>
  );
}

/** Card de um treino da "Semana do plano" com blocos, exercícios e prescrição. */
export function StudentWorkoutWeekCard({
  isToday,
  workout,
}: {
  isToday: boolean;
  workout: AssignmentPlanWorkoutSnapshot;
}) {
  const blocks = [...workout.workoutTemplateVersion.blocks].sort(
    (left, right) => left.position - right.position,
  );
  return (
    <article className="student-card student-workout-card">
      <div className="student-workout-head">
        <h3 className="student-workout-title">{workout.workoutTemplateVersion.name}</h3>
        <StudentStatusBadge
          label={isToday ? "Hoje" : weekdayName(workout.weekday)}
          tone={isToday ? "success" : "info"}
        />
      </div>
      {workout.label ? <p className="student-workout-label">{workout.label}</p> : null}
      {workout.workoutTemplateVersion.notes ? (
        <p className="student-workout-notes">{workout.workoutTemplateVersion.notes}</p>
      ) : null}
      {blocks.map((block) => {
        const exercises = [...block.exercises].sort(
          (left, right) => left.position - right.position,
        );
        return (
          <div className="student-block" key={block.id}>
            {block.label ? <p className="student-block-label">{block.label}</p> : null}
            {exercises.map((exercise) => (
              <div className="student-exercise" key={exercise.id}>
                <p className="student-exercise-name">{exercise.exerciseName}</p>
                {exercise.exerciseInstructions ? (
                  <p className="student-exercise-instructions">
                    {exercise.exerciseInstructions}
                  </p>
                ) : null}
                <p className="student-exercise-prescription">
                  {formatPrescription(exercise.prescription)}
                </p>
                {exercise.notes ? (
                  <p className="student-exercise-notes">{exercise.notes}</p>
                ) : null}
              </div>
            ))}
          </div>
        );
      })}
    </article>
  );
}
