import { ArrowLeft, ArrowRight, Briefcase, Code2, Film, X } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ApricityBrandMark } from "@/ApricityBrandMark.js";
import { DesktopWindowControls } from "@/DesktopWindowControls.js";
import { cn } from "@/components/lib/utils.js";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import { useContentStudioStore } from "@/content-studio/contentStudioStore.js";
import { useWorkspaceModeStore } from "@/content-studio/workspaceModeStore.js";
import { useOnboardingRecordService } from "@/hooks/useOnboardingRecordService.js";
import { usePlatform } from "@/hooks/usePlatform.js";
import { useSettings } from "@/hooks/useSettingService.js";
import type { InterfaceMode } from "@/lib/interfaceMode.js";
import { useOnboardingTrigger } from "@/onboarding/useOnboardingTrigger.js";
import { useApricityStore } from "@/store/StoreProvider.js";

const PERSONALIZATION_STORAGE_KEY = "apricity-personalization-profile";
const TONE_OPTIONS = [
  { id: "friendly", label: "Friendly" },
  { id: "concise", label: "Concise" },
  { id: "professional", label: "Professional" },
  { id: "direct", label: "Direct" },
  { id: "playful", label: "Playful" },
] as const;

type ToneId = (typeof TONE_OPTIONS)[number]["id"];
type StartDestination = "work" | "code" | "studio";

const START_OPTIONS: ReadonlyArray<{
  id: StartDestination;
  title: string;
  description: string;
  Icon: typeof Briefcase;
}> = [
  {
    id: "work",
    title: "Work",
    description: "Research, writing, and daily tasks with clean results.",
    Icon: Briefcase,
  },
  {
    id: "code",
    title: "Code",
    description: "Full project folders, terminal, diffs, and subagents.",
    Icon: Code2,
  },
  {
    id: "studio",
    title: "Content Studio",
    description: "Indic captions, smart framing, and voice-cloned dubbing.",
    Icon: Film,
  },
];

function readLocalProfile(): { nickname: string; tone: ToneId; instructions: string } {
  try {
    const raw = window.localStorage.getItem(PERSONALIZATION_STORAGE_KEY);
    if (!raw) return { nickname: "", tone: "friendly", instructions: "" };
    const parsed = JSON.parse(raw) as {
      nickname?: unknown;
      tone?: unknown;
      instructions?: unknown;
    };
    const tone = TONE_OPTIONS.some((t) => t.id === parsed.tone)
      ? (parsed.tone as ToneId)
      : "friendly";
    return {
      nickname: typeof parsed.nickname === "string" ? parsed.nickname : "",
      tone,
      instructions: typeof parsed.instructions === "string" ? parsed.instructions : "",
    };
  } catch {
    return { nickname: "", tone: "friendly", instructions: "" };
  }
}

/**
 * Clean 2-step Apricity Welcome onboarding:
 *   Step 1: Nickname + Reply Tone (persisted locally + synced to /api/personalization)
 *   Step 2: Choose starting workspace (Work, Code, or Content Studio)
 */
