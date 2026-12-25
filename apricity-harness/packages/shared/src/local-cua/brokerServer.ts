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

export type CuaHelperHost = CuaProductHelperHost;
export type CuaHelperTransportRestartOptions = Record<string, unknown>;
export type CuaProductMcpServerResolverContext = {
  workspacePath?: string;
  [key: string]: unknown;
};
export type CuaProductMcpServerResolver = {
  resolve(context?: CuaProductMcpServerResolverContext): Promise<unknown[] | undefined>;
  restart?(options?: CuaHelperTransportRestartOptions): Promise<CuaHelperTransportRestartResult>;
  [key: string]: any;
};

export function isOfficialCuaPluginEnabledForWorkspace(_options?: unknown): boolean {
  return false;
}

export function isPotentialApricityCuaAgentMcpServer(_server?: unknown): boolean {
  return false;
}

export function isScreenCaptureProbeSuccess(_result?: unknown): boolean {
  return false;
}

export function reapOrphanedHelpers(_options?: unknown): void {
  // No-op: Computer Use helper is disabled in Apricity local/web mode.
}

export function createProductCuaHelperHost(_options?: unknown): CuaProductHelperHost {
  return {
    running: false,
    socketPath: null,
    pluginAuthority: null,
    async start() {
      return undefined;
    },
    async stop() {
      return undefined;
    },
    async restart() {
      return { restarted: false, reason: "Computer Use is disabled in Apricity local/web mode." };
    },
    async queryScreenCaptureProbe() {
      return { ok: false };
    },
  };
}

export function createCuaProductMcpServerResolver(
  _host?: unknown,
  _options?: unknown,
): CuaProductMcpServerResolver {
  return {
    async resolve() {
      return undefined;
    },
    async restart() {
      return { restarted: false, reason: "Computer Use is disabled in Apricity local/web mode." };
    },
  };
}

export class CuaHelperLifecycleManager<T = unknown> {
  private current: T | undefined = undefined;
  private readonly onDispose?: (value: T) => Promise<void> | void;

  constructor(onDispose?: (value: T) => Promise<void> | void) {
    this.onDispose = onDispose;
  }

  peek(): T | undefined {
    return this.current;
  }

  async acquire(_options?: {
    isAdmitted?: () => boolean;
    create?: () => Promise<T> | T;
    [key: string]: unknown;
  }): Promise<T | undefined> {
    if (_options?.isAdmitted && !_options.isAdmitted()) {
      return undefined;
    }
    return this.current;
  }

  async dispose(): Promise<void> {
    const value = this.current;
    this.current = undefined;
    if (value !== undefined && this.onDispose) {
      await this.onDispose(value);
    }
  }
}
