import type {
  OAuthCachedSessionRestoreResult,
  OAuthAccountAvailability,
  OAuthWebsiteSession,
  OAuthCallbackResult,
  OAuthProviderId,
  OAuthProviderMeta,
  OAuthSessionState,
  OAuthStartResponse,
  UserInfo,
} from "@apricity/shared";
import { ServiceChannels } from "@apricity/shared";
import type { Event } from "@apricity/rpc";
import { createServiceDescriptor } from "../descriptors.js";

/** Local-mode OAuth service contract. Authentication is intentionally disabled. */
export interface IOAuthService {
  readonly onDidChangeSession: Event<OAuthSessionState>;
  getProviders(): Promise<OAuthProviderMeta[]>;
  getActiveProvider(): Promise<OAuthProviderId | null>;
  getAccountAvailability(): Promise<OAuthAccountAvailability>;
  getWebsiteSession(): Promise<OAuthWebsiteSession | null>;
  refreshAccountProfile(
    expected?: Pick<OAuthAccountAvailability, "loginProvider" | "userId" | "sessionRevision">,
  ): Promise<OAuthAccountAvailability>;
  restoreCachedSession(): Promise<UserInfo | null>;
  restoreCachedSessionState(): Promise<OAuthCachedSessionRestoreResult>;
  restoreSession(): Promise<UserInfo | null>;
  startOAuth(provider: OAuthProviderId): Promise<OAuthStartResponse>;
  startOAuthWithPolling(provider: OAuthProviderId): Promise<OAuthStartResponse>;
  pollPendingOAuth(): Promise<OAuthCallbackResult | null>;
  handleCallback(url: string): Promise<OAuthCallbackResult | null>;
  refreshToken(provider?: OAuthProviderId): Promise<void>;
  logout(provider?: OAuthProviderId): Promise<void>;
  logoutAll(): Promise<void>;
  cancelPending(provider?: OAuthProviderId): Promise<void>;
}

export const IOAuthService = createServiceDescriptor<IOAuthService>(ServiceChannels.OAuth);

const noop = async () => undefined;

export function createOAuthService(..._args: any[]): IOAuthService {
  const service: any = {
    onDidChangeSession: (_listener: (state: OAuthSessionState) => void) => ({ dispose() {} }),
    getProviders: async () => [],
    getActiveProvider: async () => null,
    getAccountAvailability: async () => ({
      loginProvider: null,
      userId: null,
      sessionRevision: null,
      startPlan: null,
      codingPlan: null,
    }),
    getWebsiteSession: async () => null,
    refreshAccountProfile: async () => service.getAccountAvailability(),
    restoreCachedSession: async () => null,
    restoreCachedSessionState: async () => ({ status: "signed-out" }),
    restoreSession: async () => null,
    startOAuth: async () => {
      throw new Error("OAuth is disabled in Apricity local mode");
    },
    startOAuthWithPolling: async () => {
      throw new Error("OAuth is disabled in Apricity local mode");
    },
    pollPendingOAuth: async () => null,
    handleCallback: async () => null,
    refreshToken: noop,
    logout: noop,
    logoutAll: noop,
    cancelPending: noop,
  };
  return service as IOAuthService;
}

export function createOAuthProviderLogoutHandler(..._args: any[]): (...args: any[]) => Promise<void> {
  return async () => {};
}

export async function isOAuthBusinessRequest(..._args: any[]): Promise<boolean> {
  return false;
}
export async function resolveOAuthBusinessCredentialValidationRequest(..._args: any[]): Promise<null> {
  return null;
}
export async function isCurrentOAuthBusinessCredentialRequest(..._args: any[]): Promise<boolean> {
  return false;
}
export async function resolveAssociatedOAuthCredentialRequest(..._args: any[]): Promise<null> {
  return null;
}
export async function isCurrentOAuthCredentialRequest(..._args: any[]): Promise<boolean> {
  return false;
}
