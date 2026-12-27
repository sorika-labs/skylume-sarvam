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
        "group inline-flex min-w-0 items-center gap-1.5 rounded-xl px-1.5 py-1 text-left transition-[background-color,transform] duration-100 hover:bg-hover active:scale-[0.985]",
        className,
      )}
    >
      {/* Optical alignment: bot-avatars sits ~10% below canvas center (BOT_AVATAR_RISE=0.1),
          and the wordmark PNG carries a descender + bottom pad, so nudge both onto one dead-level midline. */}
      <span className="flex size-7 shrink-0 -translate-y-[2.5px] items-center justify-center">
        <BotAvatar type="clover" state="default" size={28} />
      </span>
      <img
        src={wordLogoBlackUrl}
        alt="Apricity"
        className="h-[27px] w-auto shrink-0 translate-y-[1px] object-contain dark:hidden"
      />
      <img
        src={wordLogoWhiteUrl}
        alt="Apricity"
        className="hidden h-[27px] w-auto shrink-0 translate-y-[1px] object-contain dark:block"
      />
    </button>
  );
}
