import {
  buildRuntimeApricityEndpointUrls,
  APRICITY_ENV,
  type RuntimeApricityEndpointEnv,
} from "@apricity/shared";

interface RendererImportMetaEnv {
  VITE_APRICITY_BASE_URL?: string;
  VITE_APRICITY_ENDPOINT_ORIGIN?: string;
}

function readRendererImportMetaEnv(): RendererImportMetaEnv {
  return ((import.meta as ImportMeta & { env?: RendererImportMetaEnv }).env ??
    {}) as RendererImportMetaEnv;
}

export function createRendererApricityEndpointEnv(
  env: RendererImportMetaEnv = readRendererImportMetaEnv(),
): RuntimeApricityEndpointEnv {
  return {
    APRICITY_ENV,
    // UI 侧的 apricity-plan 占位 provider 以前只看 APRICITY_ENV，
    // 没有消费 Vite 注入的 base url，导致自定义测试域名时 renderer 和 host/service 可能不一致。
    APRICITY_BASE_URL: env.VITE_APRICITY_BASE_URL,
    APRICITY_ENDPOINT_ORIGIN: env.VITE_APRICITY_ENDPOINT_ORIGIN,
  };
}

export const RENDERER_APRICITY_ENDPOINT_URLS = buildRuntimeApricityEndpointUrls(
  createRendererApricityEndpointEnv(),
);
