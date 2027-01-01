import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, makeHomeResponse } from "@/test/student-fixtures";

const today = new Date(2026, 11, 31, 10, 0, 0);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("gate do mock do aluno Jeferson (PWA)", () => {
  it("liga só para jeferson@teste.com e não vaza para outras contas/sem sessão", async () => {
    const { isMockStudentSession, mockStudentProfileFor, studentDisplayIdentity } =
      await import("./mock-student");
    expect(isMockStudentSession("jeferson@teste.com")).toBe(true);
    expect(isMockStudentSession(" Jeferson@Teste.com ")).toBe(true);
    expect(isMockStudentSession("outro@teste.com")).toBe(false);
    expect(isMockStudentSession("jeferson@teste.com.br")).toBe(false);
    expect(isMockStudentSession("jeferson+teste@teste.com")).toBe(false);
    expect(isMockStudentSession("")).toBe(false);
    expect(isMockStudentSession(null)).toBe(false);
    expect(isMockStudentSession(undefined)).toBe(false);
    expect(mockStudentProfileFor("jeferson@teste.com")?.name).toBe("Jeferson Souza");
    expect(mockStudentProfileFor("outro@teste.com")).toBeNull();
    expect(
      studentDisplayIdentity("jeferson@teste.com", {
        name: "Nome Real",
        email: "real@teste.com",
      }),
    ).toEqual({ name: "Jeferson Souza", email: "jeferson@teste.com" });
    expect(
      studentDisplayIdentity("outro@teste.com", {
        name: "Nome Real",
        email: "real@teste.com",
      }),
    ).toEqual({ name: "Nome Real", email: "real@teste.com" });
  });

  it("student-home-api: jeferson@teste.com usa fixtures sem rede; outra conta/sem sessão vão para a API", async () => {
    const fetcher = vi.fn(async () => jsonResponse(makeHomeResponse()));
    vi.stubGlobal("fetch", fetcher);
    const api = await import("./student-home-api");

    const home = await api.fetchStudentHome(
      "2026-12-31",
      undefined,
      "jeferson@teste.com",
    );
    expect(home.state).toBe("WORKOUT_AVAILABLE");
    expect(home.todayWorkout?.weekday).toBe(4);
    const loaded = await api.loadStudentToday(
      "2026-12-31",
      undefined,
      "jeferson@teste.com",
    );
    expect(loaded.kind).toBe("plan");
    if (loaded.kind === "plan") {
      expect(loaded.assignment.id).toBe(home.activeAssignment?.assignmentId);
    }
    expect(fetcher).not.toHaveBeenCalled();

    await api.fetchStudentHome("2026-12-31", undefined, "outro@teste.com");
    expect(fetcher).toHaveBeenCalledTimes(1);
    await api.fetchStudentHome("2026-12-31");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("workout-session-api: mock só para jeferson; série fica guardada (retry) e histórico alimenta Última vez", async () => {
    const fetcher = vi.fn(async () => jsonResponse({ results: [] }));
    vi.stubGlobal("fetch", fetcher);
    const api = await import("./workout-session/workout-session-api");
    const queueMod = await import("./workout-session/workout-session-queue");
    const queue = queueMod.createSessionQueue({
      studentId: "aluno-1",
      sessionId: "sess-1",
      opId: "op-create",
      assignmentId: "as-1",
      planItemId: "pi-1",
      scheduledDate: "2026-12-31",
    });

    await expect(
      api.sendSyncBatch("batch-1", queue.ops, "jeferson@teste.com"),
    ).resolves.toEqual({ status: "retry" });
    expect(fetcher).not.toHaveBeenCalled();

    const history = await api.fetchCompletedSessions(5, "jeferson@teste.com");
    expect(history?.total).toBe(5);
    expect(history?.items).toHaveLength(5);
    const first = history?.items[0];
    const detail = await api.fetchSessionForLastTime(
      first?.sessionId ?? "",
      "jeferson@teste.com",
    );
    expect(detail?.sessionId).toBe(first?.sessionId);
    expect(fetcher).not.toHaveBeenCalled();

    await api.sendSyncBatch("batch-2", queue.ops, "outro@teste.com");
    expect(fetcher).toHaveBeenCalledTimes(1);
    await api.fetchCompletedSessions(5, "outro@teste.com");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe("fixtures do aluno Jeferson (PWA)", () => {
  it("student/home e atribuições passam pelos contratos e cobrem carga×reps e tempo/distância", async () => {
    const fixtures = await import("./mock-student-fixtures");
    const { isStudentHomeResponse } = await import("@/lib/contracts/student-home");
    const { isMyWorkoutAssignmentsResponse } = await import("@/lib/contracts/training");
    const home = fixtures.mockStudentHome("2026-12-31", "default");
    expect(isStudentHomeResponse(home)).toBe(true);
    expect(home.referenceDate).toBe("2026-12-31");
    expect(home.todayWorkout?.name).toBe("Força Total + Cardio");
    const firstPage = fixtures.mockAssignmentsPageFor(1, 20, "default", today);
    expect(isMyWorkoutAssignmentsResponse(firstPage)).toBe(true);
    expect(
      firstPage.items.some((item) => item.id === home.activeAssignment?.assignmentId),
    ).toBe(true);
    const exercises = home.todayWorkout?.blocks.flatMap((block) => block.exercises) ?? [];
    expect(
      exercises.some(
        (exercise) =>
          exercise.prescription.suggestedLoadKg !== null &&
          exercise.prescription.repsMin > 0,
      ),
    ).toBe(true);
    expect(
      exercises.some(
        (exercise) =>
          exercise.exerciseModality === "CARDIO" &&
          /Distância|tempo|km/.test(
            `${exercise.notes ?? ""} ${exercise.exerciseInstructions}`,
          ),
      ),
    ).toBe(true);
    expect(
      exercises.some((exercise) =>
        /alvo \d+ s|45 s/i.test(
          `${exercise.exerciseName} ${exercise.exerciseInstructions}`,
        ),
      ),
    ).toBe(true);
  });

  it("treino em andamento: fila e tela guardadas são válidas e têm feitas/atual/a fazer, descanso e série offline", async () => {
    const fixtures = await import("./mock-student-fixtures");
    const { parseStoredQueue } = await import("./workout-session/workout-session-queue");
    const { parseStoredScreen } = await import(
      "./workout-session/workout-session-controller"
    );
    const queue = fixtures.mockInProgressQueue("aluno-1", today);
    expect(queue?.ops).toHaveLength(1);
    expect(queue?.ops[0]?.kind).toBe("ADD_SET");
    expect(queue?.ops[0]?.state).toBe("pending");
    expect(parseStoredQueue(JSON.stringify(queue)).status).toBe("ok");

    const now = today.getTime();
    const screen = fixtures.mockInProgressScreen(today, now);
    expect(screen).not.toBeNull();
    expect(parseStoredScreen(JSON.stringify(screen))).not.toBeNull();
    expect(screen?.progress.exercises[0]?.doneSets).toBe(2);
    expect(screen?.progress.exercises[0]?.totalSets).toBeGreaterThanOrEqual(3);
    expect(screen?.progress.rest?.nextSetNumber).toBe(3);
    expect(screen?.progress.rest?.endsAtMs).toBeGreaterThan(now);
    expect(screen?.recorded[0]).toHaveLength(2);
    expect(fixtures.mockInProgressScreenText(today, now)).toContain('"version":1');
  });

  it("histórico alimenta Última vez e Primeira vez; progresso tem métricas e PRs (tempo/distância)", async () => {
    const fixtures = await import("./mock-student-fixtures");
    const { lastTimeLine } = await import("./workout-session/workout-session-last-time");
    const sessions = fixtures.mockLastTimeSessions(today);
    expect(sessions).toHaveLength(5);
    const history = fixtures.mockStudentHistory(today);
    expect(
      history.filter((session) => session.totalVolumeKg > 0).length,
    ).toBeGreaterThanOrEqual(4);
    expect(
      history.some((session) =>
        session.exercises.some((exercise) =>
          exercise.sets.some(
            (set) => (set.distanceMeters ?? 0) > 0 && (set.durationSeconds ?? 0) > 0,
          ),
        ),
      ),
    ).toBe(true);
    const workout = fixtures.mockTodayWorkout(today);
    const supino = workout?.workoutTemplateVersion.blocks
      .flatMap((block) => block.exercises)
      .find((exercise) => exercise.exerciseName.startsWith("Supino reto"));
    expect(lastTimeLine(sessions, supino?.sourceExerciseId ?? "", true)).toBe(
      "Última vez: 24 kg × 8",
    );
    const corrida = workout?.workoutTemplateVersion.blocks
      .flatMap((block) => block.exercises)
      .find((exercise) => exercise.exerciseName.startsWith("Corrida"));
    expect(lastTimeLine(sessions, corrida?.sourceExerciseId ?? "", true)).toBe(
      "Primeira vez neste exercício",
    );
    const progress = fixtures.mockStudentProgress(today);
    expect(progress.metrics.length).toBeGreaterThanOrEqual(4);
    expect(progress.personalRecords.map((pr) => pr.kind)).toEqual(
      expect.arrayContaining(["LOAD", "TIME", "DISTANCE"]),
    );
  });

  it("estados: vazio, dia de descanso (REST_DAY) e plano futuro (UPCOMING_ASSIGNMENT)", async () => {
    const fixtures = await import("./mock-student-fixtures");
    const { isStudentHomeResponse } = await import("@/lib/contracts/student-home");
    const empty = fixtures.mockStudentHome("2026-12-31", "empty");
    expect(isStudentHomeResponse(empty)).toBe(true);
    expect(empty.state).toBe("NO_ASSIGNMENT");
    expect(empty.activeAssignment).toBeNull();
    const rest = fixtures.mockStudentHome("2026-12-31", "rest-day");
    expect(isStudentHomeResponse(rest)).toBe(true);
    expect(rest.state).toBe("REST_DAY");
    expect(rest.todayWorkout).toBeNull();
    expect(rest.activeAssignment).not.toBeNull();
    const upcoming = fixtures.mockStudentHome("2026-12-31", "upcoming");
    expect(isStudentHomeResponse(upcoming)).toBe(true);
    expect(upcoming.state).toBe("UPCOMING_ASSIGNMENT");
    expect(upcoming.activeAssignment).toBeNull();
    expect((upcoming.nextAssignment?.startsOn ?? "") > "2026-12-31").toBe(true);
    const upcomingAssignments = fixtures.mockAssignmentsPageFor(1, 20, "upcoming", today);
    expect(upcomingAssignments.items).toHaveLength(1);
    expect(upcomingAssignments.items[0]?.status).toBe("SCHEDULED");
  });
});
