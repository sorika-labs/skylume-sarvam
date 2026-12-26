import { useEffect, useState, useRef, useEffectEvent } from "react";
import type { IServiceAccessor } from "@apricity/services";
import type { FileEntry } from "@apricity/shared";
import {
  Cloud,
  FolderIcon,
  FolderPlus,
  FolderSymlinkIcon,
  LoaderCircle,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import { useApricityIntl } from "@/i18n/IntlProvider.js";
import { logger } from "@/logger.js";
import { cn } from "@/components/lib/utils.js";

function isDesktopRuntime(): boolean {
  if (typeof document === "undefined") return false;
  const cls = document.documentElement.classList;
  return (
    cls.contains("platform-mac-desktop") ||
    cls.contains("platform-windows-desktop") ||
    cls.contains("platform-linux-desktop")
  );
}

interface CloudProjectItem {
  id: string;
  name: string;
  slug: string;
  workspacePath: string;
  createdAt: string;
  source: "supabase" | "local";
}

function CloudProjectsPicker({
  onSelect,
  onCancel,
  embedded = false,
  selecting,
  selectLabel,
}: {
  onSelect: (path: string) => void;
  onCancel: () => void;
  embedded?: boolean;
  selecting?: boolean;
  selectLabel?: string;
}) {
  const [projects, setProjects] = useState<CloudProjectItem[]>([]);
  const [storageMode, setStorageMode] = useState<"supabase" | "local" | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const loadProjects = async () => {
    setLoading(true);
    setError("");
    try {
      const resp = await fetch("/api/cloud-projects", { cache: "no-store" });
      const data = (await resp.json().catch(() => null)) as {
        projects?: CloudProjectItem[];
        storage?: "supabase" | "local";
        error?: string;
      } | null;
      if (!resp.ok || !Array.isArray(data?.projects)) {
        throw new Error(data?.error || "Could not load projects.");
      }
      setProjects(data.projects);
      setStorageMode(data.storage ?? "supabase");
      setSelectedId((prev) =>
        prev && data.projects!.some((p) => p.id === prev) ? prev : (data.projects![0]?.id ?? null),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load projects.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProjects();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed || creating) return;
    setCreating(true);
    setError("");
    try {
      const resp = await fetch("/api/cloud-projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = (await resp.json().catch(() => null)) as {
        project?: CloudProjectItem;
        error?: string;
      } | null;
      if (!resp.ok || !data?.project) {
        throw new Error(data?.error || "Could not create project.");
      }
      setProjects((prev) => [data.project!, ...prev]);
      setSelectedId(data.project.id);
      setStorageMode(data.project.source);
      setNewName("");
      onSelect(data.project.workspacePath);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create project.");
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      await fetch(`/api/cloud-projects/${encodeURIComponent(id)}`, { method: "DELETE" });
      setProjects((prev) => {
        const next = prev.filter((item) => item.id !== id);
        if (selectedId === id) {
          setSelectedId(next[0]?.id ?? null);
        }
        return next;
      });
    } catch {
      setError("Could not delete project.");
    }
  };

  const selectedProject = projects.find((item) => item.id === selectedId) ?? null;

  const content = (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-4",
        embedded && "rounded-lg border border-border bg-surface p-4",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-ui-lg font-semibold text-foreground">
            <Cloud className="size-4 text-primary" />
            <span>Projects</span>
          </div>
          <p className="mt-1 text-ui-sm text-foreground-subtle">
            {storageMode === "supabase"
              ? "Stored in Supabase. Server files stay private."
              : "Cloud workspace list. Server files stay private."}
          </p>
        </div>
      </div>

      <form onSubmit={handleCreate} className="flex items-center gap-2">
        <Input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New project name"
          disabled={creating}
          autoFocus
          className="h-10 min-w-0 flex-1 text-ui-base max-md:text-mobile-input-safe"
        />
        <Button
          type="submit"
          size="lg"
          disabled={!newName.trim() || creating}
          className="h-10 shrink-0 gap-1.5 px-4 text-ui-base"
        >
          {creating ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <FolderPlus className="size-4" />
          )}
          <span>Create</span>
        </Button>
      </form>

      {error ? <div className="text-ui-sm text-destructive">{error}</div> : null}

      <div className="flex min-h-40 flex-1 flex-col overflow-y-auto rounded-lg border border-border bg-background">
        {loading ? (
          <div className="flex flex-1 items-center justify-center p-6 text-ui-sm text-foreground-subtle">
            <LoaderCircle className="mr-2 size-4 animate-spin" />
            Loading projects…
          </div>
        ) : projects.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <FolderIcon className="mb-2 size-6 text-foreground-subtle/60" />
            <div className="text-ui-base font-medium text-foreground">No projects yet</div>
            <div className="mt-1 text-ui-sm text-foreground-subtle">
              Create your first project above.
            </div>
          </div>
        ) : (
          projects.map((project) => {
            const isSelected = project.id === selectedId;
            return (
              <div
                key={project.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedId(project.id)}
                onDoubleClick={() => onSelect(project.workspacePath)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedId(project.id);
                  }
                }}
                className={cn(
                  "group flex min-h-12 w-full shrink-0 cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors",
                  isSelected ? "bg-hover text-foreground" : "hover:bg-hover/60",
                )}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <FolderIcon className="size-4 shrink-0 text-foreground-subtle" />
                  <span className="truncate text-ui-base font-medium">{project.name}</span>
                </div>
                <button
                  type="button"
                  aria-label={`Delete ${project.name}`}
                  onClick={(e) => void handleDelete(e, project.id)}
                  className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-foreground-subtle opacity-0 transition hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>

      <div className="flex shrink-0 justify-end gap-2">
        <Button type="button" variant="secondary" size="lg" className="h-10 px-5" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="button"
          size="lg"
          disabled={!selectedProject || selecting}
          className="h-10 px-5"
          onClick={() => {
            if (selectedProject) {
              onSelect(selectedProject.workspacePath);
            }
          }}
        >
          {selecting ? <LoaderCircle className="mr-2 size-4 animate-spin" /> : null}
          <span>{selectLabel ?? "Open project"}</span>
        </Button>
      </div>
    </div>
  );

  if (embedded) {
    return <div className="flex min-h-0 flex-1 flex-col">{content}</div>;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onCancel()}
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
      }}
    >
      <div className="flex h-[min(32rem,calc(100vh-4rem))] w-[min(34rem,calc(100vw-2rem))] flex-col rounded-xl border border-border bg-popover p-5 shadow-xl">
        {content}
      </div>
    </div>
  );
}

