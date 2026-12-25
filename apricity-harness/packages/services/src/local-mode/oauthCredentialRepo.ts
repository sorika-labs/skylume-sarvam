// Apricity local-mode credential repository stub. OAuth sessions are disabled.

export interface OAuthIdentityMaterial {
  [key: string]: any;
}
export interface OAuthAccountMaterial {
  [key: string]: any;
}
export type OAuthStartPlanMaterial = Omit<OAuthAccountMaterial, "accessToken">;

export function isSameOAuthAccountMaterial(
  _left: OAuthAccountMaterial | null | undefined,
  _right: OAuthAccountMaterial | null | undefined,
): boolean {
  return false;
}

export class OAuthCredentialRepo {
  [key: string]: any;
  constructor(..._args: any[]) {}
  async loadSessionSnapshot(): Promise<Record<string, string | null>> {
    return {};
  }
  tokenSetFromSnapshot(..._args: any[]): null {
    return null;
  }
  profileFromSnapshot(..._args: any[]): null {
    return null;
  }
  async loadIdentityMaterial(): Promise<OAuthIdentityMaterial | null> {
    return null;
  }
  async loadFamilyMaterial(..._args: any[]): Promise<OAuthAccountMaterial | null> {
    return null;
  }
  async loadStartPlanMaterial(..._args: any[]): Promise<OAuthStartPlanMaterial | null> {
    return null;
  }
  async loadWebsiteSession(): Promise<null> {
    return null;
  }
  async loadAccountAvailability(): Promise<Record<string, any>> {
    return {
      loginProvider: null,
      userId: null,
      sessionRevision: null,
      startPlan: null,
      codingPlan: null,
    };
  }
  async commitSession(..._args: any[]): Promise<boolean> {
    return false;
  }
  async clearSession(..._args: any[]): Promise<boolean> {
    return false;
  }
  async getActiveProvider(): Promise<null> {
    return null;
  }
  async setActiveProvider(..._args: any[]): Promise<void> {}
  async loadActiveProvider(): Promise<null> {
    return null;
  }
  async saveActiveProvider(..._args: any[]): Promise<void> {}
  async loadActiveTokenSet(): Promise<null> {
    return null;
  }
  async saveActiveTokenSet(..._args: any[]): Promise<void> {}
  async loadActiveUserProfile(): Promise<null> {
    return null;
  }
  async saveActiveUserProfile(..._args: any[]): Promise<void> {}
  async saveLoginAttribution(..._args: any[]): Promise<void> {}
  async loadLoginAttribution(): Promise<null> {
    return null;
  }
  async clearActiveSession(..._args: any[]): Promise<boolean> {
    return false;
  }
  async loadTokenSet(..._args: any[]): Promise<null> {
    return null;
  }
  async loadCachedSessionTokens(..._args: any[]): Promise<null> {
    return null;
  }
  async saveTokenSet(..._args: any[]): Promise<void> {}
  async loadUserProfile(..._args: any[]): Promise<null> {
    return null;
  }
  async saveUserProfile(..._args: any[]): Promise<void> {}
  async clearUserProfile(..._args: any[]): Promise<void> {}
  async clearProvider(..._args: any[]): Promise<void> {}
  async clearAll(..._args: any[]): Promise<void> {}
}
