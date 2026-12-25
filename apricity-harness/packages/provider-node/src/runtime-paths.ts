export const APRICITY_BUILTIN_PROVIDER_CONFIG_FILE_ENV = "APRICITY_BUILTIN_PROVIDER_CONFIG_FILE";
export const APRICITY_BUILTIN_PROVIDER_BUNDLED_CONFIG_FILE_ENV =
  "APRICITY_BUILTIN_PROVIDER_BUNDLED_CONFIG_FILE";
export const APRICITY_PERSONAL_PROVIDER_CONFIG_FILE_ENV = "APRICITY_PERSONAL_PROVIDER_CONFIG_FILE";
export const PERSONAL_PROVIDER_CONFIG_FILE_NAME = "provider_config.json";

export interface NodeProviderRuntimePaths {
  readonly apricityBuiltinFilePath: string;
  readonly personalFilePath: string;
}

export function createNodeProviderRuntimePathEnv(
  paths: NodeProviderRuntimePaths,
): Record<string, string> {
  return {
    [APRICITY_BUILTIN_PROVIDER_CONFIG_FILE_ENV]: paths.apricityBuiltinFilePath,
    [APRICITY_PERSONAL_PROVIDER_CONFIG_FILE_ENV]: paths.personalFilePath,
  };
}

export function resolveNodeProviderRuntimePaths(
  env: Readonly<Record<string, string | undefined>>,
): NodeProviderRuntimePaths | null {
  const apricityBuiltinFilePath = env[APRICITY_BUILTIN_PROVIDER_CONFIG_FILE_ENV]?.trim();
  const personalFilePath = env[APRICITY_PERSONAL_PROVIDER_CONFIG_FILE_ENV]?.trim();
  if (!apricityBuiltinFilePath && !personalFilePath) return null;
  if (!apricityBuiltinFilePath || !personalFilePath) {
    throw new Error("Apricity Built-in 与 Personal Provider Config 路径必须同时提供");
  }
  return Object.freeze({ apricityBuiltinFilePath, personalFilePath });
}
