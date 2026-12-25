import { ShimmerText } from "@/components/affectui/ShimmerLoader.js";
import { useApricityIntl } from "@/i18n/IntlProvider.js";

export function TaskListLoadingHint() {
  const { intl } = useApricityIntl();

  return (
    <div
      role="status"
      className="flex items-center gap-2 px-2.5 py-1.5 text-ui-base text-foreground-subtlest"
    >
      <ShimmerText>{intl.formatMessage({ id: "taskList.loading" })}</ShimmerText>
    </div>
  );
}
