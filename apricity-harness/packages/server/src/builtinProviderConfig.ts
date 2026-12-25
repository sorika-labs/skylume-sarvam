import { materializeApricityBuiltinProviderConfig } from "@apricity/services/node";

export interface MaterializeBuiltinProviderConfigOptions {
  readonly environmentConfigRoot: string;
  readonly content: string;
}

/** Clean, vendor-free empty built-in provider configuration. */
export const EMPTY_BUILTIN_PROVIDER_CONFIG_JSON = JSON.stringify({
  schemaVersion: 1,
  revision: 0,
  config: {
    providerConfigRules: { templateRules: [], providerRules: [] },
    modelConfigRules: {
      modelRules: [],
      modelApiRules: [],
      providerSiteRules: [],
      templateModelRules: [],
      builtinProviderModelRules: [],
    },
  },
});

export function readBuiltinProviderConfig(): string {
  return EMPTY_BUILTIN_PROVIDER_CONFIG_JSON;
}

export async function materializeBuiltinProviderConfig(
  options: MaterializeBuiltinProviderConfigOptions,
): Promise<string> {
  return materializeApricityBuiltinProviderConfig({
    environmentConfigRoot: options.environmentConfigRoot,
    content: EMPTY_BUILTIN_PROVIDER_CONFIG_JSON,
  });
}
