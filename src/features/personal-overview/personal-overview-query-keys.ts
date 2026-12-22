export interface PersonalOverviewLimits {
  recentStudentsLimit: number;
  pendingInvitesLimit: number;
}

export const DEFAULT_PERSONAL_OVERVIEW_LIMITS: PersonalOverviewLimits = {
  recentStudentsLimit: 5,
  pendingInvitesLimit: 5,
};

export function personalOverviewLimitsToSearchParams(
  limits: PersonalOverviewLimits,
): URLSearchParams {
  return new URLSearchParams({
    recentStudentsLimit: String(limits.recentStudentsLimit),
    pendingInvitesLimit: String(limits.pendingInvitesLimit),
  });
}

export const personalOverviewQueryKeys = {
  all: ["personal-overview"] as const,
  detail: (limits: PersonalOverviewLimits) => ["personal-overview", limits] as const,
};
