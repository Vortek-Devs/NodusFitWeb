import type { MeResponse } from "@/lib/contracts/nodus-api";
import type {
  StudentAssignmentSummary,
  StudentHomeResponse,
  StudentHomeState,
  StudentWeekScheduleItem,
} from "@/lib/contracts/student-home";
import type {
  AssignmentBlockSnapshot,
  AssignmentExerciseSnapshot,
  AssignmentPlanWorkoutSnapshot,
  AssignmentPrescriptionSnapshot,
  MyWorkoutAssignment,
  MyWorkoutAssignmentsResponse,
} from "@/lib/contracts/training";

export const STUDENT_IDENTITY = {
  userId: "0b0f0e0d-0c0b-4a0b-8a0b-0a0b0c0d0e0f",
  name: "Ana Costa",
  email: "ana@example.test",
  studentProfileId: "1a1b1c1d-1e1f-4a1b-8a1b-1a1b1c1d1e1f",
} as const;

export const ASSIGNMENT_ID = "11111111-1111-4111-8111-111111111111";
export const PLAN_VERSION_ID = "22222222-2222-4222-8222-222222222222";
export const TUESDAY_WORKOUT_ID = "33333333-3333-4333-8333-333333333331";
export const FRIDAY_WORKOUT_ID = "33333333-3333-4333-8333-333333333332";
export const TUESDAY_TEMPLATE_VERSION_ID = "44444444-4444-4444-8444-444444444441";
export const FRIDAY_TEMPLATE_VERSION_ID = "44444444-4444-4444-8444-444444444442";
export const TUESDAY_BLOCK_ID = "55555555-5555-4555-8555-555555555551";
export const FRIDAY_BLOCK_ID = "55555555-5555-4555-8555-555555555552";
export const TUESDAY_EXERCISE_ID = "66666666-6666-4666-8666-666666666661";
export const FRIDAY_EXERCISE_ID = "66666666-6666-4666-8666-666666666662";
export const TUESDAY_SOURCE_EXERCISE_ID = "77777777-7777-4777-8777-777777777771";
export const FRIDAY_SOURCE_EXERCISE_ID = "77777777-7777-4777-8777-777777777772";

export function uuidFor(n: number): string {
  const suffix = String(n).padStart(12, "0");
  return `90000000-0000-4000-8000-${suffix}`;
}

export function makePrescription(
  overrides: Partial<AssignmentPrescriptionSnapshot> = {},
): AssignmentPrescriptionSnapshot {
  return {
    id: "88888888-8888-4888-8888-888888888881",
    measurementKind: "REPS_LOAD",
    sets: 4,
    repsMin: 10,
    repsMax: 10,
    suggestedLoadKg: 80,
    restSeconds: 60,
    ...overrides,
  };
}

export function makeExercise(
  overrides: Partial<AssignmentExerciseSnapshot> = {},
): AssignmentExerciseSnapshot {
  return {
    id: TUESDAY_EXERCISE_ID,
    sourceExerciseId: TUESDAY_SOURCE_EXERCISE_ID,
    position: 1,
    exerciseName: "Supino Reto",
    exerciseInstructions: "Desça com controle e suba empurrando a barra.",
    exerciseModality: "STRENGTH",
    notes: null,
    prescription: makePrescription(),
    ...overrides,
  };
}

export function makeBlock(
  overrides: Partial<AssignmentBlockSnapshot> = {},
): AssignmentBlockSnapshot {
  return {
    id: TUESDAY_BLOCK_ID,
    position: 1,
    label: "Principal",
    exercises: [makeExercise()],
    ...overrides,
  };
}

export function makeTuesdayWorkout(
  overrides: Partial<AssignmentPlanWorkoutSnapshot> = {},
): AssignmentPlanWorkoutSnapshot {
  return {
    id: TUESDAY_WORKOUT_ID,
    position: 1,
    weekday: 2,
    label: null,
    workoutTemplateVersion: {
      id: TUESDAY_TEMPLATE_VERSION_ID,
      versionNumber: 3,
      name: "Peito + Tríceps",
      notes: null,
      blocks: [makeBlock()],
    },
    ...overrides,
  };
}

export function makeFridayWorkout(
  overrides: Partial<AssignmentPlanWorkoutSnapshot> = {},
): AssignmentPlanWorkoutSnapshot {
  return {
    id: FRIDAY_WORKOUT_ID,
    position: 2,
    weekday: 5,
    label: "Costas e bíceps",
    workoutTemplateVersion: {
      id: FRIDAY_TEMPLATE_VERSION_ID,
      versionNumber: 2,
      name: "Costas + Bíceps",
      notes: "Puxada com escápulas deprimidas.",
      blocks: [
        makeBlock({
          id: FRIDAY_BLOCK_ID,
          label: "Acessório",
          exercises: [
            makeExercise({
              id: FRIDAY_EXERCISE_ID,
              sourceExerciseId: FRIDAY_SOURCE_EXERCISE_ID,
              exerciseName: "Remada curvada",
              exerciseInstructions: "Mantenha a coluna neutra.",
              notes: "Pegada pronada.",
              prescription: makePrescription({
                id: "88888888-8888-4888-8888-888888888882",
                sets: 3,
                repsMin: 12,
                repsMax: 15,
                suggestedLoadKg: null,
                restSeconds: 45,
              }),
            }),
          ],
        }),
      ],
    },
    ...overrides,
  };
}

