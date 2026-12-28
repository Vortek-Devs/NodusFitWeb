import { describe, expect, it } from "vitest";
import {
  makeAssignmentSummary,
  makeHomeResponse,
  makePrescription,
} from "@/test/student-fixtures";
import {
  formatPrescription,
  formatStudentDate,
  formatTodayLabel,
  getStudentPlanPresentation,
  isoWeekdayFromCalendarDate,
  weekdayName,
} from "./student-home-presentation";

describe("student-home-presentation", () => {
  it("formata datas civis sem deslocar por UTC", () => {
    expect(formatStudentDate("2026-12-29")).toBe("29/12/2026");
    expect(isoWeekdayFromCalendarDate("2026-12-29")).toBe(2);
    expect(weekdayName(2)).toBe("Terça");
    expect(formatTodayLabel("2026-12-29", 2)).toBe("Terça, 29/12");
    expect(formatTodayLabel("2027-01-04")).toBe("Segunda, 04/01");
  });

  it("formata a prescrição como no App", () => {
    expect(formatPrescription(makePrescription())).toBe(
      "4 séries · 10 reps · 80 kg · 60s descanso",
    );
    expect(
      formatPrescription(
        makePrescription({
          sets: 3,
          repsMin: 12,
          repsMax: 15,
          suggestedLoadKg: null,
          restSeconds: 45,
        }),
      ),
    ).toBe("3 séries · 12–15 reps · carga livre · 45s descanso");
  });

  describe("plano SCHEDULED na API: etiqueta segue o estado decidido pela API", () => {
    it("um dia antes do início (UPCOMING_ASSIGNMENT): Agendado / Começa em", () => {
      const home = makeHomeResponse({
        referenceDate: "2026-12-28",
        weekday: 1,
        state: "UPCOMING_ASSIGNMENT",
        activeAssignment: null,
        todayWorkout: null,
        nextAssignment: makeAssignmentSummary({
          status: "SCHEDULED",
          startsOn: "2026-12-29",
          endsOn: "2027-01-04",
        }),
        weekSchedule: [],
      });
      expect(getStudentPlanPresentation(home)).toEqual({
        tone: "upcoming",
        statusLabel: "Agendado",
        dateText: "Começa em 29/12/2026",
        startsOn: "2026-12-29",
        endsOn: "2027-01-04",
      });
    });

    it.each([
      ["no dia do início", "2026-12-29", 2, "WORKOUT_AVAILABLE"],
      ["um dia depois do início", "2026-12-30", 3, "REST_DAY"],
      ["no último dia (endsOn)", "2027-01-04", 1, "WORKOUT_AVAILABLE"],
    ])("%s: dentro da vigência é Ativo / Desde mesmo com status SCHEDULED", (_label, referenceDate, weekday, state) => {
      const home = makeHomeResponse({
        referenceDate,
        weekday,
        state: state as "WORKOUT_AVAILABLE" | "REST_DAY",
        activeAssignment: makeAssignmentSummary({
          status: "SCHEDULED",
          startsOn: "2026-12-29",
          endsOn: "2027-01-04",
        }),
        todayWorkout:
          state === "WORKOUT_AVAILABLE" ? makeHomeResponse().todayWorkout : null,
      });
      expect(getStudentPlanPresentation(home)).toMatchObject({
        tone: "current",
        statusLabel: "Ativo",
        dateText: "Desde 29/12/2026",
        endsOn: "2027-01-04",
      });
    });

    it("após o fim (NO_ASSIGNMENT): não há plano para apresentar", () => {
      const home = makeHomeResponse({
        referenceDate: "2027-01-05",
        weekday: 2,
        state: "NO_ASSIGNMENT",
        activeAssignment: null,
        todayWorkout: null,
        nextAssignment: null,
        weekSchedule: [],
      });
      expect(getStudentPlanPresentation(home)).toBeNull();
    });

    it("após o fim com outro plano futuro: o próximo aparece como Agendado", () => {
      const home = makeHomeResponse({
        referenceDate: "2027-01-05",
        weekday: 2,
        state: "UPCOMING_ASSIGNMENT",
        activeAssignment: null,
        todayWorkout: null,
        nextAssignment: makeAssignmentSummary({
          assignmentId: "11111111-1111-4111-8111-111111111112",
          status: "SCHEDULED",
          startsOn: "2027-01-06",
          endsOn: null,
        }),
        weekSchedule: [],
      });
      expect(getStudentPlanPresentation(home)).toMatchObject({
        tone: "upcoming",
        statusLabel: "Agendado",
        dateText: "Começa em 06/01/2027",
      });
    });
  });
});
