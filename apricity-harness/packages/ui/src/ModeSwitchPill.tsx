import { Briefcase, Code2 } from "lucide-react";
import { cn } from "@/components/lib/utils.js";
import { useApricityStoreWithDefault } from "@/store/StoreProvider.js";
import type { InterfaceMode } from "@/lib/interfaceMode.js";

const OPTIONS: ReadonlyArray<{
  value: InterfaceMode;
  label: string;
  Icon: typeof Briefcase;
}> = [
  { value: "office", label: "Work", Icon: Briefcase },
  { value: "coding", label: "Code", Icon: Code2 },
];

/**
 * Centered top segmented pill on Home/Draft view: Work | Code.
 * Wired directly to the existing interfaceMode store so all 30+ mode-aware
 * surfaces (terminal, tool logs, composer, side pane, settings) stay in sync.
 */
export function ModeSwitchPill({ className }: { className?: string }) {
  const mode = useApricityStoreWithDefault((state) => state.interfaceMode, "office");
  const setMode = useApricityStoreWithDefault(
    (state) => state.setInterfaceMode,
    undefined as unknown as (next: InterfaceMode) => void,
  );
  const activeIndex = mode === "coding" ? 1 : 0;

  return (
    <div
      role="tablist"
      aria-label="Workspace mode"
      data-testid="home-mode-switch-pill"
      className={cn(
        "relative inline-grid grid-cols-2 items-center rounded-full border border-border bg-surface/90 p-1 shadow-[0_1px_2px_rgb(0_0_0/5%)] backdrop-blur-sm select-none",
        className,
      )}
    >
      <span
        aria-hidden="true"
        style={{
          transform: `translateX(${activeIndex * 100}%)`,
          transitionTimingFunction: "var(--ease-out)",
        }}
        className="pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full border border-border/70 bg-background shadow-[0_1px_3px_rgb(0_0_0/8%)] transition-transform duration-[180ms] motion-reduce:transition-none"
      />
      {OPTIONS.map(({ value, label, Icon }) => {
        const selected = mode === value;
        return (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={selected}
            data-testid={`home-mode-switch-${value}`}
            onClick={() => setMode?.(value)}
            className={cn(
              "relative z-10 inline-flex h-9 min-w-[104px] items-center justify-center gap-2 rounded-full px-4 text-[13.5px] font-medium transition-[color,transform] duration-100 active:scale-[0.97] [-webkit-tap-highlight-color:transparent] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
              selected ? "text-foreground" : "text-foreground-subtle hover:text-foreground",
            )}
          >
            <Icon className="size-4 shrink-0" strokeWidth={selected ? 2 : 1.75} aria-hidden="true" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
