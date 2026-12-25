import type { ApricityPersistedMessage, ApricityTaskPersistStatus } from "@apricity/shared";

/** 导入来源身份：外部原生 CLI（Claude Code），与 agent runtime 的 ApricityProvider 无关。 */
export type ClaudeNativeImportSourceProvider = "claude";

export interface ClaudeNativeImportedSessionSource {
  provider: ClaudeNativeImportSourceProvider;
  sessionId: string;
  workspacePath: string;
  sourcePath: string;
  createdAt: number;
  updatedAt: number;
  title?: string;
  model?: string;
  status?: ApricityTaskPersistStatus;
  migrationSource?: "claudeCode";
  messages: ApricityPersistedMessage[];
}
