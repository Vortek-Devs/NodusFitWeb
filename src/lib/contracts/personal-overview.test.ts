import { describe, expect, it } from "vitest";
import { isPersonalOverviewResponse } from "./personal-overview";

const studentId = "11111111-1111-4111-8111-111111111111";
const inviteId = "21111111-2111-4111-8111-211111111111";
const timestamp = "2026-09-23T12:00:00Z";

const overview = {
  generatedAt: timestamp,
  students: {
    total: 6,
    active: 4,
    inactive: 2,
    withCurrentAssignment: 3,
    withoutCurrentAssignment: 1,
  },
  invites: { pending: 2, used: 1, expired: 1, revoked: 0 },
  exercises: { activeTotal: 12, activeSystem: 10, activeCustom: 2, archivedCustom: 1 },
  workoutTemplates: { total: 3, draft: 1, published: 2, archived: 0 },
  trainingPlans: { total: 2, draft: 0, published: 2, archived: 0 },
  workoutAssignments: { active: 3, scheduled: 1, completed: 4 },
  recentStudents: [
    {
      id: studentId,
      name: "Marina Lopes",
      email: "marina@example.test",
      status: "ACTIVE",
      linkedAt: timestamp,
    },
  ],
  pendingInvites: [
    {
      id: inviteId,
      email: "convite@example.test",
      createdAt: timestamp,
      expiresAt: "2026-09-30T12:00:00Z",
    },
  ],
};

describe("personal overview contract", () => {
  it("accepts a canonical overview response", () => {
    expect(isPersonalOverviewResponse(overview)).toBe(true);
    expect(
      isPersonalOverviewResponse({ ...overview, recentStudents: [], pendingInvites: [] }),
    ).toBe(true);
  });

  it("rejects missing, malformed or non-finite summaries", () => {
    for (const invalid of [
      null,
      [],
      "overview",
      { ...overview, generatedAt: "yesterday" },
      { ...overview, students: null },
      { ...overview, students: { ...overview.students, total: -1 } },
      { ...overview, students: { ...overview.students, active: 1.5 } },
      {
        ...overview,
        students: { ...overview.students, inactive: Number.MAX_SAFE_INTEGER + 1 },
      },
      { ...overview, invites: { ...overview.invites, pending: "2" } },
      { ...overview, invites: { pending: 0, used: 0, expired: 0 } },
      { ...overview, exercises: { ...overview.exercises, activeTotal: Number.NaN } },
      { ...overview, workoutTemplates: { total: 1, draft: 1, published: 0 } },
      { ...overview, trainingPlans: { ...overview.trainingPlans, archived: Infinity } },
      { ...overview, workoutAssignments: null },
    ]) {
      expect(isPersonalOverviewResponse(invalid)).toBe(false);
    }
  });

  it("rejects malformed recent students and pending invites", () => {
    const student = overview.recentStudents[0];
    const invite = overview.pendingInvites[0];
    for (const invalid of [
      { ...overview, recentStudents: "not-an-array" },
      { ...overview, recentStudents: [{ ...student, id: "invalid" }] },
      { ...overview, recentStudents: [{ ...student, status: "WAITING" }] },
      { ...overview, recentStudents: [{ ...student, linkedAt: "2026-02-30T12:00:00Z" }] },
      { ...overview, recentStudents: [{ ...student, name: 123 }] },
      { ...overview, pendingInvites: "not-an-array" },
      { ...overview, pendingInvites: [{ ...invite, id: "not-a-uuid" }] },
      { ...overview, pendingInvites: [{ ...invite, email: "" }] },
      { ...overview, pendingInvites: [{ ...invite, expiresAt: "tomorrow" }] },
      {
        ...overview,
        recentStudents: Array.from({ length: 21 }, (_, index) => ({
          ...student,
          id: `11111111-1111-4111-8111-11111111${String(index).padStart(4, "0")}`,
        })),
      },
      {
        ...overview,
        pendingInvites: Array.from({ length: 21 }, (_, index) => ({
          ...invite,
          id: `21111111-2111-4111-8111-21111111${String(index).padStart(4, "0")}`,
        })),
      },
    ]) {
      expect(isPersonalOverviewResponse(invalid)).toBe(false);
    }
  });
});
