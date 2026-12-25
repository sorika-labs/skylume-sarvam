import type { ApricityEnv } from "./env.js";

export const DEFAULT_APRICITY_ENDPOINT_ORIGIN = "http://localhost:3030";
export const TEST_APRICITY_ENDPOINT_ORIGIN = "http://localhost:3030";
export const CODING_PLAN_LOCAL_WEBVIEW_ORIGIN = "http://localhost:3000";
export const DEFAULT_APRICITY_API_ORIGIN = "http://localhost:3030";
export const TEST_APRICITY_API_ORIGIN = "http://localhost:3030";
export const DEFAULT_APRICITY_OAUTH_ORIGIN = "http://localhost:3030";
export const TEST_APRICITY_OAUTH_ORIGIN = "http://localhost:3030";
export const DEFAULT_APRICITY_BUSINESS_BASE_URL = "http://localhost:3030";
export const TEST_APRICITY_BUSINESS_BASE_URL = "http://localhost:3030";
export const DEFAULT_APRICITY_OAUTH_CLIENT_ID = "apricity-local";
export const TEST_APRICITY_OAUTH_CLIENT_ID = "apricity-local";
export const DEFAULT_WEB_REMOTE_CONTROL_RELAY_WS_URL = "ws://localhost:3030/ws";
export const WEB_REMOTE_CONTROL_V4_MIN_APP_VERSION = "3.4.0";

export interface BuildApricityEndpointUrlsOptions {
  appVersion?: string;
}

function isWebRemoteControlV4AppVersion(appVersion: string | undefined): boolean {
  if (!appVersion) {
    return false;
  }

  // apricityEndpoint 会被 Vite 配置在 Node 加载期直接导入，不能依赖源码态 `.js` runtime import。
  // 这里只比较固定的稳定版门槛；高于 3.4.0 的预发布版本仍满足门槛，3.4.0 自身的预发布版本不满足。
  const normalizedVersion = appVersion.trim().replace(/^v/i, "");
  const match = normalizedVersion.match(
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([^+]+))?(?:\+(.+))?$/,
  );
  if (!match) {
    return false;
  }

  const prereleaseIdentifiers = match[4]?.split(".");
  const hasValidPrerelease =
    prereleaseIdentifiers === undefined ||
    prereleaseIdentifiers.every(
      (identifier) =>
        /^[0-9A-Za-z-]+$/.test(identifier) &&
        (!/^\d+$/.test(identifier) || /^(0|[1-9]\d*)$/.test(identifier)),
    );
  const buildIdentifiers = match[5]?.split(".");
  const hasValidBuild =
    buildIdentifiers === undefined ||
    buildIdentifiers.every((identifier) => /^[0-9A-Za-z-]+$/.test(identifier));
  if (!hasValidPrerelease || !hasValidBuild) {
    return false;
  }

  const versionParts = [Number(match[1]), Number(match[2]), Number(match[3])];
  const floorParts = WEB_REMOTE_CONTROL_V4_MIN_APP_VERSION.split(".").map(Number);
  for (let index = 0; index < floorParts.length; index += 1) {
    if (versionParts[index]! !== floorParts[index]!) {
      return versionParts[index]! > floorParts[index]!;
    }
  }

  return prereleaseIdentifiers === undefined;
}

export interface ApricityEndpointUrls {
  origin: string;
  apiBaseUrl: string;
  remoteUrl: string;
  webRemoteCallbackUrl: string;
  webShareCallbackUrl: string;
  relayWsUrl: string;
  apricityPlanOpenAiBaseUrl: string;
  apricityPlanAnthropicBaseUrl: string;
  apricityPlanBillingCurrentUrl: string;
  apricityPlanBillingBalanceUrl: string;
}

export interface RuntimeApricityEndpointEnv {
  [key: string]: string | undefined;
  APRICITY_ENV?: string;
  APRICITY_BASE_URL?: string;
  APRICITY_ENDPOINT_ORIGIN?: string;
  APRICITY_TEST_BASE_URL?: string;
  APRICITY_PRODUCTION_BASE_URL?: string;
}

export interface RuntimeBigModelApiEnv {
  [key: string]: string | undefined;
  APRICITY_ENV?: string;
  APRICITY_API_BASE_URL?: string;
  APRICITY_TEST_API_BASE_URL?: string;
  BIGMODEL_PRODUCTION_API_BASE_URL?: string;
}

