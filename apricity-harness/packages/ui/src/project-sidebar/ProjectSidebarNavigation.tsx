import { CalendarClock, Film, History } from "lucide-react";
import { memo, useState } from "react";
import { TID_AUTOMATIONS_OPEN } from "@apricity/shared/test-ids";
import { isDesktopRuntime } from "@/lib/interfaceMode.js";
import { CloudHistoryModal } from "@/CloudHistoryModal.js";
import type { ProjectSidebarProps } from "@/project-sidebar/contract.js";
import { Button } from "@/components/ui/button.js";
import { NewTaskButtonGroup } from "@/NewTaskButtonGroup.js";
import { useApricityIntl } from "@/i18n/IntlProvider.js";
import { WebRemoteControlDeviceHeader } from "@/web-remote-control/WebRemoteControlDeviceHeader.js";
import { NavPrimarySlot } from "@/extension-slots/index.js";
import { useWorkspaceModeStore } from "@/content-studio/workspaceModeStore.js";

/** 顶部导航只展示 Shell 的选中状态，路由仍由 Shell 唯一持有。 */
// 展开偏好会更新侧栏父组件；导航按原 props 和稳定命令隔离，避免无关菜单跟随渲染。
export const ProjectSidebarNavigation = memo(function ProjectSidebarNavigation({
  props,
  onCreate,
}: {
  props: Pick<
    ProjectSidebarProps,
    | "isWebRemoteControl"
    | "onOpenAutomations"
    | "automationsActive"
    | "onOpenPluginStore"
    | "pluginStoreActive"
    | "webRemoteControlWorkspaceSwitcher"
    | "navPrimarySlot"
    | "workspacePath"
    | "workspaceIdentity"
    | "workspaceRemoteSessionId"
  >;
  onCreate(): void;
}) {
  const { intl } = useApricityIntl();
  const openContentStudio = useWorkspaceModeStore((state) => state.openContentStudio);
  const [cloudHistoryOpen, setCloudHistoryOpen] = useState(false);
  const deviceNavigation = props.webRemoteControlWorkspaceSwitcher?.deviceNavigation;
  return (
    <div
      data-testid="sidebar-primary-navigation"
      className={`flex flex-col gap-1.5 px-2.5 pb-3 pt-1 ${props.isWebRemoteControl && !deviceNavigation ? "max-md:pt-11" : ""}`}
    >
      {/* Relay V2 远控：当前电脑是项目与任务的上一级，放在导航首行；手机端占用原顶部留白。 */}
      {deviceNavigation ? <WebRemoteControlDeviceHeader navigation={deviceNavigation} /> : null}
      <NewTaskButtonGroup onCreateTask={onCreate} />
      {/* Automations stay desktop-only; hidden on Web remote and public Web workspace. */}
      {isDesktopRuntime() && !props.isWebRemoteControl && props.onOpenAutomations ? (
        <Button
          variant="ghost"
          size="lg"
          className={`w-full justify-start gap-2.5 px-2.5 ${props.automationsActive ? "bg-selected text-foreground" : ""}`}
          aria-pressed={props.automationsActive ?? false}
          data-testid={TID_AUTOMATIONS_OPEN}
          // 点击事件不能进入业务导航的可选 automationId 参数。
          onClick={() => props.onOpenAutomations?.()}
        >
          <CalendarClock className="size-4" />
          {intl.formatMessage({ id: "workspace.openScheduledSettings" })}
        </Button>
      ) : null}
      {!props.isWebRemoteControl ? (
        <Button
          variant="ghost"
          size="lg"
          className="w-full justify-start gap-2.5 px-2.5"
          data-testid="content-studio-sidebar-open"
          onClick={openContentStudio}
        >
          <Film className="size-4" />
          Content Studio
        </Button>
      ) : null}
      {!isDesktopRuntime() && !props.isWebRemoteControl ? (
        <Button
          variant="ghost"
          size="lg"
          className="w-full justify-start gap-2.5 px-2.5"
          data-testid="cloud-history-sidebar-open"
          onClick={() => setCloudHistoryOpen(true)}
        >
          <History className="size-4" />
          Cloud history
        </Button>
      ) : null}
      <CloudHistoryModal open={cloudHistoryOpen} onClose={() => setCloudHistoryOpen(false)} />
      {/* 扩展导航条目（nav.primary）：手机远控与「插件市场」一同隐藏；逻辑都在 extension-slots。 */}
      {!props.isWebRemoteControl && props.navPrimarySlot ? (
        <NavPrimarySlot
          workspacePath={props.workspacePath}
          {...(props.workspaceIdentity ? { workspaceIdentity: props.workspaceIdentity } : {})}
          {...(props.workspaceRemoteSessionId
            ? { workspaceRemoteSessionId: props.workspaceRemoteSessionId }
            : {})}
          {...props.navPrimarySlot}
        />
      ) : null}
    </div>
  );
});
