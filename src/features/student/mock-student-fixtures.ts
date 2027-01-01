import type { StudentHomeResponse } from "@/lib/contracts/student-home";
import type {
  AssignmentBlockSnapshot,
  AssignmentExerciseSnapshot,
  AssignmentPlanWorkoutSnapshot,
  AssignmentTrainingPlanVersion,
  ExerciseModality,
  MyWorkoutAssignment,
  MyWorkoutAssignmentFilter,
  MyWorkoutAssignmentsResponse,
} from "@/lib/contracts/training";
import type { MockStudentState } from "./mock-student";
import type {
  PlanExercise,
  StoredScreen,
} from "./workout-session/workout-session-controller";
import {
  type LastTimeSession,
  lastTimeLine,
} from "./workout-session/workout-session-last-time";
import type {
  ActiveSessionLookup,
  RemoteSession,
  SessionQueue,
} from "./workout-session/workout-session-queue";

/** UUID determinístico (v4 válido) para os ids fictícios das fixtures. */
function id(n: number): string {
  return `a51e0a00-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
}

function calendarDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  copy.setDate(copy.getDate() + days);
  return copy;
}

function isoWeekday(date: Date): number {
  const day = date.getDay();
  return day === 0 ? 7 : day;
}

function atLocalTime(base: Date, daysAgo: number, hour: number, minute: number): Date {
  return new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate() - daysAgo,
    hour,
    minute,
    0,
    0,
  );
}

interface CatalogExercise {
  sourceId: string;
  name: string;
  modality: ExerciseModality;
  instructions: string;
  notes: string | null;
  sets: number;
  repsMin: number;
  repsMax: number;
  loadKg: number | null;
  restSeconds: number;
}

const EXERCISES = {
  supino: {
    sourceId: id(101),
    name: "Supino reto com halteres",
    modality: "STRENGTH",
    instructions:
      "Deite no banco, desça os halteres até a linha do peito e empurre sem travar os cotovelos.",
    notes: "Última série até 1 repetição de reserva.",
    sets: 4,
    repsMin: 8,
    repsMax: 12,
    loadKg: 24,
    restSeconds: 90,
  },
  supinoInclinado: {
    sourceId: id(102),
    name: "Supino inclinado na máquina",
    modality: "STRENGTH",
    instructions:
      "Ajuste o banco a 30°, apoie os ombros e empurre até quase estender os cotovelos.",
    notes: null,
    sets: 3,
    repsMin: 10,
    repsMax: 12,
    loadKg: 18,
    restSeconds: 75,
  },
  crucifixo: {
    sourceId: id(103),
    name: "Crucifixo na máquina",
    modality: "STRENGTH",
    instructions:
      "Abra os braços com controle até sentir alongar o peito e feche sem bater os pesos.",
    notes: null,
    sets: 3,
    repsMin: 12,
    repsMax: 15,
    loadKg: 12,
    restSeconds: 60,
  },
  triceps: {
    sourceId: id(104),
    name: "Tríceps na corda",
    modality: "STRENGTH",
    instructions:
      "Cotovelos junto ao tronco; estenda e abra a corda no final do movimento.",
    notes: null,
    sets: 3,
    repsMin: 12,
    repsMax: 15,
    loadKg: 20,
    restSeconds: 60,
  },
  remada: {
    sourceId: id(105),
    name: "Remada curvada com barra",
    modality: "STRENGTH",
    instructions:
      "Tronco inclinado a 45°, coluna neutra; puxe a barra até o abdômen e desça devagar.",
    notes: "Segure 1 s no pico da contração.",
    sets: 4,
    repsMin: 8,
    repsMax: 10,
    loadKg: 30,
    restSeconds: 90,
  },
  puxada: {
    sourceId: id(106),
    name: "Puxada alta na frente",
    modality: "STRENGTH",
    instructions:
      "Pegada pronada aberta; puxe a barra até a parte alta do peito sem jogar o tronco.",
    notes: null,
    sets: 3,
    repsMin: 10,
    repsMax: 12,
    loadKg: 45,
    restSeconds: 75,
  },
  rosca: {
    sourceId: id(107),
    name: "Rosca direta com barra",
    modality: "STRENGTH",
    instructions: "Cotovelos fixos ao lado do corpo; suba sem balançar o tronco.",
    notes: null,
    sets: 3,
    repsMin: 10,
    repsMax: 12,
    loadKg: 12,
    restSeconds: 60,
  },
  agachamento: {
    sourceId: id(108),
    name: "Agachamento livre",
    modality: "STRENGTH",
    instructions:
      "Pés na largura dos ombros, quadril para trás e joelhos alinhados; suba empurrando o chão.",
    notes: "Desça até a coxa passar da paralela.",
    sets: 4,
    repsMin: 6,
    repsMax: 8,
    loadKg: 40,
    restSeconds: 120,
  },
  legPress: {
    sourceId: id(109),
    name: "Leg press 45°",
    modality: "STRENGTH",
    instructions:
      "Pés na largura do quadril, desça até 90° sem tirar o quadril do apoio.",
    notes: null,
    sets: 3,
    repsMin: 10,
    repsMax: 12,
    loadKg: 120,
    restSeconds: 90,
  },
  bulgaro: {
    sourceId: id(110),
    name: "Agachamento búlgaro",
    modality: "STRENGTH",
    instructions:
      "Apoie o pé de trás no banco; desça a perna da frente de forma controlada.",
    notes: "Faça todas as repetições de um lado e depois troque.",
    sets: 3,
    repsMin: 10,
    repsMax: 10,
    loadKg: 14,
    restSeconds: 75,
  },
  desenvolvimento: {
    sourceId: id(111),
    name: "Desenvolvimento com halteres",
    modality: "STRENGTH",
    instructions:
      "Sentado com apoio nas costas; empurre os halteres acima da cabeça sem arquear a lombar.",
    notes: null,
    sets: 3,
    repsMin: 8,
    repsMax: 10,
    loadKg: 16,
    restSeconds: 75,
  },
  elevacaoLateral: {
    sourceId: id(112),
    name: "Elevação lateral com halteres",
    modality: "STRENGTH",
    instructions: "Eleve os braços até a linha dos ombros com leve flexão dos cotovelos.",
    notes: "Carga nova no plano — ainda sem histórico.",
    sets: 3,
    repsMin: 12,
    repsMax: 15,
    loadKg: 8,
    restSeconds: 45,
  },
  prancha: {
    sourceId: id(113),
    name: "Prancha isométrica (alvo 45 s)",
    modality: "MOBILITY",
    instructions:
      "Apoie antebraços e pontas dos pés; mantenha o corpo alinhado por 45 s. Registre 1 repetição a cada 10 s completos.",
    notes: "Tempo: alvo de 45 s por série (até 60 s na última).",
    sets: 3,
    repsMin: 1,
    repsMax: 1,
    loadKg: null,
    restSeconds: 45,
  },
  remo: {
    sourceId: id(114),
    name: "Remo ergômetro (500 m)",
    modality: "CARDIO",
    instructions:
      "Remada completa em 4 tempos; alvo de 500 m em cerca de 2 min. Registre 1 repetição por intervalo concluído.",
    notes: "Distância: 500 m · meta ~2:00.",
    sets: 2,
    repsMin: 1,
    repsMax: 1,
    loadKg: null,
    restSeconds: 90,
  },
  corrida: {
    sourceId: id(115),
    name: "Corrida na esteira (3 km)",
    modality: "CARDIO",
    instructions:
      "Aqueça 5 min em trote leve e corra 3 km em ritmo constante (~6:00/km). Registre 1 repetição por trecho concluído.",
    notes: "Distância: 3 km · tempo alvo 18 min.",
    sets: 1,
    repsMin: 1,
    repsMax: 1,
    loadKg: null,
    restSeconds: 0,
  },
  mobilidade: {
    sourceId: id(116),
    name: "Mobilidade de quadril (alvo 2 min)",
    modality: "MOBILITY",
    instructions: "Alterne 90/90 e flexão de quadril por 2 min no total.",
    notes: "Tempo: 2 min contínuos.",
    sets: 2,
    repsMin: 1,
    repsMax: 1,
    loadKg: null,
    restSeconds: 30,
  },
  caminhada: {
    sourceId: id(117),
    name: "Caminhada inclinada (25 min)",
    modality: "CARDIO",
    instructions: "Esteira a 6% de inclinação e ritmo confortável por 25 min.",
    notes: "Tempo: 25 min · distância livre.",
    sets: 1,
    repsMin: 1,
    repsMax: 1,
    loadKg: null,
    restSeconds: 0,
  },
} satisfies Record<string, CatalogExercise>;

type ExerciseKey = keyof typeof EXERCISES;

const PLAN_WEEK: Array<{
  weekday: number;
  name: string;
  label: string;
  notes: string | null;
  exercises: ExerciseKey[];
}> = [
  {
    weekday: 1,
    name: "Peito e Tríceps",
    label: "Força",
    notes: "Aqueça 8 min na bike antes de começar.",
    exercises: ["supino", "supinoInclinado", "crucifixo", "triceps", "prancha"],
  },
  {
    weekday: 2,
    name: "Costas e Bíceps",
    label: "Força",
    notes: "Priorize a descida controlada na remada.",
    exercises: ["remada", "puxada", "rosca", "remo", "prancha"],
  },
  {
    weekday: 3,
    name: "Pernas e Core",
    label: "Força",
    notes: null,
    exercises: ["agachamento", "legPress", "mobilidade", "prancha"],
  },
  {
    weekday: 4,
    name: "Força Total + Cardio",
    label: "Força + condicionamento",
    notes: "Termine com o cardio em ritmo constante; prancha controlada.",
    exercises: ["supino", "remada", "bulgaro", "prancha", "remo", "corrida"],
  },
  {
    weekday: 5,
    name: "Ombros e Braços",
    label: "Força",
    notes: null,
    exercises: ["desenvolvimento", "elevacaoLateral", "rosca", "triceps", "prancha"],
  },
  {
    weekday: 6,
    name: "Cardio e Mobilidade",
    label: "Condicionamento",
    notes: "Mantenha a respiração estável na prancha.",
    exercises: ["prancha", "remo", "corrida", "mobilidade"],
  },
  {
    weekday: 7,
    name: "Recuperação ativa",
    label: "Leve",
    notes: "Dia leve: sem cargas altas.",
    exercises: ["prancha", "caminhada", "mobilidade"],
  },
];

export const MOCK_PLAN_NAME = "Hipertrofia e Condicionamento — Fase 2";
export const MOCK_PLAN_VERSION_NUMBER = 3;
export const MOCK_ACTIVE_ASSIGNMENT_ID = id(901);
export const MOCK_SCHEDULED_ASSIGNMENT_ID = id(902);
export const MOCK_IN_PROGRESS_SESSION_ID = id(910);
export const MOCK_IN_PROGRESS_SET_LOG_ID = id(911);
export const MOCK_IN_PROGRESS_OP_ID = id(912);

/** Exercícios sem histórico de propósito → linha "Primeira vez neste exercício". */
export const MOCK_FIRST_TIME_EXERCISE_NAMES = [
  EXERCISES.corrida.name,
  EXERCISES.elevacaoLateral.name,
] as const;

function buildBlocks(weekday: number, keys: ExerciseKey[]): AssignmentBlockSnapshot[] {
  const blocks: AssignmentBlockSnapshot[] = [];
  const strength = keys.filter((key) => EXERCISES[key].modality !== "CARDIO");
  const cardio = keys.filter((key) => EXERCISES[key].modality === "CARDIO");
  const groups: Array<{ label: string | null; keys: ExerciseKey[] }> = [
    { label: "Força e core", keys: strength },
    { label: "Cardio", keys: cardio },
  ];
  for (const group of groups) {
    if (group.keys.length === 0) continue;
    const blockPosition = blocks.length + 1;
    const blockId = id(7000 + weekday * 10 + blockPosition);
    const exercises: AssignmentExerciseSnapshot[] = group.keys.map((key, index) => {
      const exercise = EXERCISES[key];
      const position = index + 1;
      const exerciseId = id(5000 + weekday * 100 + keys.indexOf(key) + 1);
      return {
        id: exerciseId,
        sourceExerciseId: exercise.sourceId,
        position,
        exerciseName: exercise.name,
        exerciseInstructions: exercise.instructions,
        exerciseModality: exercise.modality,
        notes: exercise.notes,
        prescription: {
          id: id(6000 + weekday * 100 + keys.indexOf(key) + 1),
          measurementKind: "REPS_LOAD",
          sets: exercise.sets,
          repsMin: exercise.repsMin,
          repsMax: exercise.repsMax,
          suggestedLoadKg: exercise.loadKg,
          restSeconds: exercise.restSeconds,
        },
      };
    });
    blocks.push({
      id: blockId,
      position: blockPosition,
      label: group.label,
      exercises,
    });
  }
  return blocks;
}

function buildWorkouts(
  weekdays: number[],
  variant: number,
): AssignmentPlanWorkoutSnapshot[] {
  return PLAN_WEEK.filter((day) => weekdays.includes(day.weekday)).map((day) => ({
    id: id(2000 + variant * 100 + day.weekday),
    position: day.weekday,
    weekday: day.weekday,
    label: day.label,
    workoutTemplateVersion: {
      id: id(3000 + variant * 100 + day.weekday),
      versionNumber: MOCK_PLAN_VERSION_NUMBER,
      name: day.name,
      notes: day.notes,
      blocks: buildBlocks(day.weekday, day.exercises),
    },
  }));
}

function buildAssignment({
  assignmentId,
  status,
  startsOn,
  endsOn,
  version,
  planVersionId,
  weekdays,
  variant,
}: {
  assignmentId: string;
  status: MyWorkoutAssignment["status"];
  startsOn: string;
  endsOn: string | null;
  version: number;
  planVersionId: string;
  weekdays: number[];
  variant: number;
}): MyWorkoutAssignment {
  const planVersion: AssignmentTrainingPlanVersion = {
    id: planVersionId,
    versionNumber: MOCK_PLAN_VERSION_NUMBER,
    name: MOCK_PLAN_NAME,
    workouts: buildWorkouts(weekdays, variant),
  };
  return {
    id: assignmentId,
    status,
    startsOn,
    endsOn,
    version,
    planVersion,
  };
}

export function mockActiveAssignment(
  today: Date = new Date(),
  options: { variant?: number; excludeWeekday?: number } = {},
): MyWorkoutAssignment {
  const variant = options.variant ?? 0;
  const weekdays = PLAN_WEEK.map((day) => day.weekday).filter(
    (weekday) => weekday !== options.excludeWeekday,
  );
  return buildAssignment({
    assignmentId: MOCK_ACTIVE_ASSIGNMENT_ID,
    status: "ACTIVE",
    startsOn: calendarDate(addDays(today, -30)),
    endsOn: calendarDate(addDays(today, 60)),
    version: 2,
    planVersionId: id(801),
    weekdays,
    variant,
  });
}

export function mockScheduledAssignment(
  today: Date = new Date(),
  options: { startsInDays?: number } = {},
): MyWorkoutAssignment {
  const start = addDays(today, options.startsInDays ?? 7);
  return buildAssignment({
    assignmentId: MOCK_SCHEDULED_ASSIGNMENT_ID,
    status: "SCHEDULED",
    startsOn: calendarDate(start),
    endsOn: calendarDate(addDays(start, 60)),
    version: 1,
    planVersionId: id(802),
    weekdays: PLAN_WEEK.map((day) => day.weekday),
    variant: 1,
  });
}

/** Atribuições do aluno mock coerentes com o estado escolhido. */
export function mockStudentAssignments(
  state: MockStudentState,
  today: Date = new Date(),
): MyWorkoutAssignment[] {
  switch (state) {
    case "empty":
    case "loading":
    case "error":
    case "offline":
      return [];
    case "rest-day":
      return [mockActiveAssignment(today, { excludeWeekday: isoWeekday(today) })];
    case "upcoming":
      return [mockScheduledAssignment(today, { startsInDays: 7 })];
    case "fresh-workout":
      return [
        mockActiveAssignment(today),
        mockScheduledAssignment(today, { startsInDays: 60 }),
      ];
    default:
      return [
        mockActiveAssignment(today),
        mockScheduledAssignment(today, { startsInDays: 60 }),
      ];
  }
}

export function mockAssignmentsPage(
  filter: MyWorkoutAssignmentFilter,
  state: MockStudentState,
  today: Date = new Date(),
): MyWorkoutAssignmentsResponse {
  const all = mockStudentAssignments(state, today);
  const filtered =
    filter.status === "ALL" ? all : all.filter((item) => item.status === filter.status);
  const direction = filter.sortDirection === "ASC" ? 1 : -1;
  const sorted = [...filtered].sort(
    (left, right) => left.startsOn.localeCompare(right.startsOn) * direction,
  );
  const start = (filter.page - 1) * filter.pageSize;
  return {
    items: sorted.slice(start, start + filter.pageSize),
    page: filter.page,
    pageSize: filter.pageSize,
    total: sorted.length,
  };
}

export function mockTodayWorkout(
  today: Date = new Date(),
  options: { variant?: number } = {},
): AssignmentPlanWorkoutSnapshot | null {
  const assignment = mockActiveAssignment(today, options);
  const weekday = isoWeekday(today);
  return assignment.planVersion.workouts.find((item) => item.weekday === weekday) ?? null;
}

// ---------------------------------------------------------------------------
// Treino em andamento (fila + tela guardadas no aparelho; modo default)
// ---------------------------------------------------------------------------

function planExercisesFor(workout: AssignmentPlanWorkoutSnapshot): PlanExercise[] {
  return workout.workoutTemplateVersion.blocks
    .slice()
    .sort((left, right) => left.position - right.position)
    .flatMap((block) =>
      block.exercises
        .slice()
        .sort((left, right) => left.position - right.position)
        .map((exercise) => ({
          templateExerciseId: exercise.id,
          sourceExerciseId: exercise.sourceExerciseId,
          name: exercise.exerciseName,
          sets: exercise.prescription.sets,
          repsMin: exercise.prescription.repsMin,
          repsMax: exercise.prescription.repsMax,
          loadKg: exercise.prescription.suggestedLoadKg,
          loadUnit: "KG" as const,
          restSeconds: exercise.prescription.restSeconds,
          lastTime: null,
        })),
    );
}

export function mockInProgressQueue(
  studentId: string,
  today: Date = new Date(),
): SessionQueue | null {
  const workout = mockTodayWorkout(today);
  if (!workout) return null;
  const exercises = planExercisesFor(workout);
  const first = exercises[0];
  if (!first) return null;
  const doneReps = first.repsMin > 0 ? Math.min(first.repsMin, 10) : 10;
  const offlineReps = Math.max(first.repsMin, doneReps - 1);
  return {
    version: 1,
    studentId,
    sessionId: MOCK_IN_PROGRESS_SESSION_ID,
    assignmentId: MOCK_ACTIVE_ASSIGNMENT_ID,
    planItemId: workout.id,
    scheduledDate: calendarDate(today),
    nextVersion: 3,
    serverSessionId: MOCK_IN_PROGRESS_SESSION_ID,
    conflictAttempts: 0,
    appliedSetKeys: [`add:${first.templateExerciseId}:1`],
    closing: false,
    closeConfirmed: false,
    sendBlocked: null,
    ops: [
      {
        opId: MOCK_IN_PROGRESS_OP_ID,
        kind: "ADD_SET",
        resourceId: MOCK_IN_PROGRESS_SET_LOG_ID,
        expectedVersion: 2,
        dependsOnOperationId: null,
        dedupeKey: `add:${first.templateExerciseId}:2`,
        payload: {
          workoutSessionId: MOCK_IN_PROGRESS_SESSION_ID,
          setNumber: 2,
          measurementKind: "REPS_LOAD",
          setRole: "WORK",
          laterality: "NONE",
          loadUnit: first.loadUnit,
          isCompleted: true,
          ...(first.loadKg === null ? {} : { loadKg: first.loadKg }),
          repsCompleted: offlineReps,
          recordedAt: new Date(today.getTime() - 15_000).toISOString(),
        },
        state: "pending",
        code: null,
        sent: false,
        answered: false,
      },
    ],
  };
}

export function mockInProgressScreen(
  today: Date = new Date(),
  now: number = Date.now(),
): StoredScreen | null {
  const workout = mockTodayWorkout(today);
  if (!workout) return null;
  const sessions = mockLastTimeSessions(today);
  const plan = {
    name: workout.workoutTemplateVersion.name,
    exercises: planExercisesFor(workout).map((exercise) => ({
      ...exercise,
      lastTime: lastTimeLine(sessions, exercise.sourceExerciseId, true),
    })),
  };
  const first = plan.exercises[0];
  if (!first) return null;
  const doneReps = first.repsMin > 0 ? Math.min(first.repsMin, 10) : 10;
  const offlineReps = Math.max(first.repsMin, doneReps - 1);
  const restTotalMs = Math.max(first.restSeconds, 60) * 1000;
  return {
    version: 1,
    plan,
    startedAtMs: now - 12 * 60 * 1000 - 48 * 1000,
    progress: {
      currentExerciseIndex: 0,
      exercises: plan.exercises.map((exercise, index) => ({
        totalSets: exercise.sets,
        doneSets: index === 0 ? Math.min(2, exercise.sets) : 0,
      })),
      rest: {
        ownerExerciseIndex: 0,
        nextExerciseIndex: 0,
        nextSetNumber: 3,
        totalMs: restTotalMs,
        endsAtMs: now + restTotalMs,
        remainingWhenPausedMs: restTotalMs,
        startedAtMs: now - 10_000,
        pausedTotalMs: 0,
        pausedAtMs: null,
      },
      finished: false,
    },
    recorded: plan.exercises.map((_, index) =>
      index === 0
        ? [
            {
              setNumber: 1,
              repsCompleted: doneReps,
              loadKg: first.loadKg,
              loadUnit: "KG" as const,
            },
            {
              setNumber: 2,
              repsCompleted: offlineReps,
              loadKg: first.loadKg,
              loadUnit: "KG" as const,
            },
          ]
        : [],
    ),
    adjustments: {},
    pendingRestActual: null,
    lastCompleteAtMs: now - 12_000,
    finishedAtMs: null,
  };
}

export function mockInProgressScreenText(
  today: Date = new Date(),
  now: number = Date.now(),
): string | null {
  const screen = mockInProgressScreen(today, now);
  return screen ? JSON.stringify(screen) : null;
}

export function mockActiveSessionRemote(today: Date = new Date()): ActiveSessionLookup {
  const workout = mockTodayWorkout(today);
  if (!workout) return { status: "none" };
  const first = planExercisesFor(workout)[0];
  if (!first) return { status: "none" };
  const doneReps = first.repsMin > 0 ? Math.min(first.repsMin, 10) : 10;
  const session: RemoteSession = {
    sessionId: MOCK_IN_PROGRESS_SESSION_ID,
    workoutAssignmentId: MOCK_ACTIVE_ASSIGNMENT_ID,
    trainingPlanVersionItemId: workout.id,
    version: 2,
    status: "IN_PROGRESS",
    exercises: [
      {
        sessionExerciseId: id(920),
        workoutTemplateVersionExerciseId: first.templateExerciseId,
        sourceExerciseId: first.sourceExerciseId,
        sets: [
          {
            setLogId: id(921),
            setNumber: 1,
            isCompleted: true,
            repsCompleted: doneReps,
            loadKg: first.loadKg,
            loadUnit: "KG",
          },
        ],
      },
    ],
  };
  return { status: "found", session };
}

// ---------------------------------------------------------------------------
// Histórico e progresso (fixtures coerentes; telas ainda indisponíveis na base)
// ---------------------------------------------------------------------------

export interface MockHistorySet {
  setNumber: number;
  reps: number;
  loadKg: number | null;
  durationSeconds?: number;
  distanceMeters?: number;
}

export interface MockHistoryExercise {
  sourceExerciseId: string;
  name: string;
  sets: MockHistorySet[];
}

export interface MockHistorySession {
  sessionId: string;
  name: string;
  status: "COMPLETED";
  startedAt: string;
  durationSeconds: number;
  exercises: MockHistoryExercise[];
  totalVolumeKg: number;
  totalSets: number;
}

function volumeKg(exercises: MockHistoryExercise[]): number {
  return exercises.reduce(
    (total, exercise) =>
      total + exercise.sets.reduce((sum, set) => sum + (set.loadKg ?? 0) * set.reps, 0),
    0,
  );
}

function historySession({
  today,
  index,
  name,
  daysAgo,
  hour,
  minute,
  durationSeconds,
  exercises,
}: {
  today: Date;
  index: number;
  name: string;
  daysAgo: number;
  hour: number;
  minute: number;
  durationSeconds: number;
  exercises: MockHistoryExercise[];
}): MockHistorySession {
  return {
    sessionId: id(950 + index),
    name,
    status: "COMPLETED",
    startedAt: atLocalTime(today, daysAgo, hour, minute).toISOString(),
    durationSeconds,
    exercises,
    totalVolumeKg: volumeKg(exercises),
    totalSets: exercises.reduce((total, item) => total + item.sets.length, 0),
  };
}

function strength(key: ExerciseKey, reps: number[], loadKg: number): MockHistoryExercise {
  const exercise = EXERCISES[key];
  return {
    sourceExerciseId: exercise.sourceId,
    name: exercise.name,
    sets: reps.map((value, index) => ({
      setNumber: index + 1,
      reps: value,
      loadKg,
    })),
  };
}

function timed(
  key: ExerciseKey,
  sets: Array<{ reps: number; durationSeconds?: number; distanceMeters?: number }>,
): MockHistoryExercise {
  const exercise = EXERCISES[key];
  return {
    sourceExerciseId: exercise.sourceId,
    name: exercise.name,
    sets: sets.map((item, index) => ({
      setNumber: index + 1,
      reps: item.reps,
      loadKg: null,
      ...(item.durationSeconds === undefined
        ? {}
        : { durationSeconds: item.durationSeconds }),
      ...(item.distanceMeters === undefined
        ? {}
        : { distanceMeters: item.distanceMeters }),
    })),
  };
}

export function mockStudentHistory(today: Date = new Date()): MockHistorySession[] {
  return [
    historySession({
      today,
      index: 1,
      name: "Força Total + Cardio",
      daysAgo: 2,
      hour: 7,
      minute: 10,
      durationSeconds: 52 * 60 + 18,
      exercises: [
        strength("supino", [10, 10, 9, 8], 24),
        strength("remada", [10, 10, 9, 8], 30),
        strength("bulgaro", [10, 10, 9], 14),
        timed("prancha", [
          { reps: 1, durationSeconds: 45 },
          { reps: 1, durationSeconds: 45 },
          { reps: 1, durationSeconds: 48 },
        ]),
        timed("remo", [
          { reps: 1, durationSeconds: 125, distanceMeters: 500 },
          { reps: 1, durationSeconds: 128, distanceMeters: 500 },
        ]),
      ],
    }),
    historySession({
      today,
      index: 2,
      name: "Peito e Tríceps",
      daysAgo: 5,
      hour: 8,
      minute: 0,
      durationSeconds: 46 * 60 + 40,
      exercises: [
        strength("supino", [10, 10, 10, 8], 22),
        strength("supinoInclinado", [12, 11, 10], 18),
        strength("crucifixo", [15, 14, 12], 12),
        strength("triceps", [15, 13, 12], 20),
      ],
    }),
    historySession({
      today,
      index: 3,
      name: "Pernas e Core",
      daysAgo: 8,
      hour: 8,
      minute: 15,
      durationSeconds: 48 * 60 + 5,
      exercises: [
        strength("agachamento", [8, 8, 7, 6], 40),
        strength("legPress", [12, 12, 10], 120),
        timed("mobilidade", [
          { reps: 1, durationSeconds: 120 },
          { reps: 1, durationSeconds: 105 },
        ]),
        timed("prancha", [
          { reps: 1, durationSeconds: 42 },
          { reps: 1, durationSeconds: 45 },
        ]),
      ],
    }),
    historySession({
      today,
      index: 4,
      name: "Costas e Ombros",
      daysAgo: 11,
      hour: 7,
      minute: 30,
      durationSeconds: 44 * 60 + 12,
      exercises: [
        strength("remada", [10, 10, 9, 8], 28),
        strength("puxada", [12, 12, 10], 45),
        strength("rosca", [12, 12, 10], 12),
        strength("desenvolvimento", [10, 9, 8], 16),
      ],
    }),
    historySession({
      today,
      index: 5,
      name: "Cardio e Mobilidade",
      daysAgo: 14,
      hour: 9,
      minute: 5,
      durationSeconds: 36 * 60 + 25,
      exercises: [
        timed("caminhada", [{ reps: 1, durationSeconds: 25 * 60, distanceMeters: 2100 }]),
        timed("mobilidade", [
          { reps: 1, durationSeconds: 120 },
          { reps: 1, durationSeconds: 120 },
        ]),
        timed("prancha", [
          { reps: 1, durationSeconds: 40 },
          { reps: 1, durationSeconds: 44 },
        ]),
        timed("remo", [{ reps: 1, durationSeconds: 130, distanceMeters: 500 }]),
      ],
    }),
  ];
}

export function mockLastTimeSessions(today: Date = new Date()): LastTimeSession[] {
  return mockStudentHistory(today).map((session) => ({
    sessionId: session.sessionId,
    status: session.status,
    startedAt: session.startedAt,
    exercises: session.exercises.map((exercise) => ({
      sourceExerciseId: exercise.sourceExerciseId,
      sets: exercise.sets.map((set) => ({
        isCompleted: true,
        loadKg: set.loadKg,
        loadUnit: "KG",
        repsCompleted: set.reps,
        setNumber: set.setNumber,
      })),
    })),
  }));
}

export interface MockProgressMetric {
  id: string;
  label: string;
  value: string;
  helper: string;
  trend: "up" | "down" | "flat";
}

export interface MockPersonalRecord {
  id: string;
  exerciseName: string;
  kind: "LOAD" | "TIME" | "DISTANCE";
  value: string;
  achievedAt: string;
  detail: string;
}

export interface MockStudentProgress {
  metrics: MockProgressMetric[];
  personalRecords: MockPersonalRecord[];
  weeklyVolumeKg: Array<{ weekLabel: string; volumeKg: number }>;
}

export function mockStudentProgress(today: Date = new Date()): MockStudentProgress {
  const history = mockStudentHistory(today);
  return {
    metrics: [
      {
        id: "weight",
        label: "Peso atual",
        value: "78,4 kg",
        helper: "−1,2 kg em 30 dias",
        trend: "down",
      },
      {
        id: "sessions-month",
        label: "Treinos no mês",
        value: "14",
        helper: "meta: 16",
        trend: "up",
      },
      {
        id: "streak",
        label: "Sequência",
        value: "6 dias",
        helper: "recorde: 11 dias",
        trend: "up",
      },
      {
        id: "weekly-volume",
        label: "Volume da semana",
        value: "12.450 kg",
        helper: "+8% vs. semana anterior",
        trend: "up",
      },
    ],
    personalRecords: [
      {
        id: "pr-supino",
        exerciseName: EXERCISES.supino.name,
        kind: "LOAD",
        value: "24 kg × 10",
        achievedAt: history[0]?.startedAt ?? new Date().toISOString(),
        detail: "Melhor série de trabalho registrada.",
      },
      {
        id: "pr-remada",
        exerciseName: EXERCISES.remada.name,
        kind: "LOAD",
        value: "30 kg × 10",
        achievedAt: history[0]?.startedAt ?? new Date().toISOString(),
        detail: "Carga mantida com técnica estável.",
      },
      {
        id: "pr-prancha",
        exerciseName: EXERCISES.prancha.name,
        kind: "TIME",
        value: "48 s",
        achievedAt: history[0]?.startedAt ?? new Date().toISOString(),
        detail: "Tempo contínuo em prancha isométrica.",
      },
      {
        id: "pr-remo",
        exerciseName: EXERCISES.remo.name,
        kind: "DISTANCE",
        value: "500 m em 2:05",
        achievedAt: history[0]?.startedAt ?? new Date().toISOString(),
        detail: "Melhor intervalo de 500 m no remo ergômetro.",
      },
    ],
    weeklyVolumeKg: [
      { weekLabel: "Semana −3", volumeKg: 10_180 },
      { weekLabel: "Semana −2", volumeKg: 10_940 },
      { weekLabel: "Semana −1", volumeKg: 11_530 },
      { weekLabel: "Semana atual", volumeKg: 12_450 },
    ],
  };
}

// ---------------------------------------------------------------------------
// PWA: GET v1/app/student/home (mesma decisão do dia, coerente com as fixtures)
// ---------------------------------------------------------------------------

function parseCalendarDateText(value: string): Date {
  const [year, month, day] = value.split("-").map((part) => Number.parseInt(part, 10));
  if (!year || !month || !day) return new Date();
  return new Date(year, month - 1, day);
}

function assignmentSummary(assignment: MyWorkoutAssignment) {
  return {
    assignmentId: assignment.id,
    status: assignment.status,
    startsOn: assignment.startsOn,
    endsOn: assignment.endsOn,
    version: assignment.version,
    planVersionId: assignment.planVersion.id,
    planVersionNumber: assignment.planVersion.versionNumber,
    planName: assignment.planVersion.name,
  };
}

function weekScheduleOf(assignment: MyWorkoutAssignment) {
  return assignment.planVersion.workouts
    .slice()
    .sort((left, right) => left.position - right.position)
    .map((workout) => ({
      planWorkoutId: workout.id,
      position: workout.position,
      weekday: workout.weekday,
      label: workout.label,
      templateVersionId: workout.workoutTemplateVersion.id,
      workoutName: workout.workoutTemplateVersion.name,
      exerciseCount: workout.workoutTemplateVersion.blocks.reduce(
        (total, block) => total + block.exercises.length,
        0,
      ),
    }));
}

function todayWorkoutSummary(workout: AssignmentPlanWorkoutSnapshot) {
  return {
    planWorkoutId: workout.id,
    weekday: workout.weekday,
    label: workout.label,
    templateVersionId: workout.workoutTemplateVersion.id,
    versionNumber: workout.workoutTemplateVersion.versionNumber,
    name: workout.workoutTemplateVersion.name,
    notes: workout.workoutTemplateVersion.notes,
    blocks: workout.workoutTemplateVersion.blocks,
  };
}

export function mockStudentHome(
  date: string,
  state: MockStudentState,
  today: Date = parseCalendarDateText(date),
): StudentHomeResponse {
  const referenceDate = calendarDate(today);
  const weekday = isoWeekday(today);
  if (
    state === "empty" ||
    state === "loading" ||
    state === "error" ||
    state === "offline"
  ) {
    return {
      referenceDate,
      weekday,
      state: "NO_ASSIGNMENT",
      activeAssignment: null,
      todayWorkout: null,
      nextAssignment: null,
      weekSchedule: [],
    };
  }
  if (state === "upcoming") {
    const next = mockScheduledAssignment(today, { startsInDays: 7 });
    return {
      referenceDate,
      weekday,
      state: "UPCOMING_ASSIGNMENT",
      activeAssignment: null,
      todayWorkout: null,
      nextAssignment: assignmentSummary(next),
      weekSchedule: weekScheduleOf(next),
    };
  }
  const active = mockActiveAssignment(
    today,
    state === "rest-day" ? { excludeWeekday: weekday } : {},
  );
  const workout =
    active.planVersion.workouts.find((item) => item.weekday === weekday) ?? null;
  return {
    referenceDate,
    weekday,
    state: workout ? "WORKOUT_AVAILABLE" : "REST_DAY",
    activeAssignment: assignmentSummary(active),
    todayWorkout: workout ? todayWorkoutSummary(workout) : null,
    nextAssignment: null,
    weekSchedule: weekScheduleOf(active),
  };
}

/** GET v1/me/workout-assignments paginado do aluno mock (status ALL). */
export function mockAssignmentsPageFor(
  page: number,
  pageSize: number,
  state: MockStudentState,
  today: Date = new Date(),
): MyWorkoutAssignmentsResponse {
  const all = mockStudentAssignments(state, today);
  const start = (page - 1) * pageSize;
  return {
    items: all.slice(start, start + pageSize),
    page,
    pageSize,
    total: all.length,
  };
}
