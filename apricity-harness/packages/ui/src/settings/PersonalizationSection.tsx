import { useCallback, useEffect, useMemo } from "react";
import { create } from "zustand";
import type { ISettingService } from "@apricity/services";
import { USER_INSTRUCTIONS_MAX_BYTES } from "@apricity/shared";
import {
  TID_SETTINGS_PERSONALIZATION_CANCEL,
  TID_SETTINGS_PERSONALIZATION_EDITOR,
  TID_SETTINGS_PERSONALIZATION_SAVE,
  TID_SETTINGS_PERSONALIZATION_SIZE_HINT,
} from "@apricity/shared/test-ids";
import { Button } from "@/components/ui/button.js";
import { Input } from "@/components/ui/input.js";
import { toast } from "@/components/ui/toast.js";
import { cn } from "@/components/lib/utils.js";
import { useApricityIntl } from "@/i18n/IntlProvider.js";
import { SettingsFormActions } from "@/settings/SettingsFormActions.js";
import { SettingsFormTextarea } from "@/settings/SettingsFormTextarea.js";
import { SettingsGroupCard, SettingsRow } from "@/settings/SettingsPageParts.js";
import { logger } from "@/logger.js";

const PERSONALIZATION_STORAGE_KEY = "apricity-personalization-profile";
const TONE_OPTIONS = [
  { id: "friendly", label: "Friendly" },
  { id: "concise", label: "Concise" },
  { id: "professional", label: "Professional" },
  { id: "direct", label: "Direct" },
  { id: "playful", label: "Playful" },
] as const;

type PersonalizationTone = (typeof TONE_OPTIONS)[number]["id"];

interface PersonalizationProfile {
  nickname: string;
  tone: PersonalizationTone;
  instructions: string;
}

const DEFAULT_PROFILE: PersonalizationProfile = {
  nickname: "",
  tone: "friendly",
  instructions: "",
};

function readStoredProfile(): PersonalizationProfile {
  try {
    const raw = window.localStorage.getItem(PERSONALIZATION_STORAGE_KEY);
    if (!raw) return DEFAULT_PROFILE;
    const parsed = JSON.parse(raw) as Partial<PersonalizationProfile>;
    const tone = TONE_OPTIONS.some((t) => t.id === parsed.tone)
      ? (parsed.tone as PersonalizationTone)
      : "friendly";
    return {
      nickname: typeof parsed.nickname === "string" ? parsed.nickname : "",
      tone,
      instructions: typeof parsed.instructions === "string" ? parsed.instructions : "",
    };
  } catch {
    return DEFAULT_PROFILE;
  }
}

type PersonalizationSettingService = Pick<
  ISettingService,
  "getUserInstructions" | "saveUserInstructions"
>;

function countUtf8Bytes(content: string): number {
  return new TextEncoder().encode(content).length;
}

function formatKb(bytes: number): string {
  return `${Math.ceil(bytes / 1024)} KB`;
}

/**
 * 个性化表单状态收口在组件外的模块级 store（评审 CR：保存中切走分区时组件卸载，
 * state 里的草稿没有存活 owner，写入失败后既不能重试也不能复制）。
 * - 卸载不失活：重进分区恢复草稿与失败态，兑现「保存失败草稿仍在编辑器」的承诺；
 * - 双层失效边界：generation 绑定服务实例（Host 连接）身份，实例变化（Web 远控
 *   切换桌面/重连）时整体重置，旧连接的在途回调失效，避免把 A 桌面的草稿带到
 *   B 桌面（文件路径不是跨机器身份）；loadRequestId 标记每次读取，迟到的旧读取
 *   （新读取已开始或保存已发生后才返回）不得覆盖新草稿与基线——服务连接版本与
 *   读取请求版本是不同的时序边界。
 */
