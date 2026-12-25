import { downloadApricityBuiltinRelease, type ApricityBuiltinDownloadResult } from "@apricity/provider-node";
import type { ApiClient, ApricityJwtTokenResolver } from "@apricity/shared";

export interface FetchApricityBuiltinRemoteReleaseOptions {
  readonly apiClient: ApiClient;
  readonly endpointOrigin: string;
  readonly appVersion: string;
  readonly platform: string;
  readonly signal?: AbortSignal;
  readonly resolveApricityJwtToken?: ApricityJwtTokenResolver;
  readonly reuseUrl?: string;
}

/** Services 仅注入既有网络装配；URL、预算与 Release 校验由 provider-node 唯一实现。 */
export async function fetchApricityBuiltinRemoteRelease(
  options: FetchApricityBuiltinRemoteReleaseOptions,
): Promise<ApricityBuiltinDownloadResult> {
  return downloadApricityBuiltinRelease({
    endpointOrigin: options.endpointOrigin,
    appVersion: options.appVersion,
    platform: options.platform,
    signal: options.signal,
    resolveApricityJwtToken: options.resolveApricityJwtToken,
    request: (url, init) => options.apiClient.request(url, init),
    ...(options.reuseUrl ? { reuseUrl: options.reuseUrl } : {}),
  });
}
