import { MessageCirclePlus } from "lucide-react";
import { TID_TASK_NEW_BUTTON } from "@apricity/shared/test-ids";
import { cn } from "@/components/lib/utils.js";
import { useApricityIntl } from "@/i18n/IntlProvider.js";
import { useShortcutCommandLabel } from "@/shortcuts/useShortcutBindings.js";
import { runUserAction } from "@/lib/userActionTelemetry.js";

export function NewTaskButtonGroup({
  onCreateTask,
  disabled = false,
}: {
  onCreateTask: () => void;
  disabled?: boolean;
}) {
  const { intl } = useApricityIntl();
  const newTaskShortcutLabel = useShortcutCommandLabel("newTask");
  return (
    <div
      role="group"
      aria-disabled={disabled}
      data-testid={TID_TASK_NEW_BUTTON}
      onClick={() => {
        if (!disabled) {
          runUserAction({
            input: { featureId: "task.lifecycle", action: "create", trigger: "button" },
            operation: onCreateTask,
            completed: { resultSource: "optimistic_projection" },
            failureStage: "task_create",
          });
        }
      }}
      className={cn(
        "group inline-flex h-9 w-full shrink-0 cursor-pointer items-center justify-stretch gap-2 overflow-hidden rounded-[10px] border border-border bg-card px-3 text-foreground shadow-[0_1px_2px_rgb(0_0_0/4%)] transition-[background-color,border-color,transform] duration-100 hover:border-border-hover hover:bg-surface-hover active:scale-[0.985]",
        disabled &&
          "cursor-not-allowed border-border/60 bg-transparent text-foreground-subtlest shadow-none hover:bg-transparent hover:text-foreground-subtlest active:scale-100",
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 text-[13.5px] font-medium">
        <MessageCirclePlus className="size-4 shrink-0" />
        <span className="truncate">{intl.formatMessage({ id: "taskList.newThread" })}</span>
        <kbd className="ml-auto shrink-0 rounded-md border border-border bg-background px-1.5 py-0.5 font-sans text-[10.5px] font-medium text-foreground-subtlest">
          {newTaskShortcutLabel}
        </kbd>
      </div>
    </div>
  );
}
