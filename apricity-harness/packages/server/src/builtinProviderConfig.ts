import { materializeApricityBuiltinProviderConfig } from "@apricity/services/node";

export interface MaterializeBuiltinProviderConfigOptions {
  readonly environmentConfigRoot: string;
  readonly content: string;
}

export interface BuiltinProviderConfigParams {
  readonly port: number;
  readonly sarvamConfigured: boolean;
  readonly sarvamModel: string;
}

const CUSTOM_PROVIDER_TEMPLATES = [
  {
    templateId: "anthropic-claude",
    templateNameMap: { "en-US": "Claude (Anthropic)" },
    config: {
      access: {
        type: "api-key",
        apiKeyManagementUrl: "https://console.anthropic.com/settings/keys",
      },
      api: {
        type: "anthropic-messages",
        baseUrl: "https://api.anthropic.com",
      },
      builtinModelIds: ["claude-sonnet-4-20250514", "claude-3-7-sonnet-20250219"],
    },
  },
  {
    templateId: "openai",
    templateNameMap: { "en-US": "OpenAI" },
    config: {
      access: {
        type: "api-key",
        apiKeyManagementUrl: "https://platform.openai.com/api-keys",
      },
      api: {
        type: "openai-chat-completions",
        baseUrl: "https://api.openai.com/v1",
      },
      builtinModelIds: ["gpt-4.1", "gpt-4o"],
    },
  },
  {
    templateId: "custom-openai",
    templateNameMap: { "en-US": "Custom (OpenAI-compatible)" },
    config: {
      access: {
        type: "api-key",
      },
      api: {
        type: "openai-chat-completions",
        baseUrl: "https://api.openai.com/v1",
      },
      builtinModelIds: [],
    },
  },
];

/**
 * Builds the built-in provider config with:
 * - Sarvam 105B pre-wired via server-side proxy (real SARVAM_API_KEY NEVER enters config or client)
 * - Clean custom provider templates (Claude, OpenAI, Custom OpenAI-compatible) for user keys
 */
export function buildBuiltinProviderConfigJson(params: BuiltinProviderConfigParams): string {
  const defaultModelId = params.sarvamModel.trim() || "sarvam-105b";
  const tokenFactoryModelIds = Array.from(
    new Set([defaultModelId, "glm5.3-flash"]),
  );
  const providerRules = params.sarvamConfigured
    ? [
        {
          providerId: "sarvam-builtin",
          providerName: "Sarvam AI",
          enabled: true,
          config: {
            // Kept in a non-personal group so it appears in the composer picker
            // while staying hidden from Settings -> Custom Providers.
            group: "zai-family",
            visibility: "visible",
            access: {
              type: "api-key",
              apiKey: "server-managed",
            },
            api: {
              type: "openai-chat-completions",
              baseUrl: `http://127.0.0.1:${params.port}/api/sarvam/v1`,
            },
            builtinModelIds: tokenFactoryModelIds,
          },
        },
      ]
    : [];

  const builtinProviderModelRules = params.sarvamConfigured
    ? tokenFactoryModelIds.map((modelId) => ({
        providerId: "sarvam-builtin",
        modelId,
        config: {
          enabled: true,
          properties: {
            requiresMfjsToolSchema: false,
            contextWindow: 131072,
            inputFormat: {
              supportsText: true,
              supportsImage: modelId === "glm5.3-flash",
              supportsVideo: false,
              supportsAudio: false,
              supportsPdf: true,
            },
            outputFormat: {
              supportsText: true,
            },
            supportsToolCall: true,
            supportsJsonSchemaOutput: true,
            supportsNativeWebSearch: false,
            supportsMidConversationSystem: true,
          },
          optionSpecs: {
            reasoningLevel: {
              values: ["none", "low", "medium", "high"],
              map: '{ "reasoning_effort": reasoningLevel }',
            },
            maxOutputTokens: {
              max: 16384,
              map: '{ "max_tokens": maxOutputTokens }',
            },
          },
        },
      }))
    : [];

  return JSON.stringify({
    schemaVersion: 1,
    revision: 2,
    config: {
      providerConfigRules: {
        templateRules: CUSTOM_PROVIDER_TEMPLATES,
        providerRules,
      },
      modelConfigRules: {
        modelRules: [],
        modelApiRules: [],
        providerSiteRules: [],
        templateModelRules: [],
        builtinProviderModelRules,
      },
    },
  });
}

/** Clean, vendor-free empty built-in provider configuration fallback. */
export const EMPTY_BUILTIN_PROVIDER_CONFIG_JSON = buildBuiltinProviderConfigJson({
  port: 3030,
  sarvamConfigured: false,
  sarvamModel: "sarvam-105b",
});

export function readBuiltinProviderConfig(params?: BuiltinProviderConfigParams): string {
  if (!params) return EMPTY_BUILTIN_PROVIDER_CONFIG_JSON;
  return buildBuiltinProviderConfigJson(params);
}

export async function materializeBuiltinProviderConfig(
  options: MaterializeBuiltinProviderConfigOptions,
): Promise<string> {
  return materializeApricityBuiltinProviderConfig({
    environmentConfigRoot: options.environmentConfigRoot,
    content: options.content || EMPTY_BUILTIN_PROVIDER_CONFIG_JSON,
  });
}