export function makeMyWorkoutAssignment(
  overrides: Partial<MyWorkoutAssignment> = {},
): MyWorkoutAssignment {
  return {
    id: ASSIGNMENT_ID,
    status: "SCHEDULED",
    startsOn: "2026-12-29",
    endsOn: "2027-01-04",
    version: 1,
    planVersion: {
      id: PLAN_VERSION_ID,
      versionNumber: 2,
      name: "Hipertrofia ABC",
      workouts: [makeTuesdayWorkout(), makeFridayWorkout()],
    },
    ...overrides,
  };
}

export function makeAssignmentSummary(
  overrides: Partial<StudentAssignmentSummary> = {},
): StudentAssignmentSummary {
  return {
    assignmentId: ASSIGNMENT_ID,
    status: "SCHEDULED",
    startsOn: "2026-12-29",
    endsOn: "2027-01-04",
    version: 1,
    planVersionId: PLAN_VERSION_ID,
    planVersionNumber: 2,
    planName: "Hipertrofia ABC",
    ...overrides,
  };
}

export function makeWeekSchedule(
  overrides: Partial<StudentWeekScheduleItem> = {},
): StudentWeekScheduleItem[] {
  return [
    {
      planWorkoutId: TUESDAY_WORKOUT_ID,
      position: 1,
      weekday: 2,
      label: null,
      templateVersionId: TUESDAY_TEMPLATE_VERSION_ID,
      workoutName: "Peito + Tríceps",
      exerciseCount: 1,
      ...overrides,
    },
    {
      planWorkoutId: FRIDAY_WORKOUT_ID,
      position: 2,
      weekday: 5,
      label: "Costas e bíceps",
      templateVersionId: FRIDAY_TEMPLATE_VERSION_ID,
      workoutName: "Costas + Bíceps",
      exerciseCount: 1,
    },
  ];
}

export function makeHomeResponse(
  overrides: Partial<StudentHomeResponse> = {},
): StudentHomeResponse {
  const state: StudentHomeState = overrides.state ?? "WORKOUT_AVAILABLE";
  return {
    referenceDate: "2026-12-29",
    weekday: 2,
    state,
    activeAssignment:
      state === "WORKOUT_AVAILABLE" || state === "REST_DAY"
        ? makeAssignmentSummary()
        : null,
    todayWorkout:
      state === "WORKOUT_AVAILABLE"
        ? {
            planWorkoutId: TUESDAY_WORKOUT_ID,
            weekday: 2,
            label: null,
            templateVersionId: TUESDAY_TEMPLATE_VERSION_ID,
            versionNumber: 3,
            name: "Peito + Tríceps",
            notes: null,
            blocks: [makeBlock()],
          }
        : null,
    nextAssignment: null,
    weekSchedule: makeWeekSchedule(),
    ...overrides,
  };
}

export function makeAssignmentsPage(
  overrides: Partial<MyWorkoutAssignmentsResponse> = {},
): MyWorkoutAssignmentsResponse {
  return {
    items: [makeMyWorkoutAssignment()],
    page: 1,
    pageSize: 20,
    total: 1,
    ...overrides,
  };
}

export function makeMeResponse(overrides: Partial<MeResponse> = {}): MeResponse {
  return {
    user: {
      userId: STUDENT_IDENTITY.userId,
      email: STUDENT_IDENTITY.email,
      name: STUDENT_IDENTITY.name,
      role: "ALUNO",
      emailVerified: true,
      isActive: true,
      isBanned: false,
      personalProfileId: null,
      studentProfileId: STUDENT_IDENTITY.studentProfileId,
    },
    personalProfile: null,
    studentProfile: {
      id: STUDENT_IDENTITY.studentProfileId,
      personalProfileId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      status: "ACTIVE",
      telefone: "(11) 99999-0000",
      birthDate: "1994-05-20",
    },
    onboarding: { required: false, missingFields: [] },
    ...overrides,
  };
}

export function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

export function problemResponse(
  status: number,
  code: string,
  detail = "Falha.",
): Response {
  return Response.json(
    {
      type: "about:blank",
      title: detail,
      status,
      detail,
      instance: "/api",
      code,
      traceId: "trace-f4b",
    },
    { status },
  );
}
