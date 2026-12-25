// Apricity local-mode compatibility stubs for removed vendor-funded UI surfaces.
// The removed billing, rewards, marketing, share and update subsystems are intentionally inert.

export function useMarketingTaskCompletionRefresh(_options?: any): void {}
export function MarketingTouchProvider(props: any): any {
  return props?.children ?? null;
}
export function MarketingBanner(_props?: any): any {
  return null;
}
export function useMarketingBannerVisible(): boolean {
  return false;
}

export function formatCodingPlanQuotaResetCountdown(_seconds: number, _format?: any): string {
  return "";
}
export function CodingPlanQuotaResetStatusContent(_props?: any): any {
  return null;
}
export function LocalizedCodingPlanQuotaResetAction(_props?: any): any {
  return null;
}
export function CodingPlanQuotaResetOpportunity(_props?: any): any {
  return null;
}
export function buildCodingPlanQuotaResetDialogConfig(_options?: any): any {
  return null;
}

export type CodingPlanUsageAvailableProvider = any;
export function resolveCodingPlanUsageRemainingState(_input?: any): any {
  return null;
}
export function hasActiveCodingPlanSnapshot(_snapshot?: any, _providerId?: any): boolean {
  return false;
}

export type ChatCodingPlanUsageRemainingConfig = any;
export type CodingPlanQuotaResetAutoConfettiArms = any;
export function ChatCodingPlanUsageRemainingPanel(_props?: any): any {
  return null;
}
export function hasChatCodingPlanUsageRemaining(_config?: any): boolean {
  return false;
}
export function resolveChatCodingPlanResetOpportunityBadge(_state?: any, _ui?: any): any {
  return { visible: false, expiresAt: null, count: 0 };
}
export async function coordinateCodingPlanQuotaResetAutoPlay(_options?: any): Promise<void> {}

export function CodingPlanBillingDiscountBadgePill(_props?: any): any {
  return null;
}
export function CodingPlanBillingDiscountInfoDialog(_props?: any): any {
  return null;
}
export function CodingPlanBillingDiscountBadge(_props?: any): any {
  return null;
}
export function useCodingPlanBillingDiscount(): { active: boolean; config: undefined } {
  return { active: false, config: undefined };
}
export function useCodingPlanBillingDiscountFromService(_service?: any): {
  active: boolean;
  config: undefined;
} {
  return { active: false, config: undefined };
}

export function UpdateStatusButton(_props?: any): any {
  return null;
}
export function UpdateStatusWindowRoot(_props?: any): any {
  return null;
}

export function RewardsProvider(props: any): any {
  return props?.children ?? null;
}
export function useOpenRewards(): undefined {
  return undefined;
}

export function ConversationSharePermissionPicker(_props?: any): any {
  return null;
}
export function ConversationShareMenu(_props?: any): any {
  return null;
}
export function LoginApiKeyForm(_props?: any): any {
  return null;
}
