import type { ApricitySessionStateSnapshot } from "@apricity/shared";
import { createServiceLogger } from "#src/logger/serviceLogger.js";
import { repairImportedClaudeSessionSnapshot } from "#src/session/claude-native/importedClaudeHistoryRepair.js";
import type { IApricityAgentService } from "#src/apricity-agent/apricityAgent.js";
import type {
  ApricitySessionReadParams,
  ApricitySessionResumeParams,
} from "#src/apricity-session/apricitySession.js";

const logger = createServiceLogger("apricity-session-service");

export async function repairEmptyImportedClaudeSessionSnapshot(params: {
  agentService: IApricityAgentService;
  snapshot: ApricitySessionStateSnapshot;
  target: ApricitySessionResumeParams | ApricitySessionReadParams;
}): Promise<ApricitySessionStateSnapshot> {
  const repaired = await repairImportedClaudeSessionSnapshot({
    snapshot: params.snapshot,
    target: {
      workspacePath: params.target.workspacePath,
      workspaceIdentity: params.target.workspaceIdentity,
      taskId: params.target.sessionId,
      ...("mcpServers" in params.target && params.target.mcpServers
        ? { mcpServers: params.target.mcpServers }
        : {}),
    },
    createSession: (input) => params.agentService.createSession(input),
    onRepair: (history) => {
      logger.warn(
        undefined,
        `[apricity-session-service] Claude 导入 session 历史异常，按 ${history.source} 回填 taskId=${params.target.sessionId}`,
      );
    },
  });
  return repaired ?? params.snapshot;
}
