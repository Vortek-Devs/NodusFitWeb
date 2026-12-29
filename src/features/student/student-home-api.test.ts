// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { NodusApiError } from "@/lib/api/nodus-api-client";
import {
  ASSIGNMENT_ID,
  jsonResponse,
  makeAssignmentsPage,
  makeHomeResponse,
  makeMyWorkoutAssignment,
  problemResponse,
  uuidFor,
} from "@/test/student-fixtures";
import {
  classifyStudentTodayError,
  fetchStudentHome,
  findStudentAssignmentById,
  loadStudentToday,
  localCalendarDate,
  StudentAssignmentDetailMissingError,
} from "./student-home-api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("student-home-api", () => {
  it("usa a data local do aparelho em YYYY-MM-DD (não UTC)", () => {
    expect(localCalendarDate(new Date(2026, 11, 29, 23, 59, 59))).toBe("2026-12-29");
    expect(localCalendarDate(new Date(2027, 0, 1, 0, 0, 1))).toBe("2027-01-01");
    expect(localCalendarDate(new Date(2026, 8, 5, 12, 0, 0))).toBe("2026-09-05");
  });

  it("envia ?date= local para v1/app/student/home pelo BFF", async () => {
    const fetcher = vi.fn().mockResolvedValue(jsonResponse(makeHomeResponse()));
    vi.stubGlobal("fetch", fetcher);

    await fetchStudentHome("2026-12-29");

    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe("/api/backend/v1/app/student/home?date=2026-12-29");
    expect(init).toMatchObject({ credentials: "include", cache: "no-store" });
  });

  it("rejeita resposta fora do contrato de student/home", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(jsonResponse({ ...makeHomeResponse(), state: "INVALIDO" })),
    );
    await expect(fetchStudentHome("2026-12-29")).rejects.toMatchObject({
      status: 502,
      code: "INVALID_API_RESPONSE",
    });
  });

  it("percorre as páginas até achar o assignmentId fora da primeira página", async () => {
    const page1Items = Array.from({ length: 20 }, (_, index) =>
      makeMyWorkoutAssignment({ id: uuidFor(index + 1) }),
    );
    const match = makeMyWorkoutAssignment({
      id: ASSIGNMENT_ID,
      planVersion: {
        ...makeMyWorkoutAssignment().planVersion,
        name: "Plano da página 2",
      },
    });
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(makeAssignmentsPage({ items: page1Items, page: 1, total: 25 })),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          makeAssignmentsPage({ items: [match], page: 2, pageSize: 20, total: 25 }),
        ),
      );
    vi.stubGlobal("fetch", fetcher);

    const found = await findStudentAssignmentById(ASSIGNMENT_ID);

    expect(found?.planVersion.name).toBe("Plano da página 2");
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[0][0]).toBe(
      "/api/backend/v1/me/workout-assignments?page=1&pageSize=20&status=ALL&sortBy=STARTS_ON&sortDirection=DESC",
    );
    expect(fetcher.mock.calls[1][0]).toBe(
      "/api/backend/v1/me/workout-assignments?page=2&pageSize=20&status=ALL&sortBy=STARTS_ON&sortDirection=DESC",
    );
  });

  it("para de paginar quando o total já foi percorrido e devolve null", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      jsonResponse(
        makeAssignmentsPage({
          items: Array.from({ length: 20 }, (_, index) =>
            makeMyWorkoutAssignment({ id: uuidFor(index + 1) }),
          ),
          page: 1,
          total: 20,
        }),
      ),
    );
    vi.stubGlobal("fetch", fetcher);

    await expect(findStudentAssignmentById(ASSIGNMENT_ID)).resolves.toBeNull();
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("carrega a decisão do dia pela API e o detalhe pelo mesmo assignmentId", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/v1/app/student/home")) {
        return jsonResponse(makeHomeResponse());
      }
      if (url.includes("page=1")) {
        return jsonResponse(
          makeAssignmentsPage({
            items: [makeMyWorkoutAssignment({ id: uuidFor(1) })],
            total: 21,
          }),
        );
      }
      return jsonResponse(
        makeAssignmentsPage({
          items: [makeMyWorkoutAssignment()],
          page: 2,
          total: 21,
        }),
      );
    });
    vi.stubGlobal("fetch", fetcher);

    const loaded = await loadStudentToday("2026-12-29");

    expect(loaded.kind).toBe("plan");
    if (loaded.kind === "plan") {
      expect(loaded.home.state).toBe("WORKOUT_AVAILABLE");
      expect(loaded.assignment.id).toBe(ASSIGNMENT_ID);
      expect(loaded.assignment.planVersion.name).toBe("Hipertrofia ABC");
    }
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("NO_ASSIGNMENT não busca detalhe", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      jsonResponse(
        makeHomeResponse({
          state: "NO_ASSIGNMENT",
          activeAssignment: null,
          todayWorkout: null,
          nextAssignment: null,
          weekSchedule: [],
        }),
      ),
    );
    vi.stubGlobal("fetch", fetcher);

    const loaded = await loadStudentToday("2026-12-29");

    expect(loaded.kind).toBe("empty");
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("falha com StudentAssignmentDetailMissingError quando a lista não contém o assignmentId", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/v1/app/student/home")) return jsonResponse(makeHomeResponse());
      return jsonResponse(makeAssignmentsPage({ items: [], total: 0 }));
    });
    vi.stubGlobal("fetch", fetcher);

    await expect(loadStudentToday("2026-12-29")).rejects.toBeInstanceOf(
      StudentAssignmentDetailMissingError,
    );
  });

  it("classifica cada erro em um estado próprio", () => {
    const apiError = (status: number, code: string) =>
      new NodusApiError({
        type: "about:blank",
        title: "t",
        status,
        detail: "d",
        instance: "/api",
        code,
      });
    expect(classifyStudentTodayError(apiError(401, "SESSION_REQUIRED"))).toBe(
      "session-expired",
    );
    expect(classifyStudentTodayError(apiError(401, "AUTHENTICATION_REQUIRED"))).toBe(
      "session-expired",
    );
    expect(classifyStudentTodayError(apiError(409, "ONBOARDING_REQUIRED"))).toBe(
      "onboarding",
    );
    expect(classifyStudentTodayError(apiError(409, "STUDENT_PROFILE_REQUIRED"))).toBe(
      "onboarding",
    );
    expect(classifyStudentTodayError(apiError(403, "EMAIL_NOT_VERIFIED"))).toBe(
      "email-unverified",
    );
    expect(classifyStudentTodayError(apiError(403, "ACCOUNT_BANNED"))).toBe("blocked");
    expect(classifyStudentTodayError(apiError(403, "ACCOUNT_INACTIVE"))).toBe("inactive");
    expect(classifyStudentTodayError(apiError(403, "STUDENT_ROLE_REQUIRED"))).toBe(
      "forbidden",
    );
    expect(classifyStudentTodayError(apiError(500, "INTERNAL"))).toBe("unknown");
    expect(classifyStudentTodayError(new TypeError("Failed to fetch"))).toBe("network");
    expect(classifyStudentTodayError(new Error("boom"))).toBe("unknown");
    expect(
      classifyStudentTodayError(
        new NodusApiError({
          type: "about:blank",
          title: "t",
          status: 403,
          detail: "d",
          instance: "/api",
          code: "ACCOUNT_BANNED",
          traceId: "x",
        }),
      ),
    ).toBe("blocked");
    // Sanidade: Problem Details do BFF preserva status HTTP e code.
    expect(problemResponse(403, "EMAIL_NOT_VERIFIED").status).toBe(403);
  });
});
