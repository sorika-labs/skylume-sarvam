import {
  APRICITY_AGENT_PROVIDER,
  APRICITY_AGENT_PROVIDER_LABEL,
  type ApricityProvider,
} from "@apricity/shared";

export const APRICITY_AGENT_PROVIDERS: ApricityProvider[] = [APRICITY_AGENT_PROVIDER];

export const APRICITY_AGENT_PROVIDER_LABELS: Record<ApricityProvider, string> = {
  glm: APRICITY_AGENT_PROVIDER_LABEL,
};

export function supportsApricitySessionFork(provider: ApricityProvider): boolean {
  void provider;
  // 功能开关：fork 入口恢复对所有 Apricity provider 开放；实际可操作性仍由 task 状态、
  // assistant 目标和运行中保护 guard 控制，避免把 active/failed 分支暴露为可 fork。
  return true;
}

export function shouldHideApricitySessionForkAction(provider: ApricityProvider): boolean {
  return !supportsApricitySessionFork(provider);
}
