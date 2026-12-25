import {
  apricityProtocolMethods,
  apricityPluginsReferenceCatalogResultSchema,
  type ApricityPluginsReferenceCatalogParams,
} from "@apricity/shared";
import type { ApricityProtocolClient } from "#src/apricity-agent/apricityProtocolClient.js";

/** 旧协议严格校验响应；新展示字段走独立入口，只有 -32601 能证明旧 Agent 不支持。 */
export async function requestPluginReferenceCatalog(
  client: Pick<ApricityProtocolClient, "request">,
  params: ApricityPluginsReferenceCatalogParams,
) {
  try {
    return await client.request(
      apricityProtocolMethods.pluginsReferenceCatalogWithCategory,
      params,
      apricityPluginsReferenceCatalogResultSchema,
    );
  } catch (error) {
    if (!(typeof error === "object" && error !== null && "code" in error && error.code === -32601))
      throw error;
    return client.request(
      apricityProtocolMethods.pluginsReferenceCatalog,
      params,
      apricityPluginsReferenceCatalogResultSchema,
    );
  }
}
