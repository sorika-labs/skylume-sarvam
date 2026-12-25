import type {
  ModelSelection,
  ApricityAgentMcpServer,
  ApricityAutomationScheduleRule,
  ApricityMcpListMode,
} from "@apricity/shared";
import type { McpAppsAppToolCallResult, McpAppsAppToolDescriptor } from "@apricity/shared/mcp-apps";

export interface ApricityAgentWorkspaceTarget {
  workspacePath: string;
  workspaceIdentity?: string;
  /** 远程 workspace 的运行时会话身份；只用于隔离/路由，不能替代 workspacePath。 */
  remoteSessionId?: string;
}

export interface ApricityAgentPluginMutationTarget extends ApricityAgentWorkspaceTarget {
  /** 仅 Host 观测使用；不会传给 CLI。 */
  telemetry?: {
    entry?:
      | "store_list"
      | "store_detail"
      | "side_pane_market"
      | "recommended_prompt"
      | "recommended_ui"
      | "component_settings";
    client_kind?: "desktop" | "mobile";
    trigger?: "user" | "automatic" | "dependency" | "restore" | "sync";
  };
}

export interface ApricityAgentPluginViewParams extends ApricityAgentWorkspaceTarget {
  configScope?: "user" | "workspace";
}

export interface ApricityAgentListMcpServerStatusesParams extends ApricityAgentWorkspaceTarget {
  mcpServers?: ApricityAgentMcpServer[];
  mode?: ApricityMcpListMode;
}

export interface ApricityAgentAddPluginMarketplaceParams extends ApricityAgentPluginMutationTarget {
  dryRun?: boolean;
  operationId?: string;
  source: string;
}

export interface ApricityAgentRemovePluginMarketplaceParams extends ApricityAgentPluginMutationTarget {
  marketplace: string;
}

export interface ApricityAgentUpdatePluginMarketplaceParams extends ApricityAgentPluginMutationTarget {
  marketplace?: string;
  operationId?: string;
}

export interface ApricityAgentInstallPluginParams extends ApricityAgentPluginMutationTarget {
  dryRun?: boolean;
  marketplace: string;
  operationId?: string;
  pluginName: string;
  scope?: "user" | "workspace";
}

export interface ApricityAgentCancelPluginOperationParams {
  operationId: string;
}

export interface ApricityAgentUninstallPluginParams extends ApricityAgentPluginMutationTarget {
  marketplace?: string;
  pluginId?: string;
  pluginName?: string;
  removeCache?: boolean;
}

export interface ApricityAgentUpdatePluginParams extends ApricityAgentPluginMutationTarget {
  pluginId?: string;
  marketplace?: string;
}

export interface ApricityAgentRestoreBuiltinPluginParams extends ApricityAgentPluginMutationTarget {
  pluginId: string;
}

export interface ApricityAgentConfigurePluginParams extends ApricityAgentPluginMutationTarget {
  clearOptionKeys?: string[];
  dryRun?: boolean;
  options: Record<string, unknown>;
  pluginId: string;
  scope?: "user" | "workspace";
}

export interface ApricityAgentResetPluginConfigParams extends ApricityAgentPluginMutationTarget {
  pluginId: string;
  scope?: "user" | "workspace";
}

export interface ApricityAgentValidatePluginParams extends ApricityAgentWorkspaceTarget {
  marketplace?: string;
  pluginName?: string;
  source?: string;
}

export interface ApricityAgentDescribePluginParams extends ApricityAgentWorkspaceTarget {
  marketplace: string;
  pluginName: string;
}

export interface ApricityAgentSetPluginEnabledParams extends ApricityAgentPluginMutationTarget {
  enabled: boolean;
  operationId?: string;
  pluginId: string;
  scope?: "user" | "workspace";
}

/** 信任或撤销项目 `plugins.dirs` 声明的目录插件（docs/plugins/workspace-plugin-dir-trust.md）。 */
export interface ApricityAgentSetWorkspacePluginTrustParams extends ApricityAgentWorkspaceTarget {
  pluginRoot: string;
  declarationDigest: string;
  trusted: boolean;
}

// Plugin 对话引用 catalog：
// 带 sessionId → session-owned 冻结 catalog（必须路由到持有该 session 的 workspace client）；
// 不带 → workspace 当前 catalog（新建草稿 Picker）。
export interface ApricityAgentPluginReferenceCatalogParams extends ApricityAgentWorkspaceTarget {
  sessionId?: string;
}

// Composer Skill catalog：与 Plugin 引用相同，以 sessionId 区分 workspace 当前目录和
// resident Session runtime 快照；不参与 Settings 管理目录。
export interface ApricityAgentSkillReferenceCatalogParams extends ApricityAgentWorkspaceTarget {
  sessionId?: string;
}

