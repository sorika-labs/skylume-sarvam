import { z } from "zod";
import type { CommandAgentSource } from "./command-types.js";
import type { ApricityProvider } from "./apricity-task-types-core.js";

export const APRICITY_AGENT_PROVIDER = "glm" satisfies ApricityProvider;
export const APRICITY_AGENT_PROVIDER_LABEL = "Apricity Agent";
export const APRICITY_COMMAND_AGENT_SOURCE = "apricityAgent" satisfies CommandAgentSource;

/**
 * 解析持久化/relay 数据时的 provider 归一 schema：
 * 已移除的第三方 provider 历史值仅作为归一化输入保留，统一收敛为 glm；
 * 其它非法值保持拒绝，与收窄前的校验边界一致。
 */
export const legacyApricityProviderSchema = z
  .enum(["claude", "opencode", "gemini", "codex", "glm"])
  .transform((): typeof APRICITY_AGENT_PROVIDER => APRICITY_AGENT_PROVIDER);

export const APRICITY_ENABLED_AGENT_PROVIDERS = [
  APRICITY_AGENT_PROVIDER,
] as const satisfies readonly ApricityProvider[];

export const APRICITY_COMMAND_AGENT_SOURCES = [
  APRICITY_COMMAND_AGENT_SOURCE,
] as const satisfies readonly CommandAgentSource[];

export function normalizeAgentProviderToApricityAgent(
  _provider?: ApricityProvider | null,
): ApricityProvider {
  return APRICITY_AGENT_PROVIDER;
}

export function normalizeAgentProvidersToApricityAgent(
  _providers?: ReadonlyArray<ApricityProvider> | null,
): ApricityProvider[] {
  return [...APRICITY_ENABLED_AGENT_PROVIDERS];
}

export function normalizeCommandAgentSourceToApricityAgent(
  _agentSource?: CommandAgentSource | null,
): CommandAgentSource {
  return APRICITY_COMMAND_AGENT_SOURCE;
}

export function isApricityAgentProvider(
  provider: ApricityProvider | null | undefined,
): provider is typeof APRICITY_AGENT_PROVIDER {
  return provider === APRICITY_AGENT_PROVIDER;
}
