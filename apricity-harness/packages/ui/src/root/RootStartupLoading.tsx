import type { ReactNode } from "react";
import { cn } from "@/components/lib/utils.js";
import { BotAvatar } from "@/vendor/bot-avatars/index.js";

interface RootStartupLoadingProps {
  label: string;
  children?: ReactNode;
  busy?: boolean;
}

export function RootStartupLoading({ label, children, busy = true }: RootStartupLoadingProps) {
  return (
    <div
      className="relative flex h-full min-h-dvh flex-col items-center justify-center overflow-hidden bg-background px-6 text-foreground"
      role="status"
      aria-busy={busy}
      aria-label={label}
      data-testid="root-startup-loading"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_44%,rgba(79,140,255,0.14),transparent_56%)] dark:bg-[radial-gradient(circle_at_50%_44%,rgba(79,140,255,0.18),transparent_54%)]"
      />
      <style>{`
        @keyframes apricity-splash-rise {
          0% { opacity: 0; transform: translateY(10px) scale(0.985); filter: blur(6px); }
          100% { opacity: 1; transform: translateY(0) scale(1); filter: blur(0); }
        }
        .apricity-splash-item {
          animation: apricity-splash-rise 540ms cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        @media (prefers-reduced-motion: reduce) {
          .apricity-splash-item { animation: none; opacity: 1; transform: none; filter: none; }
        }
      `}</style>

      <div className="relative flex flex-col items-center gap-4 text-center">
        <div className="apricity-splash-item" style={{ animationDelay: "0ms" }}>
          <BotAvatar type="clover" state="default" size={56} />
        </div>
        <div className="apricity-splash-item space-y-1.5" style={{ animationDelay: "90ms" }}>
          <div className="text-[28px] font-semibold tracking-[-0.03em] text-foreground sm:text-[32px]">
            Apricity harness
          </div>
          <div className="text-ui-base font-normal tracking-[0.01em] text-foreground-subtle">
            All in one workspace
          </div>
        </div>
        {children ? (
          <div className="apricity-splash-item mt-2" style={{ animationDelay: "180ms" }}>
            {children}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Kept for compact titlebar/badge call sites across the shell. */
export function ApricityStartupLogoBadge({
  animated = true,
  size = "default",
}: {
  animated?: boolean;
  size?: "default" | "titlebar";
}) {
  return (
    <div
      data-desktop-logo-badge={size === "titlebar" ? "true" : undefined}
      className={cn(
        "relative flex items-center justify-center bg-[#0f172a] text-white before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit] before:border before:border-white/12 before:content-['']",
        size === "titlebar"
          ? "size-6 rounded-md shadow-sm/20 before:border-white/20"
          : "size-20 rounded-3xl shadow-xl/20",
      )}
    >
      <ApricityStartupLogo
        className={size === "titlebar" ? "size-auto w-3.5" : "h-auto w-12"}
        animated={animated}
      />
    </div>
  );
}

export function ApricityStartupLogo({
  className,
  animated = true,
}: {
  className?: string;
  animated?: boolean;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="56"
      height="56"
      fill="none"
      viewBox="0 0 64 64"
      className={cn("shrink-0 text-current", className)}
      aria-hidden="true"
      focusable="false"
    >
      {animated ? (
        <animate
          attributeName="opacity"
          begin="2.4s"
          dur="1.8s"
          repeatCount="indefinite"
          values="1;0.45;1"
        />
      ) : null}
      <path
        fill="currentColor"
        d="M32 10L51 52H42.2L38 42.3H26L21.8 52H13L32 10ZM28.9 35.1H35.1L32 27.6L28.9 35.1Z"
      />
    </svg>
  );
}
