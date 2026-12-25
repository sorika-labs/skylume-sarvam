export interface ComputerUseRuntimeContext {
  sessionId: string;
  runtimeScope?: "main" | "subagent";
  workspaceKey: string;
  workspacePath?: string;
  workspaceIdentity?: string;
  remoteSessionId?: string;
  turnId?: string;
  actionTitle?: string;
  clientMode?: "web-remote-replayable" | "desktop-continuous";
  deliveryKind?: "web-remote-replayable" | "desktop-continuous";
  trace?: {
    traceId?: string;
    spanId?: string;
    parentSpanId?: string;
  };
  [key: string]: unknown;
}

export interface ComputerUseRuntime {
  execute(request: {
    toolName?: string;
    arguments?: unknown;
    context?: ComputerUseRuntimeContext;
    signal?: AbortSignal;
    [key: string]: unknown;
  }): Promise<{
    content: Array<{ type: "text"; text: string }>;
    isError?: boolean;
    _meta?: Record<string, unknown>;
    [key: string]: unknown;
  }>;
  close(): Promise<void>;
}

const CUA_UNAVAILABLE_MESSAGE = "Computer Use is unavailable in local mode.";

export function createComputerUseRuntime(_options?: unknown): ComputerUseRuntime {
  return {
    async execute() {
      return {
        isError: true,
        content: [{ type: "text", text: CUA_UNAVAILABLE_MESSAGE }],
      };
    },
    async close() {},
  };
}
