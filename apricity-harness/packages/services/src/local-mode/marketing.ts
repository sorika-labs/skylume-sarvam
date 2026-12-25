import { ServiceChannels, type Locale, type MarketingTouchSnapshot } from "@apricity/shared";
import { createServiceDescriptor } from "../descriptors.js";

export interface IMarketingTouchService {
  query(input: { locale: Locale }): Promise<MarketingTouchSnapshot & { scope: string }>;
  report(input: {
    locale: Locale;
    scope: string;
    campaignId: string;
    actionType: "confirm" | "cancel";
  }): Promise<void>;
}

export const IMarketingTouchService = createServiceDescriptor<IMarketingTouchService>(
  ServiceChannels.MarketingTouch,
);

export function createMarketingTouchService(..._args: any[]): IMarketingTouchService {
  return {
    query: async () => ({ scope: "local" }) as MarketingTouchSnapshot & { scope: string },
    report: async () => {},
  };
}

export function createMarketingAssetRegistry(..._args: any[]) {
  return {
    accept(_snapshot: unknown) {},
    allows(_asset: unknown) {
      return false;
    },
    allowsUrl(_url: URL) {
      return false;
    },
    async readMedia(_asset: unknown, _kind: string) {
      return null;
    },
  };
}
