import { cn } from "@/components/lib/utils.js";
import wordLogoBlackUrl from "@/assets/word-logo-black.png";
import wordLogoWhiteUrl from "@/assets/word-logo-white.webp";

/**
 * Animated blue clover mark + Apricity wordmark (light/dark aware).
 * Zero-dependency SVG reproduction of the original frontend's calm blue clover avatar.
 */
export function ApricityBrandMark({
  onClick,
  className,
}: {
  onClick?: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Apricity"
      className={cn(
        "group inline-flex min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-[background-color,transform] duration-100 hover:bg-hover active:scale-[0.985]",
        className,
      )}
    >
      <svg
        width="26"
        height="26"
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0 text-[#3964fe] transition-transform duration-500 ease-out group-hover:rotate-12 motion-reduce:transition-none"
      >
        <g className="origin-center animate-[spin_18s_linear_infinite] motion-reduce:animate-none">
          <circle cx="16" cy="10" r="6" fill="currentColor" opacity="0.92" />
          <circle cx="22" cy="16" r="6" fill="#5686fe" opacity="0.88" />
          <circle cx="16" cy="22" r="6" fill="currentColor" opacity="0.92" />
          <circle cx="10" cy="16" r="6" fill="#679efe" opacity="0.88" />
        </g>
        <circle cx="16" cy="16" r="3.2" fill="#ffffff" />
      </svg>
      <img
        src={wordLogoBlackUrl}
        alt="Apricity"
        className="h-[19px] w-auto shrink-0 object-contain dark:hidden"
      />
      <img
        src={wordLogoWhiteUrl}
        alt="Apricity"
        className="hidden h-[19px] w-auto shrink-0 object-contain dark:block"
      />
    </button>
  );
}