interface PersonalizationDraftState {
  generation: number;
  loadRequestId: number;
  boundService: object | null;
  readState: "loading" | "ready" | "error";
  baseline: string;
  draft: string;
  saving: boolean;
  filePath: string | null;
  beginLoad: (service: object) => { generation: number; requestId: number };
  markLoadSuccess: (
    result: { content: string; filePath: string },
    generation: number,
    requestId: number,
  ) => void;
  markLoadError: (generation: number, requestId: number) => void;
  setDraft: (content: string) => void;
  beginSave: (generation: number) => void;
  endSaveSuccess: (content: string, generation: number) => void;
  endSaveFailure: (generation: number) => void;
}

const usePersonalizationDraftStore = create<PersonalizationDraftState>((set, get) => ({
  generation: 0,
  loadRequestId: 0,
  boundService: null,
  readState: "loading",
  baseline: "",
  draft: "",
  saving: false,
  filePath: null,
  beginLoad: (service) => {
    set((state) => ({
      ...(state.boundService === service
        ? state
        : {
            generation: state.generation + 1,
            boundService: service,
            readState: "loading" as const,
            baseline: "",
            draft: "",
            saving: false,
            filePath: null,
          }),
      loadRequestId: state.loadRequestId + 1,
    }));
    return { generation: get().generation, requestId: get().loadRequestId };
  },
  markLoadSuccess: (result, generation, requestId) =>
    set((state) => {
      if (state.generation !== generation || state.loadRequestId !== requestId) return state;
      // 文件未被外部改过（仍等于基线）且草稿有待保存修改时续用草稿；
      // 文件已变化（外部/其他设备写入）时文件优先。
      const resumeDraft = state.draft !== state.baseline && result.content === state.baseline;
      return {
        readState: "ready",
        filePath: result.filePath,
        baseline: result.content,
        draft: resumeDraft ? state.draft : result.content,
        saving: state.saving,
      };
    }),
  markLoadError: (generation, requestId) =>
    set((state) =>
      state.generation !== generation || state.loadRequestId !== requestId
        ? state
        : { readState: "error", saving: false },
    ),
  setDraft: (content) => set({ draft: content }),
  // 保存同时使在途读取失效：读取响应可能晚于保存落盘返回，其内容是旧快照，
  // 应用它会用旧内容覆盖已保存的新基线与草稿。
  beginSave: (generation) =>
    set((state) =>
      state.generation !== generation
        ? state
        : { saving: true, loadRequestId: state.loadRequestId + 1 },
    ),
  endSaveSuccess: (content, generation) =>
    set((state) =>
      state.generation !== generation ? state : { saving: false, baseline: content },
    ),
  endSaveFailure: (generation) =>
    set((state) => (state.generation !== generation ? state : { saving: false })),
}));

/**
 * 个性化（用户自定义指令）编辑页，单层直达：标题（框架渲染）→ 说明 → 直接铺在页面上的编辑器。
 * 唯一事实源是 `~/.apricity/AGENTS.md`（CLI 用户级默认指令，注入所有会话）。
 * 仅桌面本地入口渲染编辑器（Web 远控给本地端指引，不发起任何读写）。
 * 显式「保存/取消」：保存仅脏态且未超限可用，取消丢弃修改恢复基线；Ctrl/Cmd+S 等价保存。
 * 表单状态在模块级 store，保存中切走分区后写入失败草稿仍可恢复重试。
 * 读取成功前禁用编辑（失败给重试入口）；内容超过 Agent 读取上限（100KB）时阻断保存并提示。
 * spec 见 docs/ui/settings-personalization.md。
 */
export function PersonalizationSection({
  settingService,
  isDesktop = false,
}: {
  settingService: PersonalizationSettingService;
  isDesktop?: boolean;
}) {
  return (
    <div className="space-y-6">
      <SupabaseAccountCard />
      <ApricityPersonalizationProfileInner />
      {isDesktop ? <DesktopPersonalizationEditor settingService={settingService} /> : null}
    </div>
  );
}

