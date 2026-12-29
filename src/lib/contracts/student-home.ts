import { isCalendarDate, isRecord, isUuid } from "./students";
import {
  type AssignmentBlockSnapshot,
  isAssignmentBlockSnapshot,
  isWorkoutAssignmentStatus,
  type WorkoutAssignmentStatus,
} from "./training";

/** Estados retornados por GET /api/v1/app/student/home (NodusAPI). */
export type StudentHomeState =
  | "WORKOUT_AVAILABLE"
  | "REST_DAY"
  | "UPCOMING_ASSIGNMENT"
  | "NO_ASSIGNMENT";

export interface StudentAssignmentSummary {
  assignmentId: string;
  status: WorkoutAssignmentStatus;
  startsOn: string;
  endsOn: string | null;
  version: number;
  planVersionId: string;
  planVersionNumber: number;
  planName: string;
}

export interface StudentTodayWorkoutSummary {
  planWorkoutId: string;
  weekday: number;
  label: string | null;
  templateVersionId: string;
  versionNumber: number;
  name: string;
  notes: string | null;
  blocks: AssignmentBlockSnapshot[];
}

export interface StudentWeekScheduleItem {
  planWorkoutId: string;
  position: number;
  weekday: number;
  label: string | null;
  templateVersionId: string;
  workoutName: string;
  exerciseCount: number;
}

export interface StudentHomeResponse {
  referenceDate: string;
  weekday: number;
  state: StudentHomeState;
  activeAssignment: StudentAssignmentSummary | null;
  todayWorkout: StudentTodayWorkoutSummary | null;
  nextAssignment: StudentAssignmentSummary | null;
  weekSchedule: StudentWeekScheduleItem[];
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isWeekday(value: unknown): value is number {
  return isPositiveInteger(value) && value <= 7;
}

function isNonEmptyText(value: unknown, maxLength = 500): value is string {
  return (
    typeof value === "string" && value.trim().length > 0 && value.length <= maxLength
  );
}

function isNullableText(value: unknown, maxLength = 2_000): value is string | null {
  return value === null || (typeof value === "string" && value.length <= maxLength);
}

function isAssignmentWindow(startsOn: unknown, endsOn: unknown): boolean {
  return (
    isCalendarDate(startsOn) &&
    startsOn !== "0001-01-01" &&
    (endsOn === null || (isCalendarDate(endsOn) && endsOn >= startsOn))
  );
}

export function isStudentHomeState(value: unknown): value is StudentHomeState {
  return (
    value === "WORKOUT_AVAILABLE" ||
    value === "REST_DAY" ||
    value === "UPCOMING_ASSIGNMENT" ||
    value === "NO_ASSIGNMENT"
  );
}

export function isStudentAssignmentSummary(
  value: unknown,
): value is StudentAssignmentSummary {
  return (
    isRecord(value) &&
    isUuid(value.assignmentId) &&
    isWorkoutAssignmentStatus(value.status) &&
    isAssignmentWindow(value.startsOn, value.endsOn) &&
    isPositiveInteger(value.version) &&
    isUuid(value.planVersionId) &&
    isPositiveInteger(value.planVersionNumber) &&
    isNonEmptyText(value.planName, 120)
  );
}

export function isStudentTodayWorkoutSummary(
  value: unknown,
): value is StudentTodayWorkoutSummary {
  return (
    isRecord(value) &&
    isUuid(value.planWorkoutId) &&
    isWeekday(value.weekday) &&
    isNullableText(value.label, 120) &&
    isUuid(value.templateVersionId) &&
    isPositiveInteger(value.versionNumber) &&
    isNonEmptyText(value.name, 120) &&
    isNullableText(value.notes, 2_000) &&
    Array.isArray(value.blocks) &&
    value.blocks.every(isAssignmentBlockSnapshot)
  );
}

export function isStudentWeekScheduleItem(
  value: unknown,
): value is StudentWeekScheduleItem {
  return (
    isRecord(value) &&
    isUuid(value.planWorkoutId) &&
    isPositiveInteger(value.position) &&
    isWeekday(value.weekday) &&
    isNullableText(value.label, 120) &&
    isUuid(value.templateVersionId) &&
    isNonEmptyText(value.workoutName, 120) &&
    isNonNegativeInteger(value.exerciseCount)
  );
}

export function isStudentHomeResponse(value: unknown): value is StudentHomeResponse {
  return (
    isRecord(value) &&
    isCalendarDate(value.referenceDate) &&
    isWeekday(value.weekday) &&
    isStudentHomeState(value.state) &&
    (value.activeAssignment === null ||
      isStudentAssignmentSummary(value.activeAssignment)) &&
    (value.todayWorkout === null || isStudentTodayWorkoutSummary(value.todayWorkout)) &&
    (value.nextAssignment === null || isStudentAssignmentSummary(value.nextAssignment)) &&
    Array.isArray(value.weekSchedule) &&
    value.weekSchedule.every(isStudentWeekScheduleItem)
  );
}