export function createDirectoryBrowserReadParams(
  path: string,
  showHiddenDirectories: boolean,
): { path: string; includeHidden?: boolean } {
  return showHiddenDirectories ? { path, includeHidden: true } : { path };
}

export function filterDirectoryBrowserEntries(entries: FileEntry[]): FileEntry[] {
  return entries.filter((e) => e.type === "directory");
}

// 修复原因：远程目录条目已经携带 isSymbolicLink，这里只替换展示图标，不改变进入和选择目录的路径语义。
export function getDirectoryBrowserEntryIconKind(
  entry: Pick<FileEntry, "isSymbolicLink" | "type">,
): "folder" | "folder-symlink" {
  return entry.type === "directory" && entry.isSymbolicLink === true ? "folder-symlink" : "folder";
}

export function createDirectoryBrowserRequestGuard(): {
  begin: () => number;
  isCurrent: (requestId: number) => boolean;
} {
  let latestRequestId = 0;

  return {
    begin: () => {
      latestRequestId += 1;
      return latestRequestId;
    },
    isCurrent: (requestId: number) => requestId === latestRequestId,
  };
}

/**
 * 服务端目录浏览对话框。
 * 通过 fileService.readdir 浏览远程/本地服务器的目录结构，
 * 适用于 web 端无法调用系统原生文件选择器的场景。
 */
export function DirectoryBrowser(props: {
  services: {
    fileService: Pick<IServiceAccessor["fileService"], "readdir">;
    systemService: { info(): Promise<{ homedir: string }> };
  };
  onSelect: (path: string) => void;
  onCancel: () => void;
  onPathChange?: (path: string) => void;
  initialPath?: string;
  onNavigationStateChange?: (ready: boolean) => void;
  navigationRevision?: number;
  embedded?: boolean;
  showSelectionActions?: boolean;
  selectLabel?: string;
  selecting?: boolean;
  formatError?: (error: unknown) => string;
}) {
  if (!isDesktopRuntime()) {
    return (
      <CloudProjectsPicker
        onSelect={props.onSelect}
        onCancel={props.onCancel}
        embedded={props.embedded}
        selecting={props.selecting}
        selectLabel={props.selectLabel}
      />
    );
  }
  return <DesktopDirectoryBrowser {...props} />;
}

