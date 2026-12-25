import type { IUsageStatsService } from "./usageStats.js";

/** Local-mode usage-stats service. Coding-plan quota and vendor usage tracking are disabled. */
export function createUsageStatsService(_dependencies: any): IUsageStatsService {
  return {
    getCodingPlanCredits: async () => ({}) as any,
    getAppUsageSnapshot: async () => ({}) as any,
    getCodingPlanUsageSnapshot: async () => ({}) as any,
    getCodingPlanRegularTps: async () => undefined,
    getCodingPlanResetStatus: async () =>
      ({
        availableFiveHourResets: [],
        availableWeekResets: [],
        latestFiveHourResetHistory: null,
        latestWeekResetHistory: null,
        hasUnreadHistory: false,
      }) as any,
    requestCodingPlanResetOpportunity: async () => ({ granted: false, nextTryAt: null }) as any,
    useCodingPlanReset: async () => ({ used: true }) as any,
    markCodingPlanResetHistoryRead: async () => {},
    getSnapshot: async () => ({}) as any,
    getEntitlementSnapshot: async () => ({}) as any,
  };
}
