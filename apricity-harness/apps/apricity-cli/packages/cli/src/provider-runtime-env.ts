import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
  materializeApricityBuiltinProviderConfig,
  NodeApricityBuiltinProviderConfigSource,
  PERSONAL_PROVIDER_CONFIG_FILE_NAME,
  resolveApricityBuiltinCachePaths,
  resolveApricityBuiltinClientPlatform,
  APRICITY_BUILTIN_PROVIDER_BUNDLED_CONFIG_FILE_ENV,
  APRICITY_BUILTIN_PROVIDER_CONFIG_FILE_ENV,
  APRICITY_PERSONAL_PROVIDER_CONFIG_FILE_ENV,
  type ApricityBuiltinRefreshEvent,
} from "@apricity/provider-node";
import { resolveRuntimeApricityEndpointOrigin, APRICITY_VERSION } from "@apricity/shared";
import type { CliEnv } from "./env.js";

export const SEA_APRICITY_BUILTIN_PROVIDER_CONFIG_ASSET_KEY = "apricity-provider/apricity-builtin.json";

export function createCliProviderRefreshReporter(
  stderr: Pick<NodeJS.WriteStream, "write"> = process.stderr,
) {
  return {
    onBuiltinRefreshError(error: unknown) {
      stderr.write(
        `Apricity Built-in refresh failed: ${error instanceof Error ? error.message : "unknown error"}\n`,
      );
    },
    onBuiltinRefreshResult(event: ApricityBuiltinRefreshEvent) {
      // TTL 检查不是生产事件；成功更新才默认留痕，不能输出 CDN URL 查询参数或内容。
      if (event.result === "updated" || process.env.NODE_ENV !== "production") {
        stderr.write(
          `Apricity Built-in ${event.result}${event.reason ? ` (${event.reason})` : ""}${event.revision === undefined ? "" : ` revision=${event.revision} source=CDN`}\n`,
        );
      }
    },
  };
}

type SeaProviderConfigAssets = Pick<typeof import("node:sea"), "getAsset" | "isSea">;

interface PrepareCliProviderRuntimeEnvOptions {
  readonly argv: readonly string[];
  readonly env: CliEnv;
  readonly dataBaseDir?: string;
  readonly entrypoint?: string;
  readonly sea?: SeaProviderConfigAssets;
  readonly appVersion?: string;
  readonly platform?: string;
}

/** 为运行 Core 或写入模型选择的 CLI Entry 定位同一 Environment 的 Provider Config。 */
export async function prepareCliProviderRuntimeEnv(
  options: PrepareCliProviderRuntimeEnvOptions,
): Promise<Record<string, string>> {
  if (!requiresProviderRuntime(options.argv)) return {};

  const explicitApricityBuiltin = options.env[APRICITY_BUILTIN_PROVIDER_CONFIG_FILE_ENV]?.trim();
  const explicitPersonal = options.env[APRICITY_PERSONAL_PROVIDER_CONFIG_FILE_ENV]?.trim();
  const dataBaseDir = options.dataBaseDir ?? options.env.APRICITY_DATA_BASE_DIR?.trim() ?? homedir();
  if (explicitApricityBuiltin && explicitPersonal) {
    return {
      [APRICITY_BUILTIN_PROVIDER_CONFIG_FILE_ENV]: explicitApricityBuiltin,
      [APRICITY_PERSONAL_PROVIDER_CONFIG_FILE_ENV]: explicitPersonal,
    };
  }

  const apricityBuiltinFilePath =
    explicitApricityBuiltin ??
    (await resolveBundledApricityBuiltinProviderConfig({
      dataBaseDir,
      entrypoint: options.entrypoint ?? process.argv[1],
      sea: options.sea ?? getSeaProviderConfigAssets(),
    }));
  const personalFilePath =
    explicitPersonal ?? join(dataBaseDir, ".apricity", "v2", PERSONAL_PROVIDER_CONFIG_FILE_NAME);
  const appVersion = options.appVersion ?? APRICITY_VERSION;
  const platform = options.platform ?? resolveApricityBuiltinClientPlatform();
  const apricityEndpointOrigin = resolveRuntimeApricityEndpointOrigin(options.env);
  const cachePaths = resolveApricityBuiltinCachePaths({
    environmentConfigRoot: join(dataBaseDir, ".apricity", "v2"),
    platform,
    appVersion,
    apricityEndpointOrigin,
  });
  const source = new NodeApricityBuiltinProviderConfigSource({
    bundledFilePath: apricityBuiltinFilePath,
    activeFilePath: cachePaths.activeFilePath,
    watch: false,
  });
  // 入口只准备资源和路径；下载由 Prompt/TUI 长生命周期 Runtime 持有并取消。
  try {
    await source.read();
  } finally {
    source.dispose();
  }

  return {
    [APRICITY_BUILTIN_PROVIDER_CONFIG_FILE_ENV]: cachePaths.activeFilePath,
    [APRICITY_BUILTIN_PROVIDER_BUNDLED_CONFIG_FILE_ENV]: apricityBuiltinFilePath,
    [APRICITY_PERSONAL_PROVIDER_CONFIG_FILE_ENV]: personalFilePath,
  };
}

function requiresProviderRuntime(argv: readonly string[]): boolean {
  if (argv.some((arg) => arg === "--help" || arg === "-h" || arg === "--version" || arg === "-v")) {
    return false;
  }
  if (
    argv.some(
      (arg) =>
        arg === "--prompt" ||
        arg.startsWith("--prompt=") ||
        arg === "--target" ||
        arg.startsWith("--target="),
    )
  ) {
    return true;
  }

  const command = argv[0];
  if (command === undefined || command.startsWith("-")) return true;
  return (
    command === "tui" ||
    command === "app-server" ||
    command === "agent-server" ||
    command === "login" ||
    command === "logout"
  );
}

async function resolveBundledApricityBuiltinProviderConfig(input: {
  readonly dataBaseDir: string;
  readonly entrypoint: string | undefined;
  readonly sea: SeaProviderConfigAssets | undefined;
}): Promise<string> {
  if (input.sea?.isSea()) {
    const content = input.sea.getAsset(SEA_APRICITY_BUILTIN_PROVIDER_CONFIG_ASSET_KEY, "utf8");
    return materializeApricityBuiltinProviderConfig({
      environmentConfigRoot: join(input.dataBaseDir, ".apricity", "v2"),
      content,
    });
  }

  const entrypoint = input.entrypoint?.trim();
  if (!entrypoint) throw new Error("Unable to locate CLI Apricity Built-in Provider Config: missing entrypoint path");
  // 全局 bin 可以是软链接，随包配置必须相对真实入口定位。
  const entryDirectory = dirname(realpathSync(resolve(entrypoint)));
  const candidates = [
    join(entryDirectory, "provider", "apricity-builtin.json"),
    resolve(entryDirectory, "../../../../../config/provider/apricity-builtin.json"),
  ];
  const candidate = candidates.find((filePath) => existsSync(filePath));
  if (candidate) return candidate;
  throw new Error(`Unable to locate CLI Apricity Built-in Provider Config: ${candidates.join(", ")}`);
}

function getSeaProviderConfigAssets(): SeaProviderConfigAssets | undefined {
  const getBuiltinModule = process.getBuiltinModule as
    | ((id: "node:sea") => typeof import("node:sea"))
    | undefined;
  return getBuiltinModule?.("node:sea");
}
