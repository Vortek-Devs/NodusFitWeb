import { queryOptions } from "@tanstack/react-query";
import { nodusApiRequest } from "@/lib/api/nodus-api-client";
import {
  isPersonalOverviewResponse,
  type PersonalOverviewResponse,
} from "@/lib/contracts/personal-overview";
import {
  DEFAULT_PERSONAL_OVERVIEW_LIMITS,
  type PersonalOverviewLimits,
  personalOverviewLimitsToSearchParams,
  personalOverviewQueryKeys,
} from "./personal-overview-query-keys";

export function getPersonalOverview(
  limits: PersonalOverviewLimits = DEFAULT_PERSONAL_OVERVIEW_LIMITS,
  signal?: AbortSignal,
): Promise<PersonalOverviewResponse> {
  const query = personalOverviewLimitsToSearchParams(limits).toString();
  return nodusApiRequest(`v1/personal/overview?${query}`, isPersonalOverviewResponse, {
    signal,
  });
}

export function personalOverviewQueryOptions(
  limits: PersonalOverviewLimits = DEFAULT_PERSONAL_OVERVIEW_LIMITS,
) {
  return queryOptions({
    queryKey: personalOverviewQueryKeys.detail(limits),
    queryFn: ({ signal }) => getPersonalOverview(limits, signal),
  });
}
