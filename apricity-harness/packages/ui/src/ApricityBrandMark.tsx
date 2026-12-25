import { cn } from "@/components/lib/utils.js";
import { BotAvatar } from "@/vendor/bot-avatars/index.js";
import wordLogoBlackUrl from "@/assets/word-logo-black.png";
import wordLogoWhiteUrl from "@/assets/word-logo-white.webp";

/**
 * Real MIT bot-avatars animated blue clover + Apricity wordmark.
 * Uses explicit dark class variant (@custom-variant dark) so light mode ALWAYS shows
 * the black wordmark and dark mode ALWAYS shows the white wordmark.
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
        "group inline-flex min-w-0 items-center gap-2 rounded-xl px-1.5 py-1 text-left transition-[background-color,transform] duration-100 hover:bg-hover active:scale-[0.985]",
        className,
      )}
    >
      <span className="flex size-8 shrink-0 items-center justify-center">
        <BotAvatar type="clover" state="default" size={32} />
      </span>
      <img
        src={wordLogoBlackUrl}
        alt="Apricity"
        className="h-[24px] w-auto shrink-0 object-contain dark:hidden"
      />
      <img
        src={wordLogoWhiteUrl}
        alt="Apricity"
        className="hidden h-[24px] w-auto shrink-0 object-contain dark:block"
      />
    </button>
  );
}