function DesktopDirectoryBrowser({
  services,
  onSelect,
  onCancel,
  onPathChange,
  initialPath,
  onNavigationStateChange,
  navigationRevision = 0,
  embedded = false,
  showSelectionActions = false,
  selectLabel,
  selecting,
  formatError,
}: {
  services: {
    fileService: Pick<IServiceAccessor["fileService"], "readdir">;
    systemService: { info(): Promise<{ homedir: string }> };
  };
  onSelect: (path: string) => void;
  onCancel: () => void;
  onPathChange?: (path: string) => void;
  initialPath?: string;
  onNavigationStateChange?: (ready: boolean) => void;
  navigationRevision?: number;
  embedded?: boolean;
  showSelectionActions?: boolean;
  selectLabel?: string;
  selecting?: boolean;
  formatError?: (error: unknown) => string;
}) {
  const [currentPath, setCurrentPath] = useState("");
  const [inputPath, setInputPath] = useState("");
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showHiddenDirectories, setShowHiddenDirectories] = useState(false);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [creatingFolderBusy, setCreatingFolderBusy] = useState(false);
  const requestedPathRef = useRef("");
  const appliedNavigationRevisionRef = useRef(navigationRevision);
  const listRef = useRef<HTMLDivElement>(null);
  const showHiddenDirectoriesRef = useRef(false);
  const requestGuardRef = useRef(createDirectoryBrowserRequestGuard());
  const { intl } = useApricityIntl();

  // 同一向导收起后会重建浏览器实例；卸载必须撤销旧请求，不能让迟到结果改写恢复后的目录。
  useEffect(() => {
    let disposed = false;
    const homeRequestId = requestGuardRef.current.begin();
    if (initialPath) {
      void navigateTo(initialPath);
    } else {
      void services.systemService
        .info()
        .then((info) => {
          if (!disposed && requestGuardRef.current.isCurrent(homeRequestId))
            void navigateTo(info.homedir);
        })
        .catch((err) => {
          if (disposed || !requestGuardRef.current.isCurrent(homeRequestId)) return;
          logger.error("[DirectoryBrowser] Failed to get system info, falling back to root:", err);
          void navigateTo("/");
        });
    }
    return () => {
      disposed = true;
      requestGuardRef.current.begin();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const navigateTo = async (
    path: string,
    nextShowHiddenDirectories = showHiddenDirectoriesRef.current,
  ) => {
    requestedPathRef.current = path;
    const requestId = requestGuardRef.current.begin();
    onNavigationStateChange?.(false);
    setLoading(true);
    setError("");
    try {
      const result = await services.fileService.readdir(
        createDirectoryBrowserReadParams(path, nextShowHiddenDirectories),
      );
      if (!requestGuardRef.current.isCurrent(requestId)) {
        return;
      }
      const dirs = filterDirectoryBrowserEntries(result);
      setEntries(dirs);
      setCurrentPath(path);
      setInputPath(path);
      onPathChange?.(path);
      onNavigationStateChange?.(true);
      // 滚动到顶部
      listRef.current?.scrollTo(0, 0);
    } catch (err) {
      if (!requestGuardRef.current.isCurrent(requestId)) {
        return;
      }
      // 用户快速切换目录或隐藏目录时，较早 readdir 可能后返回；
      // 过期错误不能覆盖最新导航状态，否则 UI 会展示和当前按钮状态不一致的目录/错误。
      logger.error("[DirectoryBrowser] readdir failed:", err);
      setError(
        formatError?.(err) ?? intl.formatMessage({ id: "directoryBrowser.errorUnavailable" }),
      );
    } finally {
      if (requestGuardRef.current.isCurrent(requestId)) {
        setLoading(false);
      }
    }
  };

  const navigateFromParent = useEffectEvent((path: string) => {
    void navigateTo(path);
  });
  useEffect(() => {
    // chip 是导航请求；成功回传同一路径不能再次触发读取，旧请求仍由 guard 淘汰。
    if (
      initialPath &&
      (initialPath !== requestedPathRef.current ||
        navigationRevision !== appliedNavigationRevisionRef.current)
    ) {
      appliedNavigationRevisionRef.current = navigationRevision;
      navigateFromParent(initialPath);
    }
  }, [initialPath, navigationRevision]);

  const handleGoUp = () => {
    // 提取父目录路径
    const parent = currentPath.replace(/\/[^/]+\/?$/, "") || "/";
    navigateTo(parent);
  };

  const handleInputSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputPath.trim();
    if (trimmed) navigateTo(trimmed);
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    const parentPath = currentPath.trim();
    if (!trimmed || !parentPath || creatingFolderBusy) return;
    setCreatingFolderBusy(true);
    setError("");
    try {
      const response = await fetch("/api/fs/mkdir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parentPath, name: trimmed }),
      });
      const data = (await response.json().catch(() => null)) as {
        path?: string;
        error?: string;
      } | null;
      if (!response.ok || !data?.path) {
        throw new Error(data?.error || "Failed to create folder");
      }
      setNewFolderName("");
      setCreatingFolder(false);
      void navigateTo(data.path);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create folder");
    } finally {
      setCreatingFolderBusy(false);
    }
  };

  const handleToggleHiddenDirectories = () => {
    const nextShowHiddenDirectories = !showHiddenDirectoriesRef.current;
    showHiddenDirectoriesRef.current = nextShowHiddenDirectories;
    setShowHiddenDirectories(nextShowHiddenDirectories);

    if (currentPath) {
      void navigateTo(currentPath, nextShowHiddenDirectories);
    }
  };

  const handleSelectCurrentPath = () => {
    const selectedPath = currentPath.trim();
    if (!selectedPath || loading || selecting) {
      return;
    }

    onSelect(selectedPath);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onCancel();
  };

  const browserContent = (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-3",
        embedded && "rounded-md border border-border bg-surface p-3",
      )}
    >
      <div>
        {!embedded ? (
          <div className="mb-1 block text-ui-base text-foreground-subtle">
            {intl.formatMessage({ id: "directoryBrowser.title" })}
          </div>
        ) : null}

        {/* 路径输入 */}
        <form onSubmit={handleInputSubmit} className="flex flex-col gap-2 sm:flex-row">
          <Input
            type="text"
            aria-label={intl.formatMessage({
              id: "directoryBrowser.pathPlaceholder",
            })}
            size="lg"
            value={inputPath}
            onChange={(e) => setInputPath(e.target.value)}
            placeholder={intl.formatMessage({
              id: "directoryBrowser.pathPlaceholder",
            })}
            className="h-9 min-w-0 flex-1 font-mono placeholder:font-sans text-ui-base max-md:text-mobile-input-safe"
            autoFocus
          />
          <div className="flex gap-2 sm:shrink-0">
            <Button
              type="submit"
              variant="secondary"
              size="lg"
              className="h-9 min-w-0 flex-1 px-4 text-ui-base sm:flex-none"
            >
              {intl.formatMessage({ id: "directoryBrowser.go" })}
            </Button>
            <Button
              type="button"
              variant={creatingFolder ? "secondary" : "ghost"}
              size="lg"
              aria-pressed={creatingFolder}
              disabled={!currentPath.trim() || loading}
              className="h-9 min-w-0 flex-1 gap-1.5 px-3 text-ui-base sm:flex-none"
              onClick={() => {
                setCreatingFolder((open) => !open);
                setError("");
              }}
            >
              <FolderPlus className="size-4 shrink-0" />
              <span>New folder</span>
            </Button>
            <Button
              type="button"
              variant={showHiddenDirectories ? "secondary" : "ghost"}
              size="lg"
              aria-pressed={showHiddenDirectories}
              className="h-9 min-w-0 flex-1 px-3 text-ui-base sm:flex-none"
              onClick={handleToggleHiddenDirectories}
            >
              {intl.formatMessage({
                id: showHiddenDirectories
                  ? "directoryBrowser.hideHidden"
                  : "directoryBrowser.showHidden",
              })}
            </Button>
          </div>
        </form>

        {creatingFolder ? (
          <form onSubmit={handleCreateFolder} className="mt-2 flex items-center gap-2">
            <Input
              type="text"
              placeholder="Folder name"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              disabled={creatingFolderBusy}
              autoFocus
              className="h-9 min-w-0 flex-1 text-ui-base max-md:text-mobile-input-safe"
            />
            <Button
              type="submit"
              size="lg"
              disabled={!newFolderName.trim() || creatingFolderBusy}
              className="h-9 shrink-0 px-4 text-ui-base"
            >
              Create
            </Button>
          </form>
        ) : null}
      </div>

      {/* 错误提示 */}
      {error ? <div className="text-ui-base text-destructive">{error}</div> : null}

      {/* 目录列表；embedded 时外层 dir-shell 已带边框，列表不再叠加内层边框（原型单层框内分区）。 */}
      <div
        ref={listRef}
        className={cn(
          "flex-1 flex flex-col overflow-y-auto",
          embedded
            ? "min-h-24 max-h-64 rounded-md bg-background"
            : "rounded-lg border border-border bg-background",
        )}
      >
        {/* 上级目录 */}
        {currentPath && currentPath !== "/" ? (
          <button
            onClick={handleGoUp}
            // 滚动容器是纵向 flex 布局，子项默认允许 shrink；
            // 当目录很多触发滚动时，首行“返回上级”会被压缩导致高度变化。
            className="flex h-10 w-full shrink-0 cursor-pointer items-center gap-2 px-3 text-left text-ui-base transition hover:bg-hover/50"
          >
            <FolderIcon className="size-4 shrink-0 text-foreground-subtle" />
            <span className="text-foreground">..</span>
          </button>
        ) : null}

        {loading ? (
          <div className="p-4 text-center text-ui-base text-foreground-subtle">
            {intl.formatMessage({ id: "common.loading" })}
          </div>
        ) : entries.length === 0 ? (
          <div className="p-4 text-center text-ui-base text-foreground-subtle">
            {intl.formatMessage({ id: "directoryBrowser.noSubdirs" })}
          </div>
        ) : (
          entries.map((entry) => {
            const EntryIcon =
              getDirectoryBrowserEntryIconKind(entry) === "folder-symlink"
                ? FolderSymlinkIcon
                : FolderIcon;

            return (
              <button
                key={entry.path}
                onClick={() => navigateTo(entry.path)}
                className="flex w-full shrink-0 cursor-pointer items-center gap-2 px-3 py-2 text-left text-ui-base transition hover:bg-hover/50"
              >
                <EntryIcon className="size-4 shrink-0 text-foreground-subtle" />
                <span className="truncate">{entry.name}</span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  const selectionActions = (
    <>
      {" "}
      {/* Bugfix: 非嵌入模式之前只能继续进入子目录，没有确认当前目录的路径。
            Web 目录浏览器作为独立选择器使用时因此永远拿不到 onSelect 结果。
            这里把确认动作收口到弹窗 footer，选择当前浏览路径并交回上层。 */}
      <div className="mt-3 flex shrink-0 justify-end gap-2">
        <Button
          type="button"
          variant="secondary"
          size="lg"
          className="h-10 min-w-0 px-5 text-ui-base"
          onClick={onCancel}
        >
          {intl.formatMessage({ id: "common.cancel" })}
        </Button>
        <Button
          type="button"
          size="lg"
          className={cn(
            "h-10 min-w-0 px-5 text-ui-base",
            selecting !== undefined && "grid",
            selecting && "disabled:opacity-100",
          )}
          disabled={!currentPath.trim() || loading || Boolean(error) || selecting}
          aria-busy={selecting}
          data-testid="directory-browser-confirm"
          onClick={handleSelectCurrentPath}
        >
          {/* 原因：父层追加加载行会撑高弹窗且脱离点击位置；复用父层状态，在按钮内反馈。
              两种文案共用网格占位，避免加载时按钮变宽；不新增异步状态或计时器。 */}
          <span
            className={cn("col-start-1 row-start-1", selecting && "invisible")}
            aria-hidden={selecting || undefined}
          >
            {selectLabel ?? intl.formatMessage({ id: "directoryBrowser.selectDir" })}
          </span>
          {selecting !== undefined ? (
            <span
              className={cn(
                "col-start-1 row-start-1 inline-flex items-center justify-center gap-2",
                !selecting && "invisible",
              )}
              role={selecting ? "status" : undefined}
              aria-hidden={!selecting}
            >
              <LoaderCircle
                aria-hidden="true"
                className="size-4 animate-spin motion-reduce:animate-none"
              />
              {intl.formatMessage({ id: "directoryBrowser.opening" })}
            </span>
          ) : null}
        </Button>
      </div>
    </>
  );
  // 原因：项目编辑器已有 Dialog；嵌入选择复用相同 footer，避免叠加全屏遮罩。
  if (embedded)
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        {browserContent}
        {showSelectionActions ? selectionActions : null}
      </div>
    );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onCancel()}
      onKeyDown={handleKeyDown}
    >
      <div className="flex h-[min(36rem,calc(100vh-4rem))] w-[min(44rem,calc(100vw-2rem))] flex-col rounded-xl border border-border bg-popover p-4 shadow-xl">
        {browserContent}
        {selectionActions}
      </div>
    </div>
  );
}
