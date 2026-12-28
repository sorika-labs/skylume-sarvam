import { ArrowLeft, Film, PlaySquare, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { ApricityBrandMark } from "@/ApricityBrandMark.js";
import { isDesktopRuntime } from "@/lib/interfaceMode.js";
import { useApricityStoreWithDefault } from "@/store/StoreProvider.js";
import { ContentStudioView } from "./ContentStudioView.js";
import { useContentStudioStore } from "./contentStudioStore.js";
import { LaunchVideoView } from "./LaunchVideoView.js";
import type { LaunchVideoJob } from "./launchVideoApi.js";

export interface ContentStudioWorkspaceProps {
  onBackToWorkspace: () => void;
}

/**
 * Full-screen Content Studio workspace inside Apricity.
 * Houses both Clips (captioning + dubbing) and Launch Video (motion templates).
 */
export function ContentStudioWorkspace({ onBackToWorkspace }: ContentStudioWorkspaceProps) {
  const interfaceMode = useApricityStoreWithDefault((state) => state.interfaceMode, "office");
  const backLabel = isDesktopRuntime() && interfaceMode === "coding" ? "Back to Code" : "Back to Work";
  const [section, setSection] = useState<"clips" | "launch">("clips");
  const [launchJobs, setLaunchJobs] = useState<LaunchVideoJob[]>([]);
  const [activeLaunchJobId, setActiveLaunchJobId] = useState<string | null>(null);
  const {
    projects,
    activeProjectId,
    loadStudio,
    selectProject,
    newProject,
    removeProject,
  } = useContentStudioStore();

  useEffect(() => {
    void loadStudio();
    const onAuthChange = () => {
      void loadStudio();
    };
    window.addEventListener("apricity-auth-change", onAuthChange);
    return () => {
      window.removeEventListener("apricity-auth-change", onAuthChange);
    };
  }, [loadStudio]);

  return (
    <div
      data-content-studio-active="true"
      className="flex h-dvh w-full flex-col overflow-hidden bg-background text-foreground md:flex-row"
    >
      <aside className="flex w-full shrink-0 flex-col border-b border-border bg-sidebar md:w-64 md:border-b-0 md:border-r">
        <div className="flex h-14 shrink-0 items-center justify-between px-2.5 [app-region:drag]">
          <div className="[app-region:no-drag]">
            <ApricityBrandMark onClick={onBackToWorkspace} />
          </div>
          <button
            type="button"
            onClick={onBackToWorkspace}
            className="flex h-9 items-center gap-1.5 rounded-[10px] px-2.5 text-[13px] font-medium text-foreground-subtle [app-region:no-drag] hover:bg-hover hover:text-foreground md:hidden"
          >
            <ArrowLeft className="size-4 shrink-0" />
            <span>Back</span>
          </button>
        </div>

        <div className="flex flex-col gap-2 px-2.5 pb-3 pt-1">
          <button
            type="button"
            onClick={onBackToWorkspace}
            className="hidden h-9 w-full items-center gap-2 rounded-[10px] px-2.5 text-[13.5px] font-medium text-foreground-subtle transition-[background-color,color,transform] duration-100 hover:bg-hover hover:text-foreground active:scale-[0.985] md:flex"
          >
            <ArrowLeft className="size-4 shrink-0" />
            <span className="truncate">{backLabel}</span>
          </button>

          <div
            role="tablist"
            aria-label="Content Studio mode"
            className="grid grid-cols-2 gap-1 rounded-[10px] border border-border bg-background/70 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={section === "clips"}
              onClick={() => setSection("clips")}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-[7px] text-[13px] font-medium transition-[background-color,color] duration-100 cursor-pointer ${
                section === "clips"
                  ? "bg-card text-foreground shadow-[0_1px_2px_rgb(0_0_0/6%)]"
                  : "text-foreground-subtle hover:text-foreground"
              }`}
            >
              <Film className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Clips</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={section === "launch"}
              onClick={() => setSection("launch")}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-[7px] text-[13px] font-medium transition-[background-color,color] duration-100 cursor-pointer ${
                section === "launch"
                  ? "bg-card text-foreground shadow-[0_1px_2px_rgb(0_0_0/6%)]"
                  : "text-foreground-subtle hover:text-foreground"
              }`}
            >
              <PlaySquare className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Launch</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              if (section === "launch") {
                setActiveLaunchJobId(null);
              } else {
                newProject();
              }
            }}
            className="flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-border bg-card text-[13.5px] font-medium text-foreground shadow-[0_1px_2px_rgb(0_0_0/4%)] transition-[background-color,border-color,transform] duration-100 hover:border-border-hover hover:bg-surface-hover active:scale-[0.985]"
          >
            <Plus className="size-4 shrink-0" aria-hidden="true" />
            <span>{section === "launch" ? "New launch video" : "New clip"}</span>
          </button>
        </div>

        <div className="hidden flex-1 overflow-y-auto overscroll-contain px-2.5 pb-3 md:block">
          {section === "launch" ? (
            launchJobs.length === 0 ? (
              <div className="px-3 py-8 text-center text-[13px] text-foreground-subtlest">
                No launch videos yet
              </div>
            ) : (
              <ul className="space-y-1">
                {launchJobs.map((job) => {
                  const isActive = job.id === activeLaunchJobId;
                  return (
                    <li key={job.id}>
                      <button
                        type="button"
                        onClick={() => setActiveLaunchJobId(job.id)}
                        className={`flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2 text-left transition-[background-color,color,transform] duration-100 active:scale-[0.99] ${
                          isActive
                            ? "bg-selected text-foreground font-medium"
                            : "text-foreground-subtle hover:bg-hover hover:text-foreground"
                        }`}
                      >
                        <PlaySquare className="size-4 shrink-0 opacity-70" aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13.5px] font-medium leading-snug">
                            {job.title}
                          </div>
                          <div className="mt-0.5 text-[11.5px] tabular-nums text-foreground-subtlest">
                            {job.aspect} ·{" "}
                            {job.status === "failed"
                              ? "Failed"
                              : job.status === "completed"
                                ? "Ready"
                                : `${Math.round(job.progressPct)}%`}
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )
          ) : projects.length === 0 ? (
            <div className="px-3 py-8 text-center text-[13px] text-foreground-subtlest">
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
                      className={`flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2 pr-10 text-left transition-[background-color,color,transform] duration-100 active:scale-[0.99] ${
                        isActive
                          ? "bg-selected text-foreground font-medium"
                          : "text-foreground-subtle hover:bg-hover hover:text-foreground"
                      }`}
                    >
                      <Film className="size-4 shrink-0 opacity-70" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13.5px] font-medium leading-snug">
                          {p.title}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] tabular-nums text-foreground-subtlest">
                          <span>
                            {p.startLabel}–{p.endLabel}
                          </span>
                          {p.jobStatus === "failed" ? (
                            <span className="font-medium text-red-500">Failed</span>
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
                      className="absolute right-1.5 flex size-8 cursor-pointer items-center justify-center rounded-lg text-foreground-subtlest opacity-0 transition-[opacity,background-color,color,transform] duration-100 hover:bg-surface-hover hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 active:scale-95"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>

      <main className="ui-panel-enter min-w-0 flex-1 overflow-y-auto overscroll-contain bg-background">
        {section === "launch" ? (
          <LaunchVideoView
            selectedJobId={activeLaunchJobId}
            onJobsChange={setLaunchJobs}
            onSelectJob={setActiveLaunchJobId}
          />
        ) : (
          <ContentStudioView />
        )}
      </main>
    </div>
  );
}
