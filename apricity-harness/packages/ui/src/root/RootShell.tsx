import { lazy, Suspense, type ReactNode } from "react";
import { AlertDialogHost } from "@/AlertDialogHost.js";
import { ConfirmDialogHost } from "@/ConfirmDialog.js";
import { CuaPermissionObservationAttachment } from "@/cua-permission/CuaPermissionObservationAttachment.js";
import { PluginUiBackgroundHost, PluginUiFollowUpDialogHost } from "@/plugin-ui/index.js";
import { useWorkspaceModeStore } from "@/content-studio/workspaceModeStore.js";

const ContentStudioWorkspace = lazy(() =>
  import("@/content-studio/ContentStudioWorkspace.js").then((m) => ({
    default: m.ContentStudioWorkspace,
  })),
);

export function RootShell({ children }: { children: ReactNode }) {
  const mode = useWorkspaceModeStore((s) => s.mode);
  const openCoding = useWorkspaceModeStore((s) => s.openCoding);

  // Web 远控在手机浏览器里不能用固定 100vh，
  // 地址栏收放会让底部输入区被裁到视口外；根节点改用动态视口高度。
  return (
    <div className="relative h-dvh">
      {children}
      {mode === "content-studio" ? (
        <div className="fixed inset-0 z-40 bg-background">
          <Suspense
            fallback={
              <div className="flex h-dvh w-full items-center justify-center text-sm text-foreground-subtle">
                Loading Content Studio...
              </div>
            }
          >
            <ContentStudioWorkspace onBackToWorkspace={openCoding} />
          </Suspense>
        </div>
      ) : null}
      <CuaPermissionObservationAttachment />
      <AlertDialogHost />
      <ConfirmDialogHost />
      <PluginUiFollowUpDialogHost />
      <PluginUiBackgroundHost />
    </div>
  );
}
