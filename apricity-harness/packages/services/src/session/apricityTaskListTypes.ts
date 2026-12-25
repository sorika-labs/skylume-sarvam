import type { WorkspacePurpose, ApricityTaskMeta } from "@apricity/shared";

export type ApricityTaskListKind = "pinned" | "archived" | "timeline" | "active";
export type ApricityTaskListSortBy = "created" | "updated";

export interface ApricityTaskListWorkspaceScope {
  workspacePath: string;
  workspaceIdentity?: string;
  workspacePurpose?: WorkspacePurpose;
}

export interface ApricityTaskListQuery {
  kind: ApricityTaskListKind | "all";
  /** host 由存储 owner 确定全部范围，不接受 UI 已打开工作区作为历史目录。 */
  workspaceScopes: ApricityTaskListWorkspaceScope[] | "host";
  sortBy: ApricityTaskListSortBy;
  search?: string;
  limit?: number;
  /** 只返回这些会话（例如分享管理按来源会话 ID 解析跳转目标）；空数组返回空结果。 */
  taskIds?: readonly string[];
}

export type ApricityTaskListItem = ApricityTaskMeta & {
  searchSnippet?: string;
  searchSnippets?: string[];
};

export interface ApricityTaskListResult {
  items: ApricityTaskListItem[];
  total: number;
  hasMore: boolean;
}

export interface ApricityWorkspaceEventSubscriptionParams {
  workspacePath: string;
  workspaceIdentity?: string;
}
