import {
  collectVisibleApricityBackgroundTaskControlItems,
  getApricityBackgroundTaskControlItemElapsedMs,
  isActiveApricityBackgroundTaskControlItem,
  parseApricityBackgroundTaskControlItems,
  type ApricityBackgroundTaskControlItem,
  type ApricityBackgroundTaskControlStatus,
} from "./background-task-controls.js";

export type ApricityBackgroundBashJobStatus = ApricityBackgroundTaskControlStatus;
export type ApricityBackgroundBashJob = ApricityBackgroundTaskControlItem & {
  taskKind: "bash";
};

export function parseApricityBackgroundBashJobs(value: unknown): ApricityBackgroundBashJob[] {
  return parseApricityBackgroundTaskControlItems(value).filter(isBackgroundBashJob);
}

export function isActiveApricityBackgroundBashJob(job: ApricityBackgroundBashJob): boolean {
  return isActiveApricityBackgroundTaskControlItem(job);
}

export function getApricityBackgroundBashJobElapsedMs(
  job: ApricityBackgroundBashJob,
  now = Date.now(),
): number {
  return getApricityBackgroundTaskControlItemElapsedMs(job, now);
}

export function collectVisibleApricityBackgroundBashJobs(
  jobs: readonly ApricityBackgroundBashJob[],
  now = Date.now(),
  thresholdMs = 30_000,
): Array<ApricityBackgroundBashJob & { elapsedMs: number }> {
  return collectVisibleApricityBackgroundTaskControlItems(jobs, now, thresholdMs) as Array<
    ApricityBackgroundBashJob & { elapsedMs: number }
  >;
}

function isBackgroundBashJob(job: ApricityBackgroundTaskControlItem): job is ApricityBackgroundBashJob {
  return job.taskKind === "bash";
}
