const APRICITY_PROCESS_PREFIX = "apricity";
const MAX_PROCESS_NAME_SEGMENT_LENGTH = 24;

function sanitizeProcessNameSegment(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!normalized) {
    return null;
  }

  return normalized.slice(0, MAX_PROCESS_NAME_SEGMENT_LENGTH);
}

function joinApricityProcessName(...segments: Array<string | null | undefined>): string {
  const sanitizedSegments = segments
    .map((segment) => sanitizeProcessNameSegment(segment))
    .filter((segment): segment is string => Boolean(segment));
  return [APRICITY_PROCESS_PREFIX, ...sanitizedSegments].join("-");
}

function pickWorkspaceTag(workspacePath: string | null | undefined): string | undefined {
  const trimmedPath = workspacePath?.trim();
  if (!trimmedPath) {
    return undefined;
  }

  const parts = trimmedPath.split(/[\\/]+/).filter(Boolean);
  return parts.at(-1) ?? trimmedPath;
}

export function formatApricityMainProcessName(): string {
  return joinApricityProcessName("main");
}

export function formatApricityGpuProcessName(): string {
  return joinApricityProcessName("gpu");
}

export function formatApricityHostProcessName(label?: string): string {
  return joinApricityProcessName("host", label);
}

export function formatApricityRendererProcessName(windowTitle?: string): string {
  const normalizedTitle = windowTitle?.trim();
  if (!normalizedTitle || normalizedTitle === "Apricity") {
    return joinApricityProcessName("renderer", "main");
  }

  if (normalizedTitle === "Resource Manager") {
    return joinApricityProcessName("renderer", "resource-manager");
  }

  const remoteWindowPrefix = "Apricity - ";
  if (normalizedTitle.startsWith(remoteWindowPrefix)) {
    return joinApricityProcessName(
      "renderer",
      "remote",
      normalizedTitle.slice(remoteWindowPrefix.length),
    );
  }

  return joinApricityProcessName("renderer", normalizedTitle);
}

export function formatApricityAgentProcessName(provider: string, workspacePath?: string): string {
  return joinApricityProcessName("agent", provider, pickWorkspaceTag(workspacePath));
}

export function formatApricityUtilityProcessName(name?: string, type = "utility"): string {
  return joinApricityProcessName(type, name);
}