function SupabaseAccountCard() {
  let email: string | null = null;
  let displayName: string | null = null;
  try {
    const raw =
      typeof window !== "undefined" ? window.localStorage.getItem("apricity-supabase-auth") : null;
    if (raw) {
      const parsed = JSON.parse(raw) as { user?: { email?: string; displayName?: string } };
      email = parsed?.user?.email ?? null;
      displayName = parsed?.user?.displayName ?? null;
    }
  } catch {
    email = null;
  }
  if (!email) return null;
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card px-4 py-3.5">
      <div className="min-w-0">
        <div className="truncate text-ui-base font-medium text-foreground">
          {displayName || email}
        </div>
        <div className="truncate text-ui-sm text-foreground-subtle">{email}</div>
      </div>
      <button
        type="button"
        onClick={() => {
          const fn = (window as unknown as { __apricitySignOut?: () => void }).__apricitySignOut;
          if (fn) fn();
        }}
        className="h-9 shrink-0 rounded-lg border border-border bg-background px-3.5 text-ui-sm font-medium text-foreground transition hover:bg-hover active:scale-[0.98]"
      >
        Sign out
      </button>
    </div>
  );
}

function ApricityPersonalizationProfileInner() {
  const saved = usePersonalizationProfileStore((s) => s.saved);
  const draft = usePersonalizationProfileStore((s) => s.draft);
  const saving = usePersonalizationProfileStore((s) => s.saving);
  const hydrated = usePersonalizationProfileStore((s) => s.hydrated);
  const hydrate = usePersonalizationProfileStore((s) => s.hydrate);
  const patchDraft = usePersonalizationProfileStore((s) => s.patchDraft);
  const markSaved = usePersonalizationProfileStore((s) => s.markSaved);
  const setSaving = usePersonalizationProfileStore((s) => s.setSaving);

  useEffect(() => {
    if (hydrated) return;
    const local = readStoredProfile();
    hydrate(local);
    void fetch("/api/personalization")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: Partial<PersonalizationProfile> | null) => {
        if (!data) return;
        const merged: PersonalizationProfile = {
          nickname: typeof data.nickname === "string" ? data.nickname : local.nickname,
          tone: TONE_OPTIONS.some((t) => t.id === data.tone)
            ? (data.tone as PersonalizationTone)
            : local.tone,
          instructions:
            typeof data.instructions === "string" ? data.instructions : local.instructions,
        };
        try {
          window.localStorage.setItem(PERSONALIZATION_STORAGE_KEY, JSON.stringify(merged));
        } catch {
          // ignore storage quota errors
        }
        hydrate(merged);
      })
      .catch(() => {
        // stay on local profile if server route is unreachable
      });
  }, [hydrate, hydrated]);

  const isDirty =
    draft.nickname !== saved.nickname ||
    draft.tone !== saved.tone ||
    draft.instructions !== saved.instructions;

  const handleSave = useCallback(async () => {
    setSaving(true);
    const clean: PersonalizationProfile = {
      nickname: draft.nickname.trim().slice(0, 60),
      tone: draft.tone,
      instructions: draft.instructions.trim().slice(0, 4000),
    };
    try {
      window.localStorage.setItem(PERSONALIZATION_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // ignore
    }
    try {
      const resp = await fetch("/api/personalization", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(clean),
      });
      if (!resp.ok) {
        toast("Saved locally (server sync failed).");
      } else {
        toast("Personalization saved.");
      }
      markSaved(clean);
    } catch {
      markSaved(clean);
      toast("Saved locally.");
    } finally {
      setSaving(false);
    }
  }, [draft, markSaved, setSaving]);

  return (
    <div className="space-y-4">
      <SettingsGroupCard>
        <SettingsRow
          label="Nickname"
          description="What Apricity should call you."
          control={
            <Input
              size="lg"
              value={draft.nickname}
              maxLength={60}
              placeholder="e.g. Darsh"
              onChange={(e) => patchDraft({ nickname: e.currentTarget.value })}
              className="w-full max-w-[260px]"
            />
          }
        />
        <SettingsRow
          label="Tone"
          description="How replies should sound."
          detail={
            <div className="flex flex-wrap gap-2 pt-1" role="radiogroup" aria-label="Reply tone">
              {TONE_OPTIONS.map((option) => {
                const selected = draft.tone === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => patchDraft({ tone: option.id })}
                    className={cn(
                      "inline-flex h-9 items-center rounded-full border px-4 text-[13.5px] font-medium transition-[background-color,border-color,color,transform] duration-100 active:scale-[0.97]",
                      selected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-foreground-subtle hover:border-border-hover hover:text-foreground",
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          }
        />
      </SettingsGroupCard>

      <SettingsGroupCard>
        <div className="space-y-3 p-4">
          <div>
            <div className="text-ui-base font-medium text-foreground">Custom instructions</div>
            <p className="mt-1 text-ui-sm text-foreground-subtle">
              Tell Apricity your style or preferences. Core safety rules always come first.
            </p>
          </div>
          <SettingsFormTextarea
            value={draft.instructions}
            maxLength={4000}
            rows={5}
            placeholder="e.g. Explain concepts with short examples. Prefer clean TypeScript."
            onChange={(e) => patchDraft({ instructions: e.currentTarget.value })}
          />
          <div className="flex items-center justify-end gap-2">
            {isDirty ? (
              <Button
                type="button"
                variant="ghost"
                size="default"
                onClick={() => patchDraft(saved)}
              >
                Cancel
              </Button>
            ) : null}
            <Button
              type="button"
              size="default"
              disabled={!isDirty || saving}
              onClick={() => void handleSave()}
            >
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      </SettingsGroupCard>
    </div>
  );
}

const usePersonalizationProfileStore = create<{
  hydrated: boolean;
  saving: boolean;
  saved: PersonalizationProfile;
  draft: PersonalizationProfile;
  hydrate: (profile: PersonalizationProfile) => void;
  patchDraft: (patch: Partial<PersonalizationProfile>) => void;
  markSaved: (profile: PersonalizationProfile) => void;
  setSaving: (saving: boolean) => void;
}>((set) => ({
  hydrated: false,
  saving: false,
  saved: DEFAULT_PROFILE,
  draft: DEFAULT_PROFILE,
  hydrate: (profile) => set({ hydrated: true, saved: profile, draft: profile }),
  patchDraft: (patch) => set((state) => ({ draft: { ...state.draft, ...patch } })),
  markSaved: (profile) => set({ saved: profile, draft: profile }),
  setSaving: (saving) => set({ saving }),
}));

function DesktopPersonalizationEditor({
  settingService,
}: {
  settingService: PersonalizationSettingService;
}) {
  const { intl } = useApricityIntl();
  const readState = usePersonalizationDraftStore((state) => state.readState);
  const baseline = usePersonalizationDraftStore((state) => state.baseline);
  const draft = usePersonalizationDraftStore((state) => state.draft);
  const saving = usePersonalizationDraftStore((state) => state.saving);
  const beginLoad = usePersonalizationDraftStore((state) => state.beginLoad);
  const markLoadSuccess = usePersonalizationDraftStore((state) => state.markLoadSuccess);
  const markLoadError = usePersonalizationDraftStore((state) => state.markLoadError);
  const setDraft = usePersonalizationDraftStore((state) => state.setDraft);
  const beginSave = usePersonalizationDraftStore((state) => state.beginSave);
  const endSaveSuccess = usePersonalizationDraftStore((state) => state.endSaveSuccess);
  const endSaveFailure = usePersonalizationDraftStore((state) => state.endSaveFailure);

  const load = useCallback(async () => {
    const { generation, requestId } = beginLoad(settingService);
    try {
      const result = await settingService.getUserInstructions();
      markLoadSuccess(result, generation, requestId);
    } catch (error) {
      // 读取失败不能当空文件：基线缺失时禁用编辑并提供重试，否则用户输入无法安全保存。
      logger.warn("[PersonalizationSection] Failed to load personalization instructions", {
        error: error instanceof Error ? error.message : String(error),
      });
      markLoadError(generation, requestId);
    }
  }, [beginLoad, markLoadError, markLoadSuccess, settingService]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = useCallback(async () => {
    const generation = usePersonalizationDraftStore.getState().generation;
    beginSave(generation);
    try {
      await settingService.saveUserInstructions(draft);
      endSaveSuccess(draft, generation);
      toast(intl.formatMessage({ id: "settings.personalization.saved" }));
    } catch (error) {
      // 失败时草稿保留在模块级 store：即使保存中切走分区（组件已卸载），重进仍可重试。
      endSaveFailure(generation);
      logger.warn("[PersonalizationSection] Failed to save personalization instructions", {
        error: error instanceof Error ? error.message : String(error),
      });
      toast(intl.formatMessage({ id: "settings.personalization.saveFailed" }));
    }
  }, [beginSave, draft, endSaveFailure, endSaveSuccess, intl, settingService]);

  const draftBytes = useMemo(() => countUtf8Bytes(draft), [draft]);
  const overLimit = draftBytes > USER_INSTRUCTIONS_MAX_BYTES;
  const dirty = readState === "ready" && draft !== baseline;
  const canSave = dirty && !overLimit && !saving;

  return (
    // 编辑器直接铺在页面背景上（同参照界面）；指令是自然语言，不用等宽字体。
    <div className="space-y-4">
      <p className="text-ui-base text-foreground-subtle">
        {intl.formatMessage({ id: "settings.personalization.description" })}
      </p>
      {readState === "error" ? (
        <div className="space-y-2">
          <p className="text-ui-base text-foreground-subtle">
            {intl.formatMessage({ id: "settings.personalization.loadFailed" })}
          </p>
          <Button variant="outline" size="sm" onClick={() => void load()}>
            {intl.formatMessage({ id: "common.retry" })}
          </Button>
        </div>
      ) : null}
      {/* 基础 Textarea 的 border-input 在浅色主题是白色（白底上不可见），改用
          SettingsFormTextarea 的 border-input-border：各主题下都是清晰的灰色框线。
          读取成功前禁用：没有基线就无法判定脏态，保存门控也不应放行。 */}
      <SettingsFormTextarea
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          // Ctrl/Cmd+S 与保存按钮等价（同时阻止浏览器“保存网页”对话框）；门控与按钮一致。
          if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
            event.preventDefault();
            if (canSave) {
              void handleSave();
            }
          }
        }}
        spellCheck={false}
        disabled={readState !== "ready" || saving}
        className="min-h-64 w-full text-ui-base"
        placeholder={intl.formatMessage({ id: "settings.personalization.placeholder" })}
        aria-label={intl.formatMessage({ id: "settings.personalization.editorLabel" })}
        data-testid={TID_SETTINGS_PERSONALIZATION_EDITOR}
      />
      <div className="flex items-start justify-between gap-3">
        {overLimit ? (
          <p
            className="text-ui-base text-destructive"
            data-testid={TID_SETTINGS_PERSONALIZATION_SIZE_HINT}
          >
            {intl.formatMessage({ id: "settings.personalization.sizeOverLimit" })}
          </p>
        ) : (
          <span />
        )}
        <span
          className={`text-ui-sm ${overLimit ? "text-destructive" : "text-foreground-subtlest"}`}
        >
          {intl.formatMessage(
            { id: "settings.personalization.sizeCount" },
            {
              used: formatKb(draftBytes),
              limit: formatKb(USER_INSTRUCTIONS_MAX_BYTES),
            },
          )}
        </span>
      </div>
      <SettingsFormActions>
        <Button
          size="lg"
          disabled={!canSave}
          onClick={() => void handleSave()}
          data-testid={TID_SETTINGS_PERSONALIZATION_SAVE}
        >
          {intl.formatMessage({ id: "common.save" })}
        </Button>
        <Button
          variant="ghost"
          size="lg"
          disabled={!dirty || saving}
          onClick={() => setDraft(baseline)}
          data-testid={TID_SETTINGS_PERSONALIZATION_CANCEL}
        >
          {intl.formatMessage({ id: "common.cancel" })}
        </Button>
        {dirty && !overLimit ? (
          <span className="self-center text-ui-base text-foreground-subtle">
            {intl.formatMessage({ id: "settings.personalization.unsaved" })}
          </span>
        ) : null}
      </SettingsFormActions>
    </div>
  );
}
