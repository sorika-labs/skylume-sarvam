import type {
  CodingPlanAgreementResponse,
  CodingPlanBatchPreviewRequest,
  CodingPlanBatchPreviewResponse,
  CodingPlanBillingDiscountConfig,
  CodingPlanCreateSignRequest,
  CodingPlanPaymentCheckRequest,
  CodingPlanPaymentCheckResponse,
  CodingPlanPaypalSetupTokenRequest,
  CodingPlanPaypalSetupTokenResponse,
  CodingPlanPaypalSubscribeRequest,
  CodingPlanPaypalSubscribeResponse,
  CodingPlanPaypalSupportRequest,
  CodingPlanPaypalSupportResponse,
  CodingPlanPendingOrderCheckRequest,
  CodingPlanPendingOrderCheckResponse,
  CodingPlanPreviewRequest,
  CodingPlanPreviewResponse,
  CodingPlanProductInfo,
  CodingPlanProductInfoRequest,
  CodingPlanStaticProductsConfig,
  CodingPlanStaticTeamProductsConfig,
  CodingPlanStripeBindRequest,
  CodingPlanStripeBindResponse,
  CodingPlanStripeCard,
  CodingPlanStripePayRequest,
  CodingPlanStripePayResponse,
  CodingPlanStripeUnbindRequest,
  CodingPlanUpdateSignRequest,
  EnterpriseCodingPlanBalanceResponse,
  EnterpriseCodingPlanCancelOrderRequest,
  EnterpriseCodingPlanCancelOrderResponse,
  EnterpriseCodingPlanContinuePayRequest,
  EnterpriseCodingPlanCreateOrderRequest,
  EnterpriseCodingPlanCreateOrderResponse,
  EnterpriseCodingPlanOrderCalculateRequest,
  EnterpriseCodingPlanOrderCalculateResponse,
  EnterpriseCodingPlanOrderStatusRequest,
  EnterpriseCodingPlanOrderStatusResponse,
  EnterpriseCodingPlanPendingOrder,
  EnterpriseCodingPlanPricingRequest,
  EnterpriseCodingPlanPricingResponse,
  ForceUpdateConfig,
  ManualClaimPlanClaimRequest,
  ManualClaimPlanClaimResult,
  ManualClaimPlanPreviewSnapshot,
  RequestVerificationConfig,
  StartPlanPreviewConfig,
} from "@apricity/shared";
import type { ModelSelectionView } from "@apricity/provider";
import { ServiceChannels } from "@apricity/shared";
import { createServiceDescriptor } from "../descriptors.js";

export interface OffPeakClientConfig {
  readonly enabled: boolean;
  readonly modelSelectionView: ModelSelectionView;
  readonly codingPlanActive?: boolean;
}

