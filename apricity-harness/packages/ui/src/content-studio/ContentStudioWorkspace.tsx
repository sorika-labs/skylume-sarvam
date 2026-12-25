import { ArrowLeft, Film, Plus, Trash2 } from "lucide-react";
import { useEffect } from "react";
import { ContentStudioView } from "./ContentStudioView.js";
import { useContentStudioStore } from "./contentStudioStore.js";

export interface ContentStudioWorkspaceProps {
  onBackToWorkspace: () => void;
}

/**
 * Full-screen Content Studio workspace inside Apricity (ZCode base).
 * Keeps its own clean left history rail so the coding IDE sidebar & state remain untouched.
 */
export function ContentStudioWorkspace({ onBackToWorkspace }: ContentStudioWorkspaceProps) {
  const {
    projects,
    activeProjectId,
    loaded,
    loadStudio,
    selectProject,
    newProject,
    removeProject,
  } = useContentStudioStore();

  useEffect(() => {
    if (!loaded) {
      void loadStudio();
    }
  }, [loaded, loadStudio]);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
      <aside className="flex w-64 shrink-0 flex-col border-r border-border bg-sidebar">
        <div className="flex h-14 items-center justify-between border-b border-border px-3">
          <button
            type="button"
            onClick={onBackToWorkspace}
            className="flex h-10 flex-1 items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-foreground transition-colors hover:bg-hover"
          >
            <ArrowLeft className="size-4 shrink-0 text-foreground-subtle" />
            <span className="truncate">Back to Coding</span>
          </button>
        </div>

        <div className="p-3">
          <button
            type="button"
            onClick={newProject}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-border bg-card text-sm font-medium text-foreground transition-colors hover:border-border-hover hover:bg-surface-hover"
          >
            <Plus className="size-4 shrink-0" />
            <span>New clip</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-3">
          {projects.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-foreground-subtlest">
              No clips yet
            </div>
          ) : (
            <ul className="space-y-1">
              {projects.map((p) => {
                const isActive = p.id === activeProjectId;
                return (
                  <li key={p.id} className="group relative flex items-center">
                    <button
                      type="button"
                      onClick={() => selectProject(p.id)}
                      className={`flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 py-2 pr-9 text-left transition-colors ${
                        isActive
                          ? "bg-selected text-foreground"
                          : "text-foreground-subtle hover:bg-hover hover:text-foreground"
                      }`}
                    >
                      <Film className="size-4 shrink-0 opacity-70" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium leading-tight">{p.title}</div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] tabular-nums text-foreground-subtlest">
                          <span>
                            {p.startLabel}–{p.endLabel}
                          </span>
                          {p.jobStatus === "failed" ? (
                            <span className="text-red-500">Failed</span>
                          ) : p.jobStatus === "running" ? (
                            <span>{Math.round(p.progressPct)}%</span>
                          ) : null}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${p.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void removeProject(p.id);
                      }}
                      className="absolute right-1.5 flex size-8 items-center justify-center rounded-md text-foreground-subtlest opacity-0 transition-opacity hover:bg-surface-hover hover:text-foreground group-hover:opacity-100"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>

      <main className="min-w-0 flex-1 overflow-y-auto bg-background">
        <ContentStudioView />
      </main>
    </div>
  );
}