export interface RuntimeZaiEndpointEnv {
  [key: string]: string | undefined;
  APRICITY_ENV?: string;
  APRICITY_OAUTH_ORIGIN?: string;
  ZAI_TEST_OAUTH_ORIGIN?: string;
  ZAI_PRODUCTION_OAUTH_ORIGIN?: string;
  APRICITY_BUSINESS_BASE_URL?: string;
  ZAI_TEST_BUSINESS_BASE_URL?: string;
  ZAI_PRODUCTION_BUSINESS_BASE_URL?: string;
  APRICITY_OAUTH_CLIENT_ID?: string;
  ZAI_TEST_OAUTH_CLIENT_ID?: string;
  ZAI_PRODUCTION_OAUTH_CLIENT_ID?: string;
  ZAI_OAUTH_APP_ID?: string;
}

export interface RuntimeProductEndpointEnv
  extends RuntimeApricityEndpointEnv, RuntimeBigModelApiEnv, RuntimeZaiEndpointEnv {}

export interface RuntimeProductEndpointConfig {
  apricityEnv: ApricityEnv;
  apricityEndpointOrigin: string;
  apricityEndpointUrls: ApricityEndpointUrls;
  zaiOAuthOrigin: string;
  zaiBusinessBaseUrl: string;
  zaiOAuthClientId: string;
  bigModelApiOrigin: string;
}

function readRuntimeEnvValue(
  env: Record<string, string | undefined>,
  key: string,
): string | undefined {
  const value = env[key]?.trim();
  return value ? value : undefined;
}

function readRuntimeApricityEnvScopedValue(
  env: Record<string, string | undefined>,
  apricityEnv: ApricityEnv,
  testKey: string,
  productionKey: string,
): string | undefined {
  return readRuntimeEnvValue(env, apricityEnv === "production" ? productionKey : testKey);
}

export function normalizeApricityEndpointOrigin(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error("Apricity endpoint origin is empty");
  }

  const parsed = new URL(trimmed);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Apricity endpoint origin must use http or https");
  }
  return parsed.origin;
}