/** Local-mode coding-plan service contract. Billing and quota management are disabled. */
export interface ICodingPlanSubscriptionService {
  batchPreview(request?: CodingPlanBatchPreviewRequest): Promise<CodingPlanBatchPreviewResponse>;
  getStaticProducts(): Promise<CodingPlanStaticProductsConfig>;
  getStaticTeamProducts(): Promise<CodingPlanStaticTeamProductsConfig>;
  getStartPlanPreview(): Promise<StartPlanPreviewConfig | null>;
  getManualClaimPlanPreviews(): Promise<ManualClaimPlanPreviewSnapshot>;
  claimManualPlan(request: ManualClaimPlanClaimRequest): Promise<ManualClaimPlanClaimResult>;
  getOffPeakClientConfig(options?: { forceRefresh?: boolean }): Promise<OffPeakClientConfig>;
  getDynamicWorkflowClientConfig(options?: { forceRefresh?: boolean }): Promise<any>;
  getModelContextBudgetStrategy(): Promise<any>;
  getBillingDiscount(): Promise<CodingPlanBillingDiscountConfig | undefined>;
  getRequestVerificationConfig(): Promise<RequestVerificationConfig | null>;
  getForceUpdateConfig(): Promise<ForceUpdateConfig | null>;
  productInfo(request: CodingPlanProductInfoRequest): Promise<CodingPlanProductInfo>;
  preview(request: CodingPlanPreviewRequest): Promise<CodingPlanPreviewResponse>;
  createSign(request: CodingPlanCreateSignRequest): Promise<CodingPlanAgreementResponse>;
  updateSign(request: CodingPlanUpdateSignRequest): Promise<CodingPlanAgreementResponse>;
  checkPayment(request: CodingPlanPaymentCheckRequest): Promise<CodingPlanPaymentCheckResponse>;
  checkPendingOrders(request?: CodingPlanPendingOrderCheckRequest): Promise<CodingPlanPendingOrderCheckResponse>;
  queryStripeCards(request?: { providerId?: CodingPlanPreviewRequest["providerId"] }): Promise<CodingPlanStripeCard[]>;
  bindStripeCard(request: CodingPlanStripeBindRequest): Promise<CodingPlanStripeBindResponse>;
  unbindStripeCard(request: CodingPlanStripeUnbindRequest): Promise<string>;
  payStripe(request: CodingPlanStripePayRequest): Promise<CodingPlanStripePayResponse>;
  checkPaypalSupport(request?: CodingPlanPaypalSupportRequest): Promise<CodingPlanPaypalSupportResponse>;
  createPaypalSetupToken(request: CodingPlanPaypalSetupTokenRequest): Promise<CodingPlanPaypalSetupTokenResponse>;
  subscribePaypal(request: CodingPlanPaypalSubscribeRequest): Promise<CodingPlanPaypalSubscribeResponse>;
  getEnterprisePricing(request?: EnterpriseCodingPlanPricingRequest): Promise<EnterpriseCodingPlanPricingResponse>;
  getEnterpriseBalance(): Promise<EnterpriseCodingPlanBalanceResponse>;
  calculateEnterpriseOrder(request: EnterpriseCodingPlanOrderCalculateRequest): Promise<EnterpriseCodingPlanOrderCalculateResponse>;
  createEnterpriseOrder(request: EnterpriseCodingPlanCreateOrderRequest): Promise<EnterpriseCodingPlanCreateOrderResponse>;
  getEnterprisePendingOrders(): Promise<EnterpriseCodingPlanPendingOrder[]>;
  cancelEnterpriseOrder(request: EnterpriseCodingPlanCancelOrderRequest): Promise<EnterpriseCodingPlanCancelOrderResponse>;
  continueEnterpriseOrderPayment(request: EnterpriseCodingPlanContinuePayRequest): Promise<EnterpriseCodingPlanCreateOrderResponse>;
  checkEnterpriseOrderStatus(request: EnterpriseCodingPlanOrderStatusRequest): Promise<EnterpriseCodingPlanOrderStatusResponse>;
}

export const ICodingPlanSubscriptionService =
  createServiceDescriptor<ICodingPlanSubscriptionService>(ServiceChannels.CodingPlanSubscription);

export function createCodingPlanSubscriptionService(..._args: any[]): ICodingPlanSubscriptionService {
  const emptyObject = async () => ({});
  const service: any = {
    batchPreview: emptyObject,
    getStaticProducts: emptyObject,
    getStaticTeamProducts: emptyObject,
    getStartPlanPreview: async () => null,
    getManualClaimPlanPreviews: emptyObject,
    claimManualPlan: async () => ({ ok: false }),
    getOffPeakClientConfig: async () => ({ enabled: false, modelSelectionView: null }),
    getDynamicWorkflowClientConfig: async () => ({
      mode: "disabled",
      enabled: false,
      source: "default",
      offeredMode: "disabled",
    }),
    getModelContextBudgetStrategy: async () => "preflight-v1",
    getBillingDiscount: async () => undefined,
    getRequestVerificationConfig: async () => null,
    getForceUpdateConfig: async () => null,
    productInfo: emptyObject,
    preview: emptyObject,
    createSign: emptyObject,
    updateSign: emptyObject,
    checkPayment: emptyObject,
    checkPendingOrders: emptyObject,
    queryStripeCards: async () => [],
    bindStripeCard: emptyObject,
    unbindStripeCard: async () => "",
    payStripe: emptyObject,
    checkPaypalSupport: emptyObject,
    createPaypalSetupToken: emptyObject,
    subscribePaypal: emptyObject,
    getEnterprisePricing: emptyObject,
    getEnterpriseBalance: emptyObject,
    calculateEnterpriseOrder: emptyObject,
    createEnterpriseOrder: emptyObject,
    getEnterprisePendingOrders: async () => [],
    cancelEnterpriseOrder: emptyObject,
    continueEnterpriseOrderPayment: emptyObject,
    checkEnterpriseOrderStatus: emptyObject,
  };
  return service as ICodingPlanSubscriptionService;
}
