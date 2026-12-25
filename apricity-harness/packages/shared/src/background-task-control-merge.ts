import type { ApricityBackgroundTaskControlItem } from "./background-task-controls.js";

export function mergeApricityBackgroundTaskControlItems(
  current: readonly ApricityBackgroundTaskControlItem[],
  updates: readonly ApricityBackgroundTaskControlItem[],
): ApricityBackgroundTaskControlItem[] {
  const jobsById = new Map(current.map((job) => [job.jobId, job] as const));
  for (const job of updates) {
    jobsById.set(job.jobId, job);
  }
  return Array.from(jobsById.values());
}