/** 插件 UI：UI 发起的 `ui://` 资源读取。 */
export interface ApricityAgentReadMcpResourceParams extends ApricityAgentWorkspaceTarget {
  instance: import("@apricity/shared/mcp-apps").McpAppInstance;
  sessionId: string;
  pluginId: string;
  serverName: string;
  uri: string;
}

/** 插件 UI 页面发起的 `resources/read`；参数与 readMcpResource 同形，结果受 8 MiB 与 mimeType 白名单约束。 */
export type ApricityAgentReadMcpResourceForUiParams = ApricityAgentReadMcpResourceParams;

/** 插件 UI：UI 回调本插件工具；不进审批流，归属由 agent 侧 catalog fail closed。 */
export interface ApricityAgentCallMcpToolForUiParams extends ApricityAgentWorkspaceTarget {
  instance: import("@apricity/shared/mcp-apps").McpAppInstance;
  sessionId: string;
  pluginId: string;
  serverName: string;
  toolName: string;
  arguments?: Record<string, unknown>;
  /** 宿主生成的调用 id，配合 cancelMcpToolCallForUi。 */
  callId: string;
}
/** 插件 UI 页面发起的 resources/list、resources/templates/list、subscribe、unsubscribe。 */
export interface ApricityAgentListMcpResourcesForUiParams extends ApricityAgentWorkspaceTarget {
  instance: import("@apricity/shared/mcp-apps").McpAppInstance;
  sessionId: string;
  pluginId: string;
  serverName: string;
  cursor?: string;
}
/** App-Provided Tools：实例身份 = 会话 + 沙箱作用域 + 代际。 */
export interface ApricityAgentAppToolInstanceForUiParams extends ApricityAgentWorkspaceTarget {
  instance: import("@apricity/shared/mcp-apps").McpAppInstance;
  sessionId: string;
  pluginId: string;
  serverName: string;
  scopeId: string;
  generation: number;
}
export interface ApricityAgentRegisterAppToolsForUiParams extends ApricityAgentAppToolInstanceForUiParams {
  tools: McpAppsAppToolDescriptor[];
}
export interface ApricityAgentAppToolCallForUiParams extends ApricityAgentAppToolInstanceForUiParams {
  callId: string;
}
export interface ApricityAgentResolveAppToolCallForUiParams extends ApricityAgentAppToolCallForUiParams {
  result?: McpAppsAppToolCallResult;
  error?: { message: string };
}
export interface ApricityAgentMcpResourceSubscriptionForUiParams extends ApricityAgentWorkspaceTarget {
  instance: import("@apricity/shared/mcp-apps").McpAppInstance;
  sessionId: string;
  pluginId: string;
  serverName: string;
  scopeId: string;
  generation: number;
  uri: string;
}
export interface ApricityAgentCancelMcpToolCallForUiParams extends ApricityAgentWorkspaceTarget {
  instance: import("@apricity/shared/mcp-apps").McpAppInstance;
  sessionId: string;
  pluginId: string;
  serverName: string;
  callId: string;
}
export interface ApricityAgentResolveSuggestedPluginReferenceParams extends ApricityAgentWorkspaceTarget {
  stableId: string;
  operationId: string;
  clientMode: "desktop-continuous" | "web-remote-replayable";
  deliveryKind: "desktop-continuous" | "web-remote-replayable";
}

// ---- 定时任务(automation)管理参数 ----

export interface ApricityAgentCreateAutomationParams extends ApricityAgentWorkspaceTarget {
  projectId?: string | null;
  title: string;
  cronExpr: string;
  relativeDelayMinutes?: number;
  prompt: string;
  modelSelection?: ModelSelection;
  mode?: string;
  recurring?: boolean;
  maxRuns?: number;
  endAt?: number;
  scheduleRule?: ApricityAutomationScheduleRule;
}

export interface ApricityAgentUpdateAutomationParams extends ApricityAgentWorkspaceTarget {
  automationId: string;
  title?: string;
  cronExpr?: string;
  prompt?: string;
  modelSelection?: ModelSelection | null;
  mode?: string | null;
  recurring?: boolean;
  maxRuns?: number | null;
  endAt?: number | null;
  scheduleRule?: ApricityAutomationScheduleRule | null;
  scheduleEditedByUser?: boolean;
}

export interface ApricityAgentAutomationIdParams extends ApricityAgentWorkspaceTarget {
  automationId: string;
}

export interface ApricityAgentSetAutomationEnabledParams extends ApricityAgentWorkspaceTarget {
  automationId: string;
  enabled: boolean;
}

export interface ApricityAgentDeleteAutomationRunParams extends ApricityAgentWorkspaceTarget {
  runId: string;
}
