import { HELPER_APP_NAME } from "./helperConstants.js";

export const HELPER_ADDON_ENV = "APRICITY_CUA_HELPER_ADDON";
export const WINDOWS_DEV_CONTROL_PROTOCOL = "apricity-cua-windows-dev-control/1";

export interface CuaHelperHandle {
  socketPath: string;
  pluginAuthority: string;
  pid?: number;
  [key: string]: unknown;
}

export interface CuaHelperTransportRestartResult {
  restarted: boolean;
  socketPath?: string | null;
  pluginAuthority?: string | null;
  reason?: string;
  [key: string]: unknown;
}

export interface CuaProductHelperHost {
  readonly running: boolean;
  readonly socketPath: string | null;
  readonly pluginAuthority: string | null;
  [key: string]: any;
}

export function buildHelperOpenArgs(_options?: unknown): string[] {
  return [];
}

export function createCuaHelperInstaller(_options?: unknown): {
  ensureInstalled(bundledAppPath?: string): Promise<string>;
  resolveInstalledPath(): Promise<string | undefined>;
} {
  return {
    async ensureInstalled() {
      return "";
    },
    async resolveInstalledPath() {
      return undefined;
    },
  };
}

export function isCuaLocalDevelopmentRuntime(_env?: NodeJS.ProcessEnv): boolean {
  return false;
}

export function resolveCuaHelperInstallRoot(_env?: NodeJS.ProcessEnv): string | undefined {
  return undefined;
}

export function resolveHelperAppName(_env?: NodeJS.ProcessEnv): string {
  return HELPER_APP_NAME;
}

export function standaloneHelperCandidatePaths(_env?: NodeJS.ProcessEnv): string[] {
  return [];
}
