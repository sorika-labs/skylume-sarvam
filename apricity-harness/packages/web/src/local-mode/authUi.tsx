// Apricity local-mode share login surface stub.
import type { WebOAuthProviderId } from "./auth.js";

export interface WebRegionalLoginActionsProps {
  onLogin?: (provider: WebOAuthProviderId, signal?: AbortSignal) => unknown;
  locale?: string;
  [key: string]: any;
}

export function WebRegionalLoginActions(_props: WebRegionalLoginActionsProps): any {
  return null;
}
