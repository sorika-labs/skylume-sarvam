import type { TuiReadClipboardImage, TuiWriteClipboardText } from "@apricity/tui";
import type { UiLocale } from "@apricity/i18n";
import type { Logger } from "@apricity/contracts";
import type {
  createManagedCdpBrowserRuntime,
  ManagedCdpBrowserRuntimeOptions,
} from "@apricity/adapters/browser";
import type {
  createDefaultProviderEndpointRoutingPort,
  createModelAdapter,
  createApricityApp,
  CreateDefaultProviderEndpointRoutingPortOptions,
  CreateModelAdapterOptions,
  configureCodingPlanApiKey,
  ConfigureCodingPlanApiKeyOptions,
  inspectApricitySkill,
  inspectWorkspaceHookTrust,
  grantWorkspaceHookTrust,
  revokeWorkspaceHookTrustCli,
  inspectApricityCustomCommand,
  InspectApricityCustomCommandOptions,
  InspectApricitySkillOptions,
  loginApricityCli,
  loginBigmodelCodingPlan,
  LoginBigmodelCodingPlanOptions,
  LoginApricityCliOptions,
  listApricityCustomCommands,
  ListApricityCustomCommandsOptions,
  loadApricityCustomCommand,
  listApricitySessions,
  listApricitySkills,
  ListApricitySessionsOptions,
  ListApricitySkillsOptions,
  logoutApricityCli,
  LogoutApricityCliOptions,
  resolveLatestSession,
  ResolveLatestSessionOptions,
  RunApricityProtocolAgentOptions,
  prepareApricityTelemetryEnv,
  startProcessProviderRegistryRuntime,
  shutdownApricityTelemetry,
  ApricityAppOptions,
} from "@apricity/bootstrap";
import type { CliEnv, DotenvLoadResult, LoadCliDotenvOptions } from "./env.js";
import type { PluginsCommandOverrides } from "./plugins-command.js";
import type { CliShutdownProcess } from "./shutdown.js";
import type { resolveWorkspaceGitBranch } from "./tui-workspace-git.js";

export type BootstrapModule = typeof import("@apricity/bootstrap");

export interface RunDependencies extends PluginsCommandOverrides {
  migrateStorage?: () => Promise<import("@apricity/shared/sqlite-migrations").MigrationResult>;
  protocolLifecycle?: RunApricityProtocolAgentOptions["lifecycle"];
  protocolInput?: NodeJS.ReadableStream;
  createManagedCdpBrowserRuntime?: (
    options?: ManagedCdpBrowserRuntimeOptions,
  ) => ReturnType<typeof createManagedCdpBrowserRuntime>;
  createModelAdapter?: (
    options?: CreateModelAdapterOptions,
  ) => ReturnType<typeof createModelAdapter>;
  createProviderEndpointRoutingPort?: (
    options: CreateDefaultProviderEndpointRoutingPortOptions,
  ) => ReturnType<typeof createDefaultProviderEndpointRoutingPort>;
  createApricityApp?: (
    options?: ApricityAppOptions,
  ) => Awaited<ReturnType<typeof createApricityApp>> | ReturnType<typeof createApricityApp>;
  /**
   * Session-event shaper for --output-format stream-json. Defaults to the
   * bootstrap module's, which is also what the protocol server uses; injectable
   * so a caller that supplies its own `createApricityApp` (tests, embedders) can
   * still stream, since the bootstrap module is not loaded on that path.
   */
  mapSessionEvent?: BootstrapModule["mapSessionEvent"];
  cwd?: () => string;
  env?: CliEnv;
  inspectSkill?: (options: InspectApricitySkillOptions) => ReturnType<typeof inspectApricitySkill>;
  inspectWorkspaceHookTrust?: typeof inspectWorkspaceHookTrust;
  grantWorkspaceHookTrust?: typeof grantWorkspaceHookTrust;
  revokeWorkspaceHookTrustCli?: typeof revokeWorkspaceHookTrustCli;
  inspectCustomCommand?: (
    options: InspectApricityCustomCommandOptions,
  ) => ReturnType<typeof inspectApricityCustomCommand>;
  loginApricityCli?: (options?: LoginApricityCliOptions) => ReturnType<typeof loginApricityCli>;
  loginBigmodelCodingPlan?: (
    options?: LoginBigmodelCodingPlanOptions,
  ) => ReturnType<typeof loginBigmodelCodingPlan>;
  configureCodingPlanApiKey?: (
    options: ConfigureCodingPlanApiKeyOptions,
  ) => ReturnType<typeof configureCodingPlanApiKey>;
  loadDotenv?: (options?: LoadCliDotenvOptions) => DotenvLoadResult;
  prepareApricityTelemetryEnv?: typeof prepareApricityTelemetryEnv;
  projectConfigPath?: string;
  listSessions?: (options: ListApricitySessionsOptions) => ReturnType<typeof listApricitySessions>;
  listCustomCommands?: (
    options: ListApricityCustomCommandsOptions,
  ) => ReturnType<typeof listApricityCustomCommands>;
  loadCustomCommand?: (
    options: InspectApricityCustomCommandOptions,
  ) => ReturnType<typeof loadApricityCustomCommand>;
  // headless slash 路由要和 app facade 的保留名 gate 用同一个判据；默认取 bootstrap 的，
  // 注入点只为让单测不必拉起整个 bootstrap 模块。见 prompt-command.ts。
  isReservedSlashCommandName?: BootstrapModule["isReservedApricitySlashCommandName"];
  listSkills?: (options: ListApricitySkillsOptions) => ReturnType<typeof listApricitySkills>;
  logger?: Logger;
  readClipboardImage?: TuiReadClipboardImage;
  writeClipboardText?: TuiWriteClipboardText;
  resolveLatestSession?: (
    options: ResolveLatestSessionOptions,
  ) => ReturnType<typeof resolveLatestSession>;
  resolveWorkspaceGitBranch?: typeof resolveWorkspaceGitBranch;
  logoutApricityCli?: (options?: LogoutApricityCliOptions) => ReturnType<typeof logoutApricityCli>;
  runApricityProtocolAgent?: (options?: RunApricityProtocolAgentOptions) => Promise<void>;
  runTui?: typeof import("@apricity/tui").runTui;
  skipUserConfig?: boolean;
  userConfigPath?: string;
  exitProcess?: (code: number) => void;
  shutdownCleanupTimeoutMs?: number;
  shutdownProcess?: CliShutdownProcess;
  startProcessProviderRegistryRuntime?: typeof startProcessProviderRegistryRuntime;
  shutdownApricityTelemetry?: typeof shutdownApricityTelemetry;
}

export type CliPermissionMode = "build" | "plan" | "edit" | "yolo" | "guarded";
export type CliRuntimeMode = CliPermissionMode | "auto";

export interface CliModeState {
  current?: CliRuntimeMode;
  override?: CliPermissionMode;
}

export interface CliTargetRequest {
  objective: string;
  replaceExisting: boolean;
}

export type ModeCapableApp = Awaited<ReturnType<typeof createApricityApp>> & {
  getMode?: () => CliRuntimeMode;
  setLocale?: (locale: UiLocale) => Promise<{ locale: "en-US" | "zh-CN" }>;
  setMode?: (mode: CliRuntimeMode) => Promise<{ mode: CliRuntimeMode }>;
};

export interface CliResumeRequest {
  continueSession: boolean;
  resumeSessionId?: string;
}
