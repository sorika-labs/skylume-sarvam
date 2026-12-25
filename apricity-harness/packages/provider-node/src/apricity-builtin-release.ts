import { z } from "zod";
import {
  parseApricityBuiltinModelConfigRules,
  parseApricityBuiltinProviderConfigRules,
  type ModelConfigRules,
  type ProviderConfigMap,
  type ProviderTemplateMap,
} from "@apricity/provider";

export const APRICITY_BUILTIN_RELEASE_SCHEMA_VERSION = 1 as const;
const RETIRED_ZAPI_PROVIDER_ID = "builtin:zapi";

export interface ApricityBuiltinConfigContent {
  readonly providers: ProviderConfigMap;
  readonly providerTemplates: ProviderTemplateMap;
  readonly modelConfigRules: ModelConfigRules;
}

export interface ApricityBuiltinRelease {
  readonly schemaVersion: typeof APRICITY_BUILTIN_RELEASE_SCHEMA_VERSION;
  readonly revision: number;
  readonly config: ApricityBuiltinConfigContent;
}

const releaseSchema = z
  .object({
    schemaVersion: z.literal(APRICITY_BUILTIN_RELEASE_SCHEMA_VERSION),
    revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    config: z
      .object({
        providerConfigRules: z.unknown(),
        modelConfigRules: z.unknown(),
      })
      .strict(),
  })
  .strict();

export function decodeApricityBuiltinRelease(input: unknown): ApricityBuiltinRelease {
  const parsed = releaseSchema.parse(input);
  const { providers, providerTemplates } = parseApricityBuiltinProviderConfigRules(
    parsed.config.providerConfigRules,
  );
  // ZAPI 已退出产品，旧 Remote Release 或 LKG 不能在 Renderer 静态入口删除后
  // 又通过目标 Host Registry 将它重新发布。拒绝整份不兼容 Release，让 Source 回落到兼容候选。
  if (providers.has(RETIRED_ZAPI_PROVIDER_ID)) {
    throw new Error(`Apricity Built-in Release contains retired Provider: ${RETIRED_ZAPI_PROVIDER_ID}`);
  }
  return Object.freeze({
    schemaVersion: APRICITY_BUILTIN_RELEASE_SCHEMA_VERSION,
    revision: parsed.revision,
    config: Object.freeze({
      providers,
      providerTemplates,
      modelConfigRules: parseApricityBuiltinModelConfigRules(parsed.config.modelConfigRules),
    }),
  });
}

export function encodeApricityBuiltinRelease(release: ApricityBuiltinRelease): object {
  return {
    schemaVersion: APRICITY_BUILTIN_RELEASE_SCHEMA_VERSION,
    revision: release.revision,
    config: {
      providerConfigRules: {
        templateRules: release.config.providerTemplates.toJSON(),
        providerRules: release.config.providers.toJSON(),
      },
      modelConfigRules: release.config.modelConfigRules.toApricityBuiltinJSON(),
    },
  };
}

export function serializeApricityBuiltinRelease(release: ApricityBuiltinRelease): string {
  return JSON.stringify(encodeApricityBuiltinRelease(release));
}
