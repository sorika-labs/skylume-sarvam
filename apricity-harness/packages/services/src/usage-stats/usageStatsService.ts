import type { IUsageStatsService } from "./usageStats.js";

/** Local-mode usage-stats service. Coding-plan quota and vendor usage tracking are disabled. */
export function createUsageStatsService(_dependencies: any): IUsageStatsService {
  const emptyUsageSnapshot = () =>
    ({
      range: "7d",
      generatedAt: Date.now(),
      summary: {
        totalTokens: 0,
        peakDayTokens: 0,
        longestSessionMs: 0,
        currentStreakDays: 0,
        longestStreakDays: 0,
      },
      heatmap: { weeks: [] },
      dailyModelUsage: [],
      daily: [],
      models: [],
    }) as any;

  return {
    getCodingPlanCredits: async () => ({ packs: [], totalRemaining: 0 }) as any,
    getAppUsageSnapshot: async (req) => ({ ...emptyUsageSnapshot(), range: req?.range ?? "7d" }),
    getCodingPlanUsageSnapshot: async () => null as any,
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
    getSnapshot: async () => emptyUsageSnapshot(),
    getEntitlementSnapshot: async () => ({}) as any,
  };
}
