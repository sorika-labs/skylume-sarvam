import { createHash } from "node:crypto";
import { join } from "node:path";

export function resolveApricityBuiltinClientPlatform(): string {
  const target = process.platform === "win32" ? "windows" : process.platform;
  const arch =
    process.arch === "arm64" ? "aarch64" : process.arch === "x64" ? "x86_64" : process.arch;
  return `${target}-${arch}`;
}

export interface ApricityBuiltinCachePathOptions {
  readonly environmentConfigRoot: string;
  readonly platform: string;
  readonly appVersion: string;
  readonly apricityEndpointOrigin: string;
}

export interface ApricityBuiltinCachePaths {
  readonly activeFilePath: string;
  readonly controlFilePath: string;
}

/** 按平台与 App 版本隔离 Active/LKG；路径本身就是兼容范围。 */
export function resolveApricityBuiltinCachePaths(
  options: ApricityBuiltinCachePathOptions,
): ApricityBuiltinCachePaths {
  const platform = normalizeSegment(options.platform, "platform");
  const appVersion = normalizeSegment(options.appVersion, "appVersion");
  const endpointKey = createApricityBuiltinEndpointKey(options.apricityEndpointOrigin);
  const directory = join(
    options.environmentConfigRoot,
    "runtime",
    "provider",
    platform,
    appVersion,
    endpointKey,
  );
  return {
    activeFilePath: join(directory, "apricity-builtin.json"),
    controlFilePath: join(directory, "apricity-builtin-refresh.json"),
  };
}

/** 将 Apricity 控制面 Origin 规范化后映射为安全、稳定且碰撞风险可忽略的缓存路径段。 */
export function createApricityBuiltinEndpointKey(apricityEndpointOrigin: string): string {
  const normalized = normalizeApricityBuiltinEndpointOrigin(apricityEndpointOrigin);
  const digest = createHash("sha256").update(normalized).digest("hex").slice(0, 32);
  return `endpoint-${digest}`;
}

export function normalizeApricityBuiltinEndpointOrigin(value: string): string {
  const normalized = value.trim();
  if (!normalized) throw new Error("Apricity Built-in Endpoint Origin cannot be empty");
  const url = new URL(normalized);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Apricity Built-in Endpoint Origin only supports HTTP(S)");
  }
  return url.origin;
}

function normalizeSegment(value: string, name: string): string {
  const normalized = value.trim();
  if (!normalized || normalized === "." || normalized === ".." || /[\\/]/u.test(normalized)) {
    throw new Error(`Apricity Built-in ${name} is not a valid path segment`);
  }
  return normalized;
}
