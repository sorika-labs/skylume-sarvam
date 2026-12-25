import { Skeleton } from "@/components/affectui/ShimmerLoader.js";

const DEFAULT_TEMPLATE_SKELETON_CARD_KEYS = [
  "template-skeleton-1",
  "template-skeleton-2",
  "template-skeleton-3",
  "template-skeleton-4",
] as const;

export function AutomationTemplateSkeletonGrid({ label }: { label: string }) {
  return (
    <div role="status" className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <span className="sr-only">{label}</span>
      {DEFAULT_TEMPLATE_SKELETON_CARD_KEYS.map((key) => (
        <div
          key={key}
          data-automation-template-skeleton-card
          aria-hidden="true"
          className="flex min-h-[114px] flex-col gap-2.5 rounded-xl border border-card-border bg-background p-3.5"
        >
          <div className="flex items-center gap-2">
            <Skeleton width={20} height={20} radius={6} />
            <Skeleton width="48%" height={14} radius={6} />
          </div>
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton width="100%" height={12} radius={6} />
            <Skeleton width="76%" height={12} radius={6} />
          </div>
          <Skeleton width="42%" height={12} radius={6} />
        </div>
      ))}
    </div>
  );
}
