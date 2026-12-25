import {
  createServerHostServices,
  createTopicResourcePeers,
  getAppConfigDir,
} from "@apricity/services/node";
import {
  materializeBuiltinProviderConfig,
  readBuiltinProviderConfig,
} from "./builtinProviderConfig.js";
import { createHttpServer, resolveHttpServerId } from "./http.js";
import { getSarvamStatus, loadServerEnvFiles } from "./sarvam.js";

async function main(): Promise<void> {
  loadServerEnvFiles();
  const sarvam = getSarvamStatus();
  console.log(
    `[apricity-server:sarvam] configured=${sarvam.configured} model=${sarvam.model}`,
  );
  const port = Number(process.env["PORT"]) || 3030;
  const apricityBuiltinProviderConfigFilePath = await materializeBuiltinProviderConfig({
    environmentConfigRoot: getAppConfigDir(),
    content: readBuiltinProviderConfig({
      port,
      sarvamConfigured: sarvam.configured,
      sarvamModel: sarvam.model,
    }),
  });
  const host = process.env["APRICITY_SERVER_HOST"]?.trim() || process.env["HOST"]?.trim() || undefined;
  const staticRoot = process.env["APRICITY_WEB_STATIC_ROOT"]?.trim() || undefined;
  const authToken = process.env["APRICITY_SERVER_AUTH_TOKEN"]?.trim() || undefined;
  const topicResourcePeers = createTopicResourcePeers();
  const serverId = resolveHttpServerId();
  const { services, workspaceIdentityMapper, migrationFailedPathCount } =
    await createServerHostServices({
      topicResourceRelayChannel: (request) => topicResourcePeers.getChannel(request),
      sourceServerId: serverId,
      apricityBuiltinProviderConfigFilePath,
      providerProvisioningTargetEnabled: Boolean(authToken),
    });

  createHttpServer(services, port, {
    serverId,
    workspaceIdentityMapper,
    migrationFailedPathCount,
    virtualProjects: true,
    topicResourcePeers,
    ...(host ? { host } : {}),
    ...(staticRoot ? { staticRoot, spaFallback: true } : {}),
    ...(authToken ? { authToken, authRequired: true } : {}),
  });
}

void main().catch((error: unknown) => {
  console.error("[apricity-server:http] startup failed", error);
  process.exitCode = 1;
});
