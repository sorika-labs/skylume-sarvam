import type { ApricitySessionStateSnapshot } from "@apricity/shared";
import type {
  ApricitySessionWorkspaceTarget,
  ApricityTaskTarget,
} from "#src/apricity-session/apricitySession.js";

function getWorkspaceKey(target: ApricitySessionWorkspaceTarget): string {
  return target.workspaceIdentity?.trim() || target.workspacePath;
}

function getSessionScopedKey(target: ApricityTaskTarget): string {
  return `${getWorkspaceKey(target)}\0${target.sessionId}`;
}

export function createApricityDeferredDraftRegistry() {
  const sessionKeys = new Set<string>();

  return {
    remember(params: ApricitySessionWorkspaceTarget, snapshot: ApricitySessionStateSnapshot): void {
      sessionKeys.add(
        getSessionScopedKey({
          workspacePath: snapshot.session.workspace.workspacePath,
          workspaceIdentity:
            snapshot.session.workspace.workspaceIdentity ?? params.workspaceIdentity,
          sessionId: snapshot.session.sessionId,
        }),
      );
    },

    has(target: ApricityTaskTarget): boolean {
      return sessionKeys.has(getSessionScopedKey(target));
    },

    forget(target: ApricityTaskTarget): void {
      sessionKeys.delete(getSessionScopedKey(target));
    },
  };
}
