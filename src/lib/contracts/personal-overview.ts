import {
  isRecord,
  isStudentStatus,
  isTimestamp,
  isUuid,
  type StudentListItem,
} from "./students";

export interface PersonalOverviewStudentsSummary {
  total: number;
  active: number;
  inactive: number;
  withCurrentAssignment: number;
  withoutCurrentAssignment: number;
}

export interface PersonalOverviewInvitesSummary {
  pending: number;
  used: number;
  expired: number;
  revoked: number;
}

export interface PersonalOverviewExercisesSummary {
  activeTotal: number;
  activeSystem: number;
  activeCustom: number;
  archivedCustom: number;
}

export interface PersonalOverviewTrainingSummary {
  total: number;
  draft: number;
  published: number;
  archived: number;
}

export interface PersonalOverviewWorkoutAssignmentsSummary {
  active: number;
  scheduled: number;
  completed: number;
}

export interface PersonalOverviewPendingInvite {
  id: string;
  email: string;
  createdAt: string;
  expiresAt: string;
}

export interface PersonalOverviewResponse {
  generatedAt: string;
  students: PersonalOverviewStudentsSummary;
  invites: PersonalOverviewInvitesSummary;
  exercises: PersonalOverviewExercisesSummary;
  workoutTemplates: PersonalOverviewTrainingSummary;
  trainingPlans: PersonalOverviewTrainingSummary;
  workoutAssignments: PersonalOverviewWorkoutAssignmentsSummary;
  recentStudents: StudentListItem[];
  pendingInvites: PersonalOverviewPendingInvite[];
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function hasCounts(value: unknown, keys: readonly string[]): boolean {
  return isRecord(value) && keys.every((key) => isCount(value[key]));
}

const STUDENT_KEYS = [
  "total",
  "active",
  "inactive",
  "withCurrentAssignment",
  "withoutCurrentAssignment",
] as const;
const INVITE_KEYS = ["pending", "used", "expired", "revoked"] as const;
const EXERCISE_KEYS = [
  "activeTotal",
  "activeSystem",
  "activeCustom",
  "archivedCustom",
] as const;
const TRAINING_KEYS = ["total", "draft", "published", "archived"] as const;
const ASSIGNMENT_KEYS = ["active", "scheduled", "completed"] as const;

function isOverviewStudent(value: unknown): value is StudentListItem {
  return (
    isRecord(value) &&
    isUuid(value.id) &&
    typeof value.name === "string" &&
    typeof value.email === "string" &&
    isStudentStatus(value.status) &&
    isTimestamp(value.linkedAt)
  );
}

function isPendingInvite(value: unknown): value is PersonalOverviewPendingInvite {
  return (
    isRecord(value) &&
    isUuid(value.id) &&
    typeof value.email === "string" &&
    value.email.length > 0 &&
    isTimestamp(value.createdAt) &&
    isTimestamp(value.expiresAt)
  );
}

export function isPersonalOverviewResponse(
  value: unknown,
): value is PersonalOverviewResponse {
  return (
    isRecord(value) &&
    isTimestamp(value.generatedAt) &&
    hasCounts(value.students, STUDENT_KEYS) &&
    hasCounts(value.invites, INVITE_KEYS) &&
    hasCounts(value.exercises, EXERCISE_KEYS) &&
    hasCounts(value.workoutTemplates, TRAINING_KEYS) &&
    hasCounts(value.trainingPlans, TRAINING_KEYS) &&
    hasCounts(value.workoutAssignments, ASSIGNMENT_KEYS) &&
    Array.isArray(value.recentStudents) &&
    value.recentStudents.length <= 20 &&
    value.recentStudents.every(isOverviewStudent) &&
    Array.isArray(value.pendingInvites) &&
    value.pendingInvites.length <= 20 &&
    value.pendingInvites.every(isPendingInvite)
  );
}
