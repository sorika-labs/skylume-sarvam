import { ServiceChannels } from "@apricity/shared";
import type {
  TraceId,
  ApricityAgentMcpServer,
  ApricityDeliveryKind,
  ApricityMessageWithParts,
  ModelSelection,
  ApricityPermissionRequestParams,
  ApricityProviderRuntimeHeadersRequestParams,
  ApricityUserInputRequestParams,
  ApricityUserInputResponse,
  ApricitySessionInfo,
  ApricitySessionImportHistory,
  ApricitySessionEvent,
  ApricitySessionMode,
  ApricitySessionPersistence,
  ApricitySessionStateSnapshot,
  ApricityStateUpdatedNotification,
  ApricityWorkspacePresentation,
} from "@apricity/shared";
import { createServiceDescriptor } from "#src/descriptors.js";
import type { ProviderRuntimeHeadersUiResponse } from "#src/apricity-agent/apricityAgent.js";

export interface ApricitySessionWorkspaceTarget {
  workspacePath: string;
  workspaceIdentity?: string;
  remoteSessionId?: string;
}

export type ApricitySessionReadWorkspacePresentationParams = ApricitySessionWorkspaceTarget;

export interface ApricityTaskTarget extends ApricitySessionWorkspaceTarget {
  sessionId: string;
}

export interface ApricitySessionCreateParams extends ApricitySessionWorkspaceTarget {
  /** 仅导入事务使用的预分配 ID；普通新会话继续由 Agent 分配。 */
  sessionId?: string;
  sessionTraceId?: TraceId;
  parentSessionId?: string;
  mode?: ApricitySessionMode;
  model?: ModelSelection;
  persistence?: ApricitySessionPersistence;
  thoughtLevel?: string;
  mcpServers?: ApricityAgentMcpServer[];
  importedHistory?: ApricitySessionImportHistory;
}

export interface ApricitySessionResumeParams extends ApricityTaskTarget {
  model?: ModelSelection;
  thoughtLevel?: string;
  mcpServers?: ApricityAgentMcpServer[];
  /**
   * 默认广播 resume 得到的历史快照，并让 shadow 订阅请求初始 snapshot。
   * 续聊发送前的 runtime 预恢复会关闭它，避免旧终态快照覆盖本地已开始的新输入运行态。
   */
  broadcastSnapshot?: boolean;
}

export interface ApricitySessionListParams extends ApricitySessionWorkspaceTarget {
  limit?: number;
}

export interface ApricitySessionReadParams extends ApricityTaskTarget {
  deliveryKind?: ApricityDeliveryKind;
  messageLimit?: number;
  afterSeq?: number;
}

export interface ApricitySessionMessagesParams extends ApricityTaskTarget {
  afterMessageId?: string;
  limit?: number;
}

export interface ApricitySessionEventsParams extends ApricityTaskTarget {
  afterSeq?: number;
  limit?: number;
}

export interface ApricitySessionSetModelParams extends ApricityTaskTarget {
  model: ModelSelection;
  expectedRevision?: number;
  persistAsWorkspaceLastUsed?: boolean;
}

export interface ApricitySessionSetThoughtLevelParams extends ApricityTaskTarget {
  thoughtLevel?: string;
  expectedRevision?: number;
  persistAsWorkspaceLastUsed?: boolean;
}

export interface ApricitySessionSetModeParams extends ApricityTaskTarget {
  mode: ApricitySessionMode;
  expectedRevision?: number;
}

export interface ApricitySessionRespondProviderRuntimeHeadersParams extends ApricityTaskTarget {
  requestId: string;
  response: ProviderRuntimeHeadersUiResponse;
}

export interface ApricitySessionSubscribeParams extends ApricityTaskTarget {
  deliveryKind: ApricityDeliveryKind;
  afterSeq?: number;
  includeSnapshot?: boolean;
  eventCoalescing?: {
    mode: "background-summary";
    intervalMs?: number;
  };
}

export type ApricitySessionServiceEvent =
  | { type: "session.event"; event: ApricitySessionEvent }
  | { type: "state.updated"; notification: ApricityStateUpdatedNotification }
  | { type: "permission.request"; request: ApricityPermissionRequestParams }
  | { type: "userInput.request"; request: ApricityUserInputRequestParams }
  | {
      type: "userInput.response";
      requestId: string;
      response: ApricityUserInputResponse;
    }
  | { type: "providerRuntimeHeaders.request"; request: ApricityProviderRuntimeHeadersRequestParams }
  | { type: "snapshot"; snapshot: ApricitySessionStateSnapshot };

export interface ApricitySessionInitializeResult {
  available: boolean;
  workspaceKey: string;
  protocolName?: string;
  protocolVersion?: number;
  transportKind?: "stdio" | "websocket";
  reason?: string;
  reasonCode?: "provider_not_ready";
}

export interface ApricitySessionWorkspaceRuntimeIdentity {
  generation: number;
  identity: string;
  processId?: number;
  workspaceKey: string;
}

export interface IApricitySessionService {
  initializeWorkspace(params: ApricitySessionWorkspaceTarget): Promise<ApricitySessionInitializeResult>;
  getWorkspaceRuntimeIdentity(
    params: ApricitySessionWorkspaceTarget,
  ): Promise<ApricitySessionWorkspaceRuntimeIdentity>;
  readWorkspacePresentation(
    params: ApricitySessionReadWorkspacePresentationParams,
  ): Promise<ApricityWorkspacePresentation>;
  createSession(params: ApricitySessionCreateParams): Promise<ApricitySessionStateSnapshot>;
  resumeSession(params: ApricitySessionResumeParams): Promise<ApricitySessionStateSnapshot>;
  listSessions(params: ApricitySessionListParams): Promise<ApricitySessionInfo[]>;
  readSession(params: ApricitySessionReadParams): Promise<ApricitySessionStateSnapshot>;
  readSessionMessages(params: ApricitySessionMessagesParams): Promise<ApricityMessageWithParts[]>;
  readSessionEvents(params: ApricitySessionEventsParams): Promise<ApricitySessionEvent[]>;
  promoteDeferredDraftSession(params: ApricityTaskTarget): Promise<void>;
  closeSession(params: ApricityTaskTarget): Promise<void>;
  closeDeferredDraftSession(params: ApricityTaskTarget): Promise<boolean>;
  setModel(params: ApricitySessionSetModelParams): Promise<ApricitySessionStateSnapshot>;
  setThoughtLevel(params: ApricitySessionSetThoughtLevelParams): Promise<ApricitySessionStateSnapshot>;
  setMode(params: ApricitySessionSetModeParams): Promise<ApricitySessionStateSnapshot>;
  respondProviderRuntimeHeaders(
    params: ApricitySessionRespondProviderRuntimeHeadersParams,
  ): Promise<void>;
  // M5 删波次 2：onDynamicSessionEvent（旧 session/subscribe 词表的 renderer 订阅面）
  // 已删除——v4 UI 走 agentService 的 conversation/sessions-index 帧通道，
  // 该方法在 renderer 侧已无任何调用者（grep packages/ui packages/desktop 为零）。
}

export const IApricitySessionService = createServiceDescriptor<IApricitySessionService>(
  ServiceChannels.ApricitySession,
);
