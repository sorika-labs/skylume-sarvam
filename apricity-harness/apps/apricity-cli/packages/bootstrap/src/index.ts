// Bootstrap public API surface.

export * from "./app/create-app.js";
export type {
  ListApricitySessionsOptions,
  PromptInput,
  ResolveLatestSessionOptions,
  ResumeOptions,
  RunApricityProtocolAgentOptions,
  SendInputOptions,
  SendInputResult,
  SetLocaleResult,
  SteerTurnOptions,
  SubmitPromptOptions,
  UserPromptInput,
  ApricityApp,
  ApricityAppOptions,
  ApricityModelOption,
} from "./app/types.js";
export * from "./auth-login.js";
export {
  inspectApricityCustomCommand,
  listApricityCustomCommands,
  loadApricityCustomCommand,
} from "./custom-commands.js";
export type {
  InspectApricityCustomCommandOptions,
  ListApricityCustomCommandsOptions,
  ApricityCustomCommandInspection,
} from "./custom-commands.js";
export { createModelAdapter } from "./model-factory.js";
export type { CreateModelAdapterOptions } from "./model-factory.js";
export {
  createDefaultProviderEndpointRoutingPort,
  resolveProcessProviderEndpointRoutingPort,
} from "./provider-endpoint-routing.js";
export type {
  CreateDefaultProviderEndpointRoutingPortOptions,
  ResolveProcessProviderEndpointRoutingPortOptions,
} from "./provider-endpoint-routing.js";
export { startProcessProviderRegistryRuntime } from "./app/process-provider-registry-runtime.js";
export type { ProcessProviderRegistryRuntimeOptions } from "./app/process-provider-registry-runtime.js";
export {
  addApricityPluginMarketplace,
  getApricityPluginsOverview,
  installApricityMarketplacePlugin,
  listApricityPlugins,
  removeApricityPluginMarketplace,
  resolveApricityPlugins,
  setApricityPluginEnabled,
  uninstallApricityMarketplacePlugin,
  updateApricityMarketplacePlugin,
  updateApricityPluginMarketplace,
  validateApricityPluginPath,
} from "./plugins.js";
export type {
  AddApricityMarketplaceOptions,
  InstallApricityMarketplacePluginOptions,
  ListApricityPluginsOptions,
  RemoveApricityMarketplaceOptions,
  ResolveApricityPluginsOptions,
  SetApricityPluginEnabledOptions,
  SetApricityPluginEnabledResult,
  UninstallApricityMarketplacePluginOptions,
  UpdateApricityMarketplaceOptions,
  UpdateApricityMarketplacePluginOptions,
  ValidateApricityPluginPathOptions,
  ApricityAvailablePluginData,
  ApricityInstalledPluginData,
  ApricityMarketplaceSummaryData,
  ApricityMarketplaceUpdateData,
  ApricityPluginInstallData,
  ApricityPluginUpdateData,
  ApricityPluginsOverviewData,
} from "./plugins.js";
export { runApricityProtocolAgent } from "./apricity-protocol-entrypoint.js";
// Exposed for the CLI's --output-format stream-json: it needs the same event
// shape the protocol server emits, rather than inventing a second one.
export { mapSessionEvent } from "./apricity-protocol/session-mapper.js";
export { prepareApricityTelemetryEnv, shutdownApricityTelemetry } from "./telemetry-bootstrap.js";
export type { SessionTranscriptMessage, SessionTranscriptPart } from "./session-transcript.js";
export { listApricitySessions, resolveLatestSession } from "./sessions.js";
export { inspectApricitySkill, listApricitySkills } from "./skills.js";
export type {
  InspectApricitySkillOptions,
  ListApricitySkillsOptions,
  ApricitySkillInspection,
} from "./skills.js";
// Exposed for the CLI's headless slash routing: it must decide "is this a real
// custom command?" with the *same* reserved-name gate the app facade's
// customCommandPromptResolver applies, or the two disagree and a reserved name
// reaches the model as literal prompt text. See prompt-command.ts.
export { isReservedApricitySlashCommandName } from "./slash-command-surface.js";
export {
  grantWorkspaceHookTrust,
  inspectWorkspaceHookTrust,
  revokeWorkspaceHookTrustCli,
} from "./workspace-hook-trust-cli.js";
export type {
  WorkspaceHookTrustCliItem,
  WorkspaceHookTrustCliStatus,
  WorkspaceHookTrustCliTarget,
} from "./workspace-hook-trust-cli.js";

export {
  createOfficialPluginPreparation,
  type OfficialPluginPreparation,
} from "./app/bundled-plugins.js";
// 嵌入式调用复用产品请求装配，避免来源头与网络配置漂移。
export { createRuntimeAiSdkModelExecutionConfig } from "./model-config.js";
