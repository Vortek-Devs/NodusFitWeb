export interface PersonalOverviewLimits {
  recentStudentsLimit: number;
  pendingInvitesLimit: number;
}

export const DEFAULT_PERSONAL_OVERVIEW_LIMITS: PersonalOverviewLimits = {
  recentStudentsLimit: 5,
  pendingInvitesLimit: 5,
};

function normalizeLimit(value: number): number {
  return Number.isSafeInteger(value) ? Math.min(20, Math.max(1, value)) : 5;
}

export function personalOverviewLimitsToSearchParams(
  limits: PersonalOverviewLimits,
): URLSearchParams {
  return new URLSearchParams({
    recentStudentsLimit: String(normalizeLimit(limits.recentStudentsLimit)),
    pendingInvitesLimit: String(normalizeLimit(limits.pendingInvitesLimit)),
  });
}

export const personalOverviewQueryKeys = {
  all: ["personal-overview"] as const,
  detail: (limits: PersonalOverviewLimits) => ["personal-overview", limits] as const,
};