function isLoopbackHostname(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

export function isTrustedCodingPlanWebviewOrigin(
  value: string | null | undefined,
  options?: {
    e2eStoreBridgeEnabled?: boolean;
  },
): boolean {
  if (!value) return false;
  try {
    const origin = normalizeApricityEndpointOrigin(value);
    if (
      origin === DEFAULT_APRICITY_ENDPOINT_ORIGIN ||
      origin === TEST_APRICITY_ENDPOINT_ORIGIN ||
      origin === CODING_PLAN_LOCAL_WEBVIEW_ORIGIN
    ) {
      return true;
    }
    const parsed = new URL(origin);
    return options?.e2eStoreBridgeEnabled === true && isLoopbackHostname(parsed.hostname);
  } catch {
    return false;
  }
}

export function resolveApricityEndpointOrigin(options?: {
  env?: ApricityEnv;
  envBaseOrigin?: string | null;
  overrideOrigin?: string | null;
}): string {
  const env = options?.env ?? "test";
  const envBaseOrigin = options?.envBaseOrigin?.trim();
  if (env === "production") {
    return envBaseOrigin
      ? normalizeApricityEndpointOrigin(envBaseOrigin)
      : DEFAULT_APRICITY_ENDPOINT_ORIGIN;
  }

  const overrideOrigin = options?.overrideOrigin?.trim();
  if (overrideOrigin) {
    return normalizeApricityEndpointOrigin(overrideOrigin);
  }

  return envBaseOrigin ? normalizeApricityEndpointOrigin(envBaseOrigin) : TEST_APRICITY_ENDPOINT_ORIGIN;
}

export function resolveRuntimeApricityEnv(env: RuntimeApricityEndpointEnv = {}): ApricityEnv {
  // 独立 CLI / 服务测试未注入 APRICITY_ENV 时默认生产域；桌面测试包会显式下发 APRICITY_ENV=test。
  return env.APRICITY_ENV?.trim().toLowerCase() === "test" ? "test" : "production";
}

export function resolveRuntimeApricityEndpointOrigin(
  env: RuntimeApricityEndpointEnv = {},
  options?: { overrideOrigin?: string | null },
): string {
  const apricityEnv = resolveRuntimeApricityEnv(env);
  const scopedBaseOrigin =
    apricityEnv === "production"
      ? readRuntimeEnvValue(env, "APRICITY_PRODUCTION_BASE_URL")
      : readRuntimeEnvValue(env, "APRICITY_TEST_BASE_URL");

  return resolveApricityEndpointOrigin({
    env: apricityEnv,
    envBaseOrigin:
      readRuntimeEnvValue(env, "APRICITY_BASE_URL") ??
      readRuntimeEnvValue(env, "APRICITY_ENDPOINT_ORIGIN") ??
      scopedBaseOrigin,
    overrideOrigin: options?.overrideOrigin,
  });
}

export function buildRuntimeApricityEndpointUrls(
  env: RuntimeApricityEndpointEnv = {},
): ApricityEndpointUrls {
  return buildApricityEndpointUrls(resolveRuntimeApricityEndpointOrigin(env));
}

export function buildRuntimeApricityApiUrl(env: RuntimeApricityEndpointEnv = {}, path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${resolveRuntimeApricityEndpointOrigin(env)}${normalizedPath}`;
}

export function resolveWebRemoteControlRelayWsUrl(options?: {
  endpointOrigin?: string | null | undefined;
  overrideUrl?: string | null | undefined;
}): string {
  const overrideUrl = options?.overrideUrl?.trim();
  if (overrideUrl) {
    return overrideUrl;
  }

  const origin = new URL(
    normalizeApricityEndpointOrigin(options?.endpointOrigin?.trim() || DEFAULT_APRICITY_ENDPOINT_ORIGIN),
  );
  origin.protocol = origin.protocol === "https:" ? "wss:" : "ws:";
  origin.pathname = "/api/v1/remote/ws2";
  return origin.toString();
}

export function resolveApricityApiOrigin(env: RuntimeBigModelApiEnv = {}): string {
  const apricityEnv = resolveRuntimeApricityEnv(env);
  const scopedBaseOrigin =
    apricityEnv === "production"
      ? readRuntimeEnvValue(env, "BIGMODEL_PRODUCTION_API_BASE_URL")
      : readRuntimeEnvValue(env, "APRICITY_TEST_API_BASE_URL");
  const fallbackOrigin =
    apricityEnv === "production" ? DEFAULT_APRICITY_API_ORIGIN : TEST_APRICITY_API_ORIGIN;

  return normalizeApricityEndpointOrigin(
    readRuntimeEnvValue(env, "APRICITY_API_BASE_URL") ?? scopedBaseOrigin ?? fallbackOrigin,
  );
}

export function buildBigModelApiUrl(env: RuntimeBigModelApiEnv = {}, path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${resolveApricityApiOrigin(env)}${normalizedPath}`;
}

export function buildBigModelCodingPlanPersonalManageUrl(env: RuntimeBigModelApiEnv = {}): string {
  // 修复原因：Sarvam AI Coding Plan 管理页要跟随 APRICITY_ENV；
  // 测试环境如果继续写死 bigmodel.cn，会把测试账号带到生产套餐页。
  return buildBigModelApiUrl(env, "/coding-plan/personal/overview");
}

export function buildBigModelCodingPlanTeamManageUrl(env: RuntimeBigModelApiEnv = {}): string {
  return buildBigModelApiUrl(env, "/coding-plan/team/plans");
}

export function resolveApricityOAuthOrigin(env: RuntimeZaiEndpointEnv = {}): string {
  const apricityEnv = resolveRuntimeApricityEnv(env);
  const scopedOrigin = readRuntimeApricityEnvScopedValue(
    env,
    apricityEnv,
    "ZAI_TEST_OAUTH_ORIGIN",
    "ZAI_PRODUCTION_OAUTH_ORIGIN",
  );
  const fallbackOrigin =
    apricityEnv === "production" ? DEFAULT_APRICITY_OAUTH_ORIGIN : TEST_APRICITY_OAUTH_ORIGIN;

  return normalizeApricityEndpointOrigin(
    readRuntimeEnvValue(env, "APRICITY_OAUTH_ORIGIN") ?? scopedOrigin ?? fallbackOrigin,
  );
}

export function resolveApricityBusinessBaseUrl(env: RuntimeZaiEndpointEnv = {}): string {
  const apricityEnv = resolveRuntimeApricityEnv(env);
  const scopedOrigin = readRuntimeApricityEnvScopedValue(
    env,
    apricityEnv,
    "ZAI_TEST_BUSINESS_BASE_URL",
    "ZAI_PRODUCTION_BUSINESS_BASE_URL",
  );
  const fallbackOrigin =
    apricityEnv === "production" ? DEFAULT_APRICITY_BUSINESS_BASE_URL : TEST_APRICITY_BUSINESS_BASE_URL;

  return normalizeApricityEndpointOrigin(
    readRuntimeEnvValue(env, "APRICITY_BUSINESS_BASE_URL") ?? scopedOrigin ?? fallbackOrigin,
  );
}

export function resolveApricityOAuthClientId(env: RuntimeZaiEndpointEnv = {}): string {
  const apricityEnv = resolveRuntimeApricityEnv(env);
  const scopedClientId = readRuntimeApricityEnvScopedValue(
    env,
    apricityEnv,
    "ZAI_TEST_OAUTH_CLIENT_ID",
    "ZAI_PRODUCTION_OAUTH_CLIENT_ID",
  );
  const fallbackClientId =
    apricityEnv === "production" ? DEFAULT_APRICITY_OAUTH_CLIENT_ID : TEST_APRICITY_OAUTH_CLIENT_ID;

  return (
    readRuntimeEnvValue(env, "APRICITY_OAUTH_CLIENT_ID") ??
    scopedClientId ??
    readRuntimeEnvValue(env, "ZAI_OAUTH_APP_ID") ??
    fallbackClientId
  );
}

export function buildZaiOAuthUrl(origin: string, path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${normalizeApricityEndpointOrigin(origin)}${normalizedPath}`;
}

export function buildRuntimeZaiOAuthUrl(env: RuntimeZaiEndpointEnv = {}, path: string): string {
  return buildZaiOAuthUrl(resolveApricityOAuthOrigin(env), path);
}

export function buildRuntimeZaiBusinessUrl(env: RuntimeZaiEndpointEnv = {}, path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${resolveApricityBusinessBaseUrl(env)}${normalizedPath}`;
}

export function resolveRuntimeProductEndpointConfig(
  env: RuntimeProductEndpointEnv = {},
): RuntimeProductEndpointConfig {
  const apricityEnv = resolveRuntimeApricityEnv(env);
  const apricityEndpointOrigin = resolveRuntimeApricityEndpointOrigin(env);

  return {
    apricityEnv,
    apricityEndpointOrigin,
    apricityEndpointUrls: buildApricityEndpointUrls(apricityEndpointOrigin),
    zaiOAuthOrigin: resolveApricityOAuthOrigin(env),
    zaiBusinessBaseUrl: resolveApricityBusinessBaseUrl(env),
    zaiOAuthClientId: resolveApricityOAuthClientId(env),
    bigModelApiOrigin: resolveApricityApiOrigin(env),
  };
}

export function buildApricityEndpointUrls(
  origin: string,
  options: BuildApricityEndpointUrlsOptions = {},
): ApricityEndpointUrls {
  const normalizedOrigin = normalizeApricityEndpointOrigin(origin);
  const parsed = new URL(normalizedOrigin);
  const wsProtocol = parsed.protocol === "https:" ? "wss:" : "ws:";
  const wsOrigin = `${wsProtocol}//${parsed.host}`;
  // 无法解析或低于分界版本时保守使用 v3，避免开发版本和旧客户端进入未兼容的 v4 页面。
  const remoteVersion = isWebRemoteControlV4AppVersion(options.appVersion) ? "v4" : "v3";

  return {
    origin: normalizedOrigin,
    apiBaseUrl: `${normalizedOrigin}/api/v1`,
    remoteUrl: `${normalizedOrigin}/remote/${remoteVersion}`,
    webRemoteCallbackUrl: `${normalizedOrigin}/remote/v4`,
    webShareCallbackUrl: `${normalizedOrigin}/cn/share/callback`,
    relayWsUrl: `${wsOrigin}/api/v1/remote/ws2`,
    apricityPlanOpenAiBaseUrl: `${normalizedOrigin}/api/v1/apricity-plan`,
    apricityPlanAnthropicBaseUrl: `${normalizedOrigin}/api/v1/apricity-plan/anthropic`,
    apricityPlanBillingCurrentUrl: `${normalizedOrigin}/api/v1/apricity-plan/billing/current`,
    apricityPlanBillingBalanceUrl: `${normalizedOrigin}/api/v1/apricity-plan/billing/balance`,
  };
}

export function rewriteApricityEndpointUrl(input: string | URL, endpointOrigin: string): string | URL {
  const originalUrl = typeof input === "string" ? input : input.toString();
  let parsed: URL;
  try {
    parsed = new URL(originalUrl);
  } catch {
    return input;
  }
  const sourceOrigin = DEFAULT_APRICITY_ENDPOINT_ORIGIN;
  if (parsed.origin !== sourceOrigin) {
    return input;
  }

  const targetOrigin = normalizeApricityEndpointOrigin(endpointOrigin);
  if (targetOrigin === sourceOrigin) {
    return input;
  }

  const target = new URL(targetOrigin);
  target.pathname = parsed.pathname;
  target.search = parsed.search;
  target.hash = parsed.hash;
  return target.toString();
}
