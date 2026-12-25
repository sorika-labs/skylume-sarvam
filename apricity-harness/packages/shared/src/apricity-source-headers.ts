import { DEFAULT_APRICITY_ENDPOINT_ORIGIN } from "./apricityEndpoint.js";

export const APRICITY_SOURCE_HEADERS = {
  "User-Agent": "Apricity/unknown",
  "HTTP-Referer": DEFAULT_APRICITY_ENDPOINT_ORIGIN,
  "X-Title": "Z Code@electron",
} as const;

export interface BuildApricitySourceHeadersFromContextOptions {
  appVersion?: string;
  arch?: string;
  clientLanguage?: string;
  clientTimezone?: string;
  deviceMid?: string;
  endpointOrigin?: string;
  osVersion?: string;
  platform?: string;
  releaseChannel?: string;
  sourceTitle?: string;
}

export function normalizeApricitySourceHeaderValue(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed || !/^[\x20-\x7e]+$/.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

export function buildApricitySourceHeadersFromContext(
  options: BuildApricitySourceHeadersFromContextOptions = {},
): Record<string, string> {
  const appVersion = normalizeApricitySourceHeaderValue(options.appVersion);
  const arch = normalizeApricitySourceHeaderValue(options.arch);
  const clientLanguage = normalizeApricitySourceHeaderValue(options.clientLanguage) ?? "unknown";
  const clientTimezone = normalizeApricitySourceHeaderValue(options.clientTimezone) ?? "unknown";
  const deviceMid = normalizeApricitySourceHeaderValue(options.deviceMid);
  const endpointOrigin =
    normalizeApricitySourceHeaderValue(options.endpointOrigin) ?? DEFAULT_APRICITY_ENDPOINT_ORIGIN;
  const osVersion = normalizeApricitySourceHeaderValue(options.osVersion);
  const platform = normalizeApricitySourceHeaderValue(options.platform);
  const releaseChannel = normalizeApricitySourceHeaderValue(options.releaseChannel);
  const sourceTitle = normalizeApricitySourceHeaderValue(options.sourceTitle) ?? "electron";

  return {
    ...APRICITY_SOURCE_HEADERS,
    "HTTP-Referer": endpointOrigin,
    "User-Agent": `Apricity/${appVersion ?? "unknown"}`,
    ...(appVersion ? { "X-Apricity-App-Version": appVersion } : {}),
    "X-Title": `Z Code@${sourceTitle}`,
    ...(platform && arch ? { "X-Platform": `${platform}-${arch}` } : {}),
    ...(releaseChannel ? { "X-Release-Channel": releaseChannel } : {}),
    "X-Client-Language": clientLanguage,
    "X-Client-Timezone": clientTimezone,
    ...(platform ? { "X-Os-Category": normalizeOsCategory(platform) } : {}),
    ...(osVersion ? { "X-Os-Version": osVersion } : {}),
    ...(deviceMid ? { "X-Device-Mid": deviceMid } : {}),
  };
}

function normalizeOsCategory(platform: string): string {
  switch (platform) {
    case "darwin":
      return "macos";
    case "win32":
      return "windows";
    default:
      return "linux";
  }
}
