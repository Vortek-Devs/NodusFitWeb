import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getPersonalOverview,
  personalOverviewQueryOptions,
} from "./personal-overview-api";
import {
  DEFAULT_PERSONAL_OVERVIEW_LIMITS,
  personalOverviewLimitsToSearchParams,
  personalOverviewQueryKeys,
} from "./personal-overview-query-keys";

const timestamp = "2026-09-23T12:00:00Z";
const overview = {
  generatedAt: timestamp,
  students: {
    total: 1,
    active: 1,
    inactive: 0,
    withCurrentAssignment: 0,
    withoutCurrentAssignment: 1,
  },
  invites: { pending: 0, used: 0, expired: 0, revoked: 0 },
  exercises: { activeTotal: 2, activeSystem: 2, activeCustom: 0, archivedCustom: 0 },
  workoutTemplates: { total: 0, draft: 0, published: 0, archived: 0 },
  trainingPlans: { total: 0, draft: 0, published: 0, archived: 0 },
  workoutAssignments: { active: 0, scheduled: 0, completed: 0 },
  recentStudents: [],
  pendingInvites: [],
};

afterEach(() => vi.unstubAllGlobals());

describe("personal overview API", () => {
  it("queries the authenticated BFF with the fixed overview limits and forwards cancellation", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(overview));
    vi.stubGlobal("fetch", fetcher);
    const signal = new AbortController().signal;

    await expect(
      getPersonalOverview(DEFAULT_PERSONAL_OVERVIEW_LIMITS, signal),
    ).resolves.toEqual(overview);
    expect(fetcher.mock.calls[0][0]).toBe(
      "/api/backend/v1/personal/overview?recentStudentsLimit=5&pendingInvitesLimit=5",
    );
    expect(fetcher.mock.calls[0][1]).toMatchObject({
      signal,
      credentials: "include",
      cache: "no-store",
    });
    expect(new Headers(fetcher.mock.calls[0][1]?.headers).get("accept")).toBe(
      "application/json",
    );
    expect(
      personalOverviewLimitsToSearchParams(DEFAULT_PERSONAL_OVERVIEW_LIMITS).toString(),
    ).toBe("recentStudentsLimit=5&pendingInvitesLimit=5");
    expect(personalOverviewQueryKeys.detail(DEFAULT_PERSONAL_OVERVIEW_LIMITS)).toEqual([
      "personal-overview",
      DEFAULT_PERSONAL_OVERVIEW_LIMITS,
    ]);
    expect(personalOverviewQueryOptions().queryKey).toEqual([
      "personal-overview",
      DEFAULT_PERSONAL_OVERVIEW_LIMITS,
    ]);
  });

  it.each([
    [0, 1],
    [21, 20],
    [2.5, 5],
    [Number.NaN, 5],
    [-3, 1],
    [5, 5],
    [20, 20],
  ])("normalizes overview limit %s to %i", async (value, expected) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(overview));
    vi.stubGlobal("fetch", fetcher);

    expect(
      personalOverviewLimitsToSearchParams({
        recentStudentsLimit: value,
        pendingInvitesLimit: value,
      }).toString(),
    ).toBe(`recentStudentsLimit=${expected}&pendingInvitesLimit=${expected}`);
    await getPersonalOverview({
      recentStudentsLimit: value,
      pendingInvitesLimit: value,
    });
    expect(fetcher.mock.calls[0][0]).toBe(
      `/api/backend/v1/personal/overview?recentStudentsLimit=${expected}&pendingInvitesLimit=${expected}`,
    );
  });

  it("rejects malformed overview responses through the real fetcher", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ ...overview, students: { total: 1 } }));
    vi.stubGlobal("fetch", fetcher);

    await expect(getPersonalOverview()).rejects.toMatchObject({
      code: "INVALID_API_RESPONSE",
    });
    expect(fetcher).toHaveBeenCalledOnce();
  });
});
