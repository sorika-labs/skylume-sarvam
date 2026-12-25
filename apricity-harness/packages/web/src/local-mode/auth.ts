// Apricity local-mode web auth compatibility layer.
// OAuth sign-in is intentionally disabled; the app opens directly into the workspace.
import type { OAuthCachedSessionRestoreResult, UserInfo } from "@apricity/shared";

export type WebOAuthProviderId = "local";

export interface WebAuthContract {
  startLogin(options?: {
    provider?: WebOAuthProviderId;
    signal?: AbortSignal;
    devReturnTo?: string;
    appReturnTo?: string;
    redirectUri?: string;
  }): Promise<void>;
  logout(): Promise<void>;
  restoreCachedSession(): Promise<UserInfo | null>;
  restoreCachedSessionState(): OAuthCachedSessionRestoreResult;
  getApricityJwtToken(): string | null;
  getSessionRevision(): string | null;
  getActiveAccount(): { displayName: string; avatarUrl?: string; provider: WebOAuthProviderId } | null;
  subscribeSessionChange(listener: () => void): () => void;
}

export type WebAuthService = WebAuthContract;

export function createLocalWebAuthService(): WebAuthService {
  return {
    async startLogin() {},
    async logout() {},
    async restoreCachedSession() {
      return null;
    },
    restoreCachedSessionState() {
      return { status: "signed-out" };
    },
    getApricityJwtToken() {
      return null;
    },
    getSessionRevision() {
      return null;
    },
    getActiveAccount() {
      return null;
    },
    subscribeSessionChange() {
      return () => {};
    },
  };
}

export class BrowserOAuthCredentialRepo {
  async loadApricityJwtToken(): Promise<string | null> {
    return null;
  }
}