export function OccupationOnboarding({
  children,
  showWindowControls = false,
  showChildrenWhileLoading = false,
}: {
  children: ReactNode;
  showWindowControls?: boolean;
  showChildrenWhileLoading?: boolean;
  isMacDesktop?: boolean;
  isWindowsDesktop?: boolean;
}) {
  const { update } = useSettings();
  const platform = usePlatform();
  const onboardingRecord = useOnboardingRecordService();
  const requested = useApricityStore((state) => state.newUserOnboardingOpen);
  const setRequested = useApricityStore((state) => state.setNewUserOnboardingOpen);
  const userId = useApricityStore((state) => state.user?.id) ?? null;
  const setInterfaceMode = useApricityStore((state) => state.setInterfaceMode);
  const openContentStudio = useWorkspaceModeStore((state) => state.openContentStudio);
  const resetStudio = useContentStudioStore((state) => state.newProject);

  const loadDeviceMid = useCallback(() => platform.getDeviceId(), [platform]);
  const [needsOnboarding, markOnboarded] = useOnboardingTrigger({
    onboardingRecord,
    userId,
    loadDeviceMid,
    update,
  });

  const [hasWebAuthSession, setHasWebAuthSession] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return Boolean(window.localStorage.getItem("apricity-supabase-auth"));
    } catch {
      return false;
    }
  });
  useEffect(() => {
    const sync = () => {
      try {
        setHasWebAuthSession(Boolean(window.localStorage.getItem("apricity-supabase-auth")));
      } catch {
        setHasWebAuthSession(false);
      }
    };
    window.addEventListener("apricity-auth-change", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("apricity-auth-change", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const isDesktopPlatform =
    typeof document !== "undefined" &&
    (document.documentElement.classList.contains("platform-mac-desktop") ||
      document.documentElement.classList.contains("platform-windows-desktop") ||
      document.documentElement.classList.contains("platform-linux-desktop"));

  const onboardingDoneKey = "apricity-onboarding-completed";
  const hasCompletedOnboardingLocally = (uid: string | null): boolean => {
    if (typeof window === "undefined") return false;
    try {
      if (window.localStorage.getItem(onboardingDoneKey) === "1") return true;
      if (uid && window.localStorage.getItem(`${onboardingDoneKey}:${uid}`) === "1") return true;
      // Also honor existing web auth user id if stored
      const rawAuth = window.localStorage.getItem("apricity-supabase-auth");
      if (rawAuth) {
        const parsed = JSON.parse(rawAuth) as { user?: { id?: string } };
        if (parsed?.user?.id && window.localStorage.getItem(`${onboardingDoneKey}:${parsed.user.id}`) === "1") {
          return true;
        }
      }
      return false;
    } catch {
      return false;
    }
  };
  const [completedLocally, setCompletedLocally] = useState(() => hasCompletedOnboardingLocally(userId));
  useEffect(() => {
    if (hasCompletedOnboardingLocally(userId)) {
      setCompletedLocally(true);
    }
  }, [userId, hasWebAuthSession]);

  const [dismissed, setDismissed] = useState(false);
  const [step, setStep] = useState<0 | 1>(0);
  const [nickname, setNickname] = useState("");
  const [tone, setTone] = useState<ToneId>("friendly");
  const [destination, setDestination] = useState<StartDestination>("work");
  const [saving, setSaving] = useState(false);

  // On Web, only auto-open onboarding AFTER the user signs in / signs up, and ONLY ONCE.
  const canAutoShow = isDesktopPlatform || hasWebAuthSession;
  const visible =
    requested || (canAutoShow && needsOnboarding === true && !dismissed && !completedLocally);

  useEffect(() => {
    if (!visible) return;
    const local = readLocalProfile();
    setNickname(local.nickname);
    setTone(local.tone);
    setStep(0);
  }, [visible]);

  const finish = useCallback(
    async (selected: StartDestination | null) => {
      if (saving) return;
      setSaving(true);
      const existing = readLocalProfile();
      const profile = {
        nickname: nickname.trim().slice(0, 60),
        tone,
        instructions: existing.instructions,
      };
      try {
        window.localStorage.setItem(PERSONALIZATION_STORAGE_KEY, JSON.stringify(profile));
      } catch {
        // ignore storage errors
      }
      void fetch("/api/personalization", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      }).catch(() => {});

      if (selected === "work" || selected === "code") {
        const nextMode: InterfaceMode = selected === "code" ? "coding" : "office";
        setInterfaceMode(nextMode);
      } else if (selected === "studio") {
        resetStudio();
        openContentStudio();
      }

      try {
        await update({ onboardingOccupation: "developer" } as never);
      } catch {
        // non-fatal on standalone web
      }
      try {
        window.localStorage.setItem(onboardingDoneKey, "1");
        if (userId) window.localStorage.setItem(`${onboardingDoneKey}:${userId}`, "1");
        const rawAuth = window.localStorage.getItem("apricity-supabase-auth");
        if (rawAuth) {
          const parsed = JSON.parse(rawAuth) as { user?: { id?: string } };
          if (parsed?.user?.id) {
            window.localStorage.setItem(`${onboardingDoneKey}:${parsed.user.id}`, "1");
          }
        }
      } catch {
        // ignore storage errors
      }
      setCompletedLocally(true);
      markOnboarded();
      setDismissed(true);
      setRequested(false);
      setSaving(false);
    },
    [markOnboarded, nickname, openContentStudio, resetStudio, saving, setInterfaceMode, setRequested, tone, update, userId],
  );

  if (!visible) {
    return <>{children}</>;
  }

  return (
    <>
      {showChildrenWhileLoading ? children : null}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Welcome to Apricity"
        data-testid="apricity-onboarding"
        className="fixed inset-0 z-50 flex flex-col bg-background text-foreground"
      >
        <header className="flex h-14 shrink-0 items-center justify-between px-4 sm:px-6">
          <ApricityBrandMark />
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="default"
              onClick={() => void finish(null)}
              aria-label="Skip setup"
            >
              Skip
              <X className="size-4" />
            </Button>
            {showWindowControls ? <DesktopWindowControls /> : null}
          </div>
        </header>

        <main className="flex flex-1 items-center justify-center overflow-y-auto px-4 py-8 sm:px-6">
          <div className="w-full max-w-lg">
            <div className="mb-8 flex items-center gap-2" aria-hidden="true">
              <span
                className={cn(
                  "h-1.5 flex-1 rounded-full transition-colors duration-200",
                  step >= 0 ? "bg-foreground" : "bg-border",
                )}
              />
              <span
                className={cn(
                  "h-1.5 flex-1 rounded-full transition-colors duration-200",
                  step >= 1 ? "bg-foreground" : "bg-border",
                )}
              />
            </div>

            {step === 0 ? (
              <div key="step-profile" className="ui-panel-enter space-y-6">
                <div className="space-y-2">
                  <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-foreground">
                    Welcome to Apricity
                  </h1>
                  <p className="text-ui-base text-foreground-subtle">
                    One calm workspace for Work, Code, and Indic video.
                  </p>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="apricity-onboarding-nickname"
                    className="block text-ui-base font-medium text-foreground"
                  >
                    What should I call you?
                  </label>
                  <Input
                    id="apricity-onboarding-nickname"
                    size="lg"
                    value={nickname}
                    maxLength={60}
                    placeholder="Your name or nickname"
                    onChange={(e) => setNickname(e.currentTarget.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") setStep(1);
                    }}
                    className="h-11 rounded-[10px]"
                  />
                </div>

                <div className="space-y-2.5">
                  <div className="text-ui-base font-medium text-foreground">Preferred tone</div>
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Preferred tone">
                    {TONE_OPTIONS.map((option) => {
                      const selected = tone === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setTone(option.id)}
                          className={cn(
                            "inline-flex h-10 items-center rounded-full border px-4 text-[13.5px] font-medium transition-[background-color,border-color,color,transform] duration-100 active:scale-[0.97]",
                            selected
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-card text-foreground-subtle hover:border-border-hover hover:text-foreground",
                          )}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <Button
                    type="button"
                    size="lg"
                    className="h-11 rounded-[10px] px-6"
                    onClick={() => setStep(1)}
                  >
                    Continue
                    <ArrowRight className="size-4" />
                  </Button>
                </div>
              </div>
            ) : (
              <div key="step-mode" className="ui-panel-enter space-y-6">
                <div className="space-y-2">
                  <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-foreground">
                    {nickname.trim() ? `Ready, ${nickname.trim()}?` : "Where do you want to start?"}
                  </h1>
                  <p className="text-ui-base text-foreground-subtle">
                    Switch anytime from the home screen or sidebar.
                  </p>
                </div>

                <div className="space-y-2.5" role="radiogroup" aria-label="Starting workspace">
                  {START_OPTIONS.map(({ id, title, description, Icon }) => {
                    const selected = destination === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setDestination(id)}
                        className={cn(
                          "flex min-h-[68px] w-full items-center gap-4 rounded-xl border px-4 py-3.5 text-left transition-[background-color,border-color,transform] duration-100 active:scale-[0.99]",
                          selected
                            ? "border-foreground bg-surface"
                            : "border-border bg-card hover:border-border-hover hover:bg-surface-hover",
                        )}
                      >
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-foreground">
                          <Icon className="size-5" strokeWidth={1.75} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[15px] font-medium text-foreground">
                            {title}
                          </span>
                          <span className="mt-0.5 block text-ui-sm text-foreground-subtle">
                            {description}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between pt-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="lg"
                    className="h-11 rounded-[10px]"
                    onClick={() => setStep(0)}
                  >
                    <ArrowLeft className="size-4" />
                    Back
                  </Button>
                  <Button
                    type="button"
                    size="lg"
                    disabled={saving}
                    className="h-11 rounded-[10px] px-6"
                    onClick={() => void finish(destination)}
                  >
                    {saving ? "Starting…" : "Open Apricity"}
                    <ArrowRight className="size-4" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>
    </>
  );
}
