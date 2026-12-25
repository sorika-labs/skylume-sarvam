/**
 * Apricity Agent Slash Commands 便捷 hook
 *
 * 返回当前 workspace 下 Agent 广播的可用 slash commands 列表。
 */
import { useApricitySessionStore, selectWorkspaceApricityState } from "../store/apricitySessionStore.js";

export function useSlashCommands(workspacePath: string, workspaceIdentity?: string) {
  return useApricitySessionStore(
    (state) => selectWorkspaceApricityState(state, workspacePath, workspaceIdentity).slashCommands,
  );
}
