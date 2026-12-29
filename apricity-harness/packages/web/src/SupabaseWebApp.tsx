import { ApricityBrandMark, ContentStudioWorkspace } from "@apricity/ui";
import {
  ArrowUp,
  ChevronDown,
  FileText,
  LayoutGrid,
  LoaderCircle,
  LogOut,
  Menu,
  Mic,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Square,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { readStoredAuthSession, type StoredAuthSession } from "./auth/SupabaseAuthGate.js";
import { MarkdownMessage } from "./components/MarkdownMessage.js";

interface ChatSummary {
  id: string;
  title: string;
  model: string;
  reasoning_effort: ReasoningEffort;
  created_at?: string;
  updated_at?: string;
}

interface ChatAttachment {
  url: string;
  name: string;
  mime: string;
  kind: "image" | "document";
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  attachments?: ChatAttachment[];
  created_at?: string;
}

type ReasoningEffort = "none" | "low" | "medium" | "high";

interface ModelOption {
  id: string;
  label: string;
  vision: boolean;
  supportsEffort: boolean;
}

const MODEL_OPTIONS: ModelOption[] = [
  { id: "sarvam-105b", label: "sarvam-105b", vision: false, supportsEffort: true },
  { id: "glm5.3-flash", label: "glm5.3-flash", vision: true, supportsEffort: true },
];

const EFFORT_STEPS: ReasoningEffort[] = ["none", "low", "medium", "high"];

const EFFORT_LABELS: Record<ReasoningEffort, string> = {
  none: "Off",
  low: "Low",
  medium: "Medium",
  high: "High",
};

interface DailyUsageSnapshot {
  day: string;
  tokensUsed: number;
  limitTokens: number;
  remainingTokens: number;
  requestCount: number;
  byModel: Record<string, number>;
}

function formatTokenCount(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

const TONE_OPTIONS = [
  { value: "friendly", label: "Friendly" },
  { value: "concise", label: "Concise" },
  { value: "professional", label: "Professional" },
  { value: "direct", label: "Direct" },
  { value: "playful", label: "Playful" },
];

function formatRelativeTime(iso?: string): string {
  if (!iso) return "";
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 60_000) return "now";
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

function openAuthModal(): void {
  const w = window as unknown as { __apricityOpenAuth?: () => void };
  w.__apricityOpenAuth?.();
}

function triggerSignOut(): void {
  const w = window as unknown as { __apricitySignOut?: () => void };
  w.__apricitySignOut?.();
}

/**
 * Public Web workspace powered 100% by Supabase Auth + Postgres + ImageKit + Cloudinary
 * (zero /ws, zero apricity-cli, zero db.sqlite). Preserves the exact Apricity UI layout.
 */
export function SupabaseWebApp() {
  const [session, setSession] = useState<StoredAuthSession | null>(() => readStoredAuthSession());
  const [activeView, setActiveView] = useState<"chat" | "content-studio">("chat");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [chatsLoading, setChatsLoading] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);

  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [model, setModel] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem("apricity-web-model");
      if (saved === "glm5.3-flash" || saved === "glm5.3") return "glm5.3-flash";
      if (saved === "sarvam-105b" || saved === "sarvam-105b-conversations") return "sarvam-105b";
      return "sarvam-105b";
    } catch {
      return "sarvam-105b";
    }
  });
  const [effort, setEffort] = useState<ReasoningEffort>(() => {
    try {
      const saved = window.localStorage.getItem("apricity-web-effort");
      if (saved === "none" || saved === "low" || saved === "medium" || saved === "high") {
        return saved;
      }
    } catch {
      // ignore
    }
    return "high";
  });
  const [modelMenuOpen, setModelMenuOpen] = useState(false);

  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<"general" | "usage">("general");
  const [usage, setUsage] = useState<DailyUsageSnapshot | null>(null);
  const [usageLoading, setUsageLoading] = useState(false);
  const [usageError, setUsageError] = useState<string | null>(null);
  const [nickname, setNickname] = useState("");
  const [tone, setTone] = useState("friendly");
  const [instructions, setInstructions] = useState("");
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsNotice, setPrefsNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const modelMenuRef = useRef<HTMLDivElement | null>(null);

  const loadChats = useCallback(async () => {
    const auth = readStoredAuthSession();
    if (!auth) {
      setChats([]);
      return;
    }
    setChatsLoading(true);
    try {
      const resp = await fetch("/api/chats", { cache: "no-store" });
      if (!resp.ok) return;
      const data = (await resp.json()) as { conversations?: ChatSummary[] };
      setChats(Array.isArray(data.conversations) ? data.conversations : []);
    } finally {
      setChatsLoading(false);
    }
  }, []);

  const loadPersonalization = useCallback(async () => {
    const auth = readStoredAuthSession();
    if (!auth) return;
    try {
      const resp = await fetch("/api/personalization", { cache: "no-store" });
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        nickname?: string;
        tone?: string;
        instructions?: string;
      };
      setNickname(data.nickname ?? "");
      setTone(data.tone ?? "friendly");
      setInstructions(data.instructions ?? "");
    } catch {
      // ignore
    }
  }, []);

  const loadUsage = useCallback(async () => {
    const auth = readStoredAuthSession();
    if (!auth) {
      setUsage(null);
      return;
    }
    setUsageLoading(true);
    setUsageError(null);
    try {
      const resp = await fetch("/api/usage", { cache: "no-store" });
      if (!resp.ok) {
        const d = (await resp.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(d?.error?.message || "Could not load usage.");
      }
      const data = (await resp.json()) as DailyUsageSnapshot;
      setUsage(data);
    } catch (err) {
      setUsageError(err instanceof Error ? err.message : "Could not load usage.");
    } finally {
      setUsageLoading(false);
    }
  }, []);

  useEffect(() => {
    if (settingsOpen && settingsTab === "usage") {
      void loadUsage();
    }
  }, [settingsOpen, settingsTab, loadUsage]);

  useEffect(() => {
    void loadChats();
    void loadPersonalization();
    const onAuthChange = () => {
      const next = readStoredAuthSession();
      setSession(next);
      if (!next) {
        setChats([]);
        setActiveChatId(null);
        setMessages([]);
      } else {
        void loadChats();
        void loadPersonalization();
      }
    };
    window.addEventListener("apricity-auth-change", onAuthChange);
    return () => window.removeEventListener("apricity-auth-change", onAuthChange);
  }, [loadChats, loadPersonalization]);

  useEffect(() => {
    try {
      window.localStorage.setItem("apricity-web-model", model);
      window.localStorage.setItem("apricity-web-effort", effort);
    } catch {
      // ignore
    }
  }, [model, effort]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        handleNewTask();
      }
      if (e.key === "Escape") {
        setModelMenuOpen(false);
        setSettingsOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (modelMenuRef.current && !modelMenuRef.current.contains(e.target as Node)) {
        setModelMenuOpen(false);
      }
    };
    if (modelMenuOpen) document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [modelMenuOpen]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, streaming]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [input]);

  const handleNewTask = () => {
    abortRef.current?.abort();
    setStreaming(false);
    setActiveView("chat");
    setActiveChatId(null);
    setMessages([]);
    setAttachments([]);
    setError(null);
    setMobileMenuOpen(false);
    window.setTimeout(() => textareaRef.current?.focus(), 40);
  };

  const handleOpenChat = async (chat: ChatSummary) => {
    abortRef.current?.abort();
    setStreaming(false);
    setActiveView("chat");
    setActiveChatId(chat.id);
    setMobileMenuOpen(false);
    setError(null);
    setMessagesLoading(true);
    try {
      const resp = await fetch(`/api/chats/${encodeURIComponent(chat.id)}/messages`, {
        cache: "no-store",
      });
      if (!resp.ok) throw new Error("Could not load messages.");
      const data = (await resp.json()) as {
        messages?: Array<{
          id: string;
          role: string;
          content: string;
          metadata?: { attachments?: ChatAttachment[] };
          created_at?: string;
        }>;
      };
      const loaded: ChatMessage[] = (data.messages ?? [])
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({
          id: m.id,
          role: m.role as "user" | "assistant",
          content: m.content,
          ...(Array.isArray(m.metadata?.attachments) && m.metadata.attachments.length > 0
            ? { attachments: m.metadata.attachments }
            : {}),
          created_at: m.created_at,
        }));
      setMessages(loaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load conversation.");
    } finally {
      setMessagesLoading(false);
    }
  };

  const handleDeleteChat = async (id: string) => {
    try {
      await fetch(`/api/chats/${encodeURIComponent(id)}`, { method: "DELETE" });
      setChats((prev) => prev.filter((c) => c.id !== id));
      if (activeChatId === id) {
        setActiveChatId(null);
        setMessages([]);
      }
    } catch {
      setError("Could not delete conversation.");
    }
  };

  const handleUploadFile = async (file: File | undefined) => {
    if (!file) return;
    if (!readStoredAuthSession()) {
      openAuthModal();
      return;
    }
    setError(null);
    setUploadingFile(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const resp = await fetch("/api/media/upload", { method: "POST", body: form });
      const data = (await resp.json().catch(() => null)) as {
        url?: string;
        originalName?: string;
        mime?: string;
        kind?: "image" | "document";
        error?: { message?: string };
      } | null;
      if (!resp.ok || !data?.url) {
        throw new Error(data?.error?.message || "Upload failed.");
      }
      setAttachments((prev) => [
        ...prev,
        {
          url: data.url!,
          name: data.originalName || file.name,
          mime: data.mime || file.type || "application/octet-stream",
          kind: data.kind || (file.type.startsWith("image/") ? "image" : "document"),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload file.");
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleToggleDictation = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Microphone access is not available in this browser.");
      return;
    }
    try {
      setError(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        void (async () => {
          setTranscribing(true);
          try {
            const form = new FormData();
            form.append("file", blob, "dictate.webm");
            form.append("mode", "codemix");
            const resp = await fetch("/api/sarvam/stt", { method: "POST", body: form });
            const data = (await resp.json().catch(() => null)) as {
              transcript?: string;
              error?: { message?: string };
            } | null;
            if (!resp.ok) throw new Error(data?.error?.message || "Transcription failed.");
            if (data?.transcript) {
              setInput((prev) => (prev ? `${prev} ${data.transcript}` : data.transcript!));
            }
          } catch (err) {
            setError(err instanceof Error ? err.message : "Voice transcription failed.");
          } finally {
            setTranscribing(false);
          }
        })();
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError("Could not start microphone recording.");
    }
  };

  const handleSend = async () => {
    const trimmed = input.trim();
    if ((!trimmed && attachments.length === 0) || streaming) return;
    if (!readStoredAuthSession()) {
      openAuthModal();
      return;
    }

    setError(null);
    const outgoingAttachments = [...attachments];
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      content: trimmed || `Attached ${outgoingAttachments.map((a) => a.name).join(", ")}`,
      ...(outgoingAttachments.length > 0 ? { attachments: outgoingAttachments } : {}),
    };
    const assistantPlaceholderId = `a_${Date.now()}`;
    const assistantMsg: ChatMessage = {
      id: assistantPlaceholderId,
      role: "assistant",
      content: "",
    };

    const historyForApi = [...messages, userMsg].map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setInput("");
    setAttachments([]);
    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const resp = await fetch("/api/web-chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          ...(activeChatId ? { conversationId: activeChatId } : {}),
          model,
          reasoningEffort: effort,
          messages: historyForApi,
          ...(outgoingAttachments.length > 0 ? { attachments: outgoingAttachments } : {}),
        }),
      });

      if (resp.status === 401) {
        openAuthModal();
        throw new Error("Please sign in to chat.");
      }
      if (!resp.ok || !resp.body) {
        const errData = (await resp.json().catch(() => null)) as {
          error?: { message?: string } | string;
        } | null;
        const msg =
          typeof errData?.error === "string"
            ? errData.error
            : errData?.error?.message || `Failed to send (${resp.status}).`;
        throw new Error(msg);
      }

      const convIdFromHeader = resp.headers.get("X-Conversation-Id");
      if (convIdFromHeader && convIdFromHeader !== activeChatId) {
        setActiveChatId(convIdFromHeader);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulated = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const parsed = JSON.parse(payload) as {
              choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>;
            };
            const delta =
              parsed.choices?.[0]?.delta?.content ??
              parsed.choices?.[0]?.message?.content ??
              "";
            if (delta) {
              accumulated += delta;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantPlaceholderId ? { ...m, content: accumulated } : m,
                ),
              );
            }
          } catch {
            // ignore partial SSE JSON
          }
        }
      }

      void loadChats();
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") {
        return;
      }
      const msg = err instanceof Error ? err.message : "Failed to send message.";
      setError(msg);
      setMessages((prev) => prev.filter((m) => m.id !== assistantPlaceholderId));
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleSavePersonalization = async () => {
    setSavingPrefs(true);
    setPrefsNotice(null);
    try {
      const resp = await fetch("/api/personalization", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname, tone, instructions }),
      });
      if (!resp.ok) {
        const data = (await resp.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(data?.error?.message || "Could not save preferences.");
      }
      setPrefsNotice("Saved to your account.");
    } catch (err) {
      setPrefsNotice(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSavingPrefs(false);
    }
  };

  if (activeView === "content-studio") {
    return <ContentStudioWorkspace onBackToWorkspace={() => setActiveView("chat")} />;
  }

  const activeChat = activeChatId ? chats.find((c) => c.id === activeChatId) ?? null : null;
  const filteredChats = searchQuery.trim()
    ? chats.filter((c) => c.title.toLowerCase().includes(searchQuery.trim().toLowerCase()))
    : chats;
  const selectedModel = MODEL_OPTIONS.find((m) => m.id === model) ?? MODEL_OPTIONS[0]!;
  const isHome = !activeChatId && messages.length === 0;

  const renderComposer = (placeholder: string) => (
    <div className="w-full max-w-[740px] rounded-[22px] border border-[#e5e7eb] bg-white px-4 pb-3 pt-3.5 shadow-[0_8px_30px_rgba(15,23,42,0.06)] transition focus-within:border-[#cbd5e1]">
      {attachments.length > 0 ? (
        <div className="mb-2.5 flex flex-wrap gap-2">
          {attachments.map((att, idx) => (
            <div
              key={`${att.url}-${idx}`}
              className="flex max-w-[220px] items-center gap-2 rounded-xl border border-[#e5e7eb] bg-[#f8fafc] px-2 py-1.5 text-[12.5px] text-[#334155]"
            >
              {att.kind === "image" ? (
                <img
                  src={att.url}
                  alt={att.name}
                  className="size-7 shrink-0 rounded-md object-cover"
                />
              ) : (
                <FileText className="size-4 shrink-0 text-[#64748b]" aria-hidden="true" />
              )}
              <span className="truncate">{att.name}</span>
              <button
                type="button"
                aria-label={`Remove ${att.name}`}
                onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                className="shrink-0 cursor-pointer rounded p-0.5 text-[#64748b] hover:bg-[#e2e8f0] hover:text-[#0f172a]"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      <textarea
        ref={textareaRef}
        rows={1}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void handleSend();
          }
        }}
        placeholder={placeholder}
        className="w-full resize-none border-none bg-transparent text-[15px] leading-relaxed text-[#0f172a] placeholder:text-[#94a3b8] focus:outline-none"
      />

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.pdf,.txt,.md,.csv,.json,.doc,.docx"
            hidden
            onChange={(e) => void handleUploadFile(e.target.files?.[0])}
          />
          <button
            type="button"
            aria-label="Attach image or document"
            disabled={uploadingFile}
            onClick={() => fileInputRef.current?.click()}
            className="flex size-9 cursor-pointer items-center justify-center rounded-full text-[#475569] transition hover:bg-[#f1f5f9] hover:text-[#0f172a] disabled:opacity-50"
          >
            {uploadingFile ? (
              <LoaderCircle className="size-[18px] animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="size-[18px]" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="relative" ref={modelMenuRef}>
            <button
              type="button"
              onClick={() => setModelMenuOpen((v) => !v)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-[#334155] transition hover:bg-[#f1f5f9]"
            >
              <span>{selectedModel.label}</span>
              <span className="text-[#64748b]">{EFFORT_LABELS[effort]}</span>
              <ChevronDown className="size-3.5 text-[#64748b]" aria-hidden="true" />
            </button>

            {modelMenuOpen ? (
              <div
                role="menu"
                className="absolute bottom-full right-0 z-30 mb-2 w-64 rounded-2xl border border-[#e5e7eb] bg-white p-2 shadow-[0_12px_36px_rgba(15,23,42,0.14)]"
              >
                <div className="px-2 pb-1 pt-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#94a3b8]">
                  Model
                </div>
                {MODEL_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setModel(opt.id);
                      setModelMenuOpen(false);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-left text-[13px] transition ${
                      model === opt.id
                        ? "bg-[#f1f5f9] font-medium text-[#0f172a]"
                        : "text-[#334155] hover:bg-[#f8fafc]"
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                    {opt.vision ? (
                      <span className="ml-2 shrink-0 rounded-md bg-[#eff6ff] px-1.5 py-0.5 text-[10.5px] font-medium text-[#1d4ed8]">
                        Vision
                      </span>
                    ) : null}
                  </button>
                ))}
                <div className="my-1.5 h-px bg-[#e5e7eb]" />
                <div className="flex items-center justify-between px-2 pb-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#94a3b8]">
                    Reasoning
                  </span>
                  <span className="text-[12px] font-medium text-[#0f172a]">
                    {EFFORT_LABELS[effort]}
                  </span>
                </div>
                <div className="px-2 pb-1.5">
                  <input
                    type="range"
                    min={0}
                    max={3}
                    step={1}
                    aria-label="Reasoning effort"
                    value={Math.max(0, EFFORT_STEPS.indexOf(effort))}
                    onChange={(e) => {
                      const next = EFFORT_STEPS[Number(e.target.value)] ?? "none";
                      setEffort(next);
                    }}
                    className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[#e2e8f0] accent-[#0f172a]"
                  />
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#64748b]">
                    {EFFORT_STEPS.map((lv) => (
                      <button
                        key={lv}
                        type="button"
                        onClick={() => setEffort(lv)}
                        className={`cursor-pointer transition ${
                          effort === lv ? "font-semibold text-[#0f172a]" : "hover:text-[#0f172a]"
                        }`}
                      >
                        {EFFORT_LABELS[lv]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            aria-label={recording ? "Stop dictation" : "Dictate message"}
            disabled={transcribing}
            onClick={() => void handleToggleDictation()}
            className={`flex size-9 cursor-pointer items-center justify-center rounded-full transition ${
              recording
                ? "bg-red-50 text-red-600 hover:bg-red-100"
                : "text-[#475569] hover:bg-[#f1f5f9] hover:text-[#0f172a]"
            }`}
          >
            {transcribing ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : recording ? (
              <Square className="size-3.5 fill-current" aria-hidden="true" />
            ) : (
              <Mic className="size-[17px]" aria-hidden="true" />
            )}
          </button>

          {streaming ? (
            <button
              type="button"
              aria-label="Stop generating"
              onClick={() => {
                abortRef.current?.abort();
                setStreaming(false);
              }}
              className="flex size-9 cursor-pointer items-center justify-center rounded-full bg-[#0f172a] text-white transition hover:opacity-90"
            >
              <Square className="size-3.5 fill-current" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              aria-label="Send message"
              disabled={!input.trim() && attachments.length === 0}
              onClick={() => void handleSend()}
              className="flex size-9 cursor-pointer items-center justify-center rounded-full bg-[#0f172a] text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ArrowUp className="size-[18px]" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#f7f7f8] text-[#18181b]">
      <div className="flex h-14 shrink-0 items-center justify-between px-3">
        <ApricityBrandMark onClick={handleNewTask} />
        <button
          type="button"
          aria-label="Collapse sidebar"
          onClick={() => {
            setSidebarOpen(false);
            setMobileMenuOpen(false);
          }}
          className="flex size-8 cursor-pointer items-center justify-center rounded-lg text-[#64748b] transition hover:bg-[#e9eaec] hover:text-[#0f172a]"
        >
          <PanelLeft className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-1 px-2.5 pb-3">
        <button
          type="button"
          onClick={handleNewTask}
          className="flex h-10 w-full cursor-pointer items-center justify-between rounded-[11px] border border-[#e5e7eb] bg-white px-3 text-[13.5px] font-medium text-[#0f172a] shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition hover:bg-[#f8fafc]"
        >
          <span className="inline-flex items-center gap-2.5">
            <Plus className="size-4" aria-hidden="true" />
            <span>New task</span>
          </span>
          <span className="rounded-md border border-[#e5e7eb] bg-[#f8fafc] px-1.5 py-0.5 text-[11px] font-normal text-[#64748b]">
            Ctrl+N
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveView("content-studio");
            setMobileMenuOpen(false);
          }}
          className="flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 text-[13.5px] font-medium text-[#3f3f46] transition hover:bg-[#ececef] hover:text-[#0f172a]"
        >
          <LayoutGrid className="size-4 text-[#52525b]" aria-hidden="true" />
          <span>Content Studio</span>
        </button>
      </div>

      <div className="flex items-center justify-between px-4 pb-1.5 pt-2">
        <span className="text-[12.5px] font-semibold text-[#52525b]">Task list</span>
        <button
          type="button"
          aria-label="Search chats"
          onClick={() => setSearchOpen((v) => !v)}
          className="flex size-7 cursor-pointer items-center justify-center rounded-md text-[#64748b] transition hover:bg-[#e9eaec] hover:text-[#0f172a]"
        >
          <Search className="size-3.5" aria-hidden="true" />
        </button>
      </div>

      {searchOpen ? (
        <div className="px-2.5 pb-2">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter tasks..."
            className="h-9 w-full rounded-lg border border-[#e5e7eb] bg-white px-3 text-[13px] text-[#0f172a] focus:border-[#2563eb] focus:outline-none"
          />
        </div>
      ) : null}

      <div className="flex-1 overflow-y-auto overscroll-contain px-2.5 pb-3">
        <div className="px-2 pb-1 text-[11.5px] font-medium text-[#94a3b8]">Tasks</div>
        {chatsLoading && chats.length === 0 ? (
          <div className="px-3 py-6 text-center text-[13px] text-[#94a3b8]">Loading chats...</div>
        ) : filteredChats.length === 0 ? (
          <div className="px-3 py-6 text-center text-[13px] text-[#94a3b8]">
            {session ? "No tasks yet" : "Sign in to save chats"}
          </div>
        ) : (
          <ul className="space-y-0.5">
            {filteredChats.map((chat) => {
              const isActive = chat.id === activeChatId;
              return (
                <li key={chat.id} className="group relative flex items-center">
                  <button
                    type="button"
                    onClick={() => void handleOpenChat(chat)}
                    className={`flex min-h-[38px] w-full cursor-pointer items-center justify-between gap-2 rounded-[9px] px-2.5 py-1.5 pr-9 text-left text-[13.5px] transition ${
                      isActive
                        ? "bg-[#e7e8eb] font-medium text-[#0f172a]"
                        : "text-[#3f3f46] hover:bg-[#ececef] hover:text-[#0f172a]"
                    }`}
                  >
                    <span className="truncate">{chat.title}</span>
                    <span className="shrink-0 text-[11px] tabular-nums text-[#94a3b8] group-hover:hidden">
                      {formatRelativeTime(chat.updated_at || chat.created_at)}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${chat.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDeleteChat(chat.id);
                    }}
                    className="absolute right-1.5 flex size-7 cursor-pointer items-center justify-center rounded-md text-[#71717a] opacity-0 transition hover:bg-[#dfe1e5] hover:text-[#0f172a] focus-visible:opacity-100 group-hover:opacity-100"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-t border-[#e5e7eb] px-2.5">
        <button
          type="button"
          onClick={() => {
            if (session) setSettingsOpen(true);
            else openAuthModal();
          }}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition hover:bg-[#ececef]"
        >
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-[#e5e7eb] bg-white text-[#52525b]">
            <UserRound className="size-3.5" aria-hidden="true" />
          </span>
          <span className="truncate text-[13.5px] font-medium text-[#18181b]">
            {session ? session.user.displayName : "Connect"}
          </span>
        </button>

        <button
          type="button"
          aria-label="Settings"
          onClick={() => {
            if (session) setSettingsOpen(true);
            else openAuthModal();
          }}
          className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#52525b] transition hover:bg-[#ececef] hover:text-[#0f172a]"
        >
          <Settings className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );

  return (
    <div
      className="flex h-dvh w-full overflow-hidden bg-white text-[#0f172a]"
      style={{ colorScheme: "light" }}
    >
      {/* Desktop sidebar */}
      {sidebarOpen ? (
        <aside className="hidden w-64 shrink-0 border-r border-[#e5e7eb] md:block">
          {sidebarContent}
        </aside>
      ) : null}

      {/* Mobile drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <button
            type="button"
            aria-label="Close navigation menu"
            className="fixed inset-0 bg-black/25"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 border-r border-[#e5e7eb] shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      {/* Main chat area */}
      <main className="flex min-w-0 flex-1 flex-col bg-white">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileMenuOpen(true)}
              className="flex size-9 cursor-pointer items-center justify-center rounded-lg text-[#475569] hover:bg-[#f1f5f9] md:hidden"
            >
              <Menu className="size-5" aria-hidden="true" />
            </button>
            {!sidebarOpen ? (
              <button
                type="button"
                aria-label="Expand sidebar"
                onClick={() => setSidebarOpen(true)}
                className="hidden size-9 cursor-pointer items-center justify-center rounded-lg text-[#475569] hover:bg-[#f1f5f9] md:flex"
              >
                <PanelLeft className="size-4" aria-hidden="true" />
              </button>
            ) : null}
            {activeChat ? (
              <h1 className="truncate text-[14.5px] font-semibold text-[#0f172a]">
                {activeChat.title}
              </h1>
            ) : null}
          </div>
        </header>

        {isHome ? (
          <div className="flex flex-1 flex-col items-center justify-center px-4 pb-16">
            <h1 className="mb-7 text-center text-[28px] font-semibold tracking-[-0.03em] text-[#0f172a] sm:text-[32px]">
              What are we working on today?
            </h1>
            {error ? (
              <div
                role="alert"
                className="mb-4 w-full max-w-[740px] rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-[13.5px] text-red-700"
              >
                {error}
              </div>
            ) : null}
            {renderComposer("Ask anything...")}
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-2">
              <div className="mx-auto flex w-full max-w-[760px] flex-col gap-6">
                {messagesLoading ? (
                  <div className="py-12 text-center text-[14px] text-[#64748b]">
                    Loading conversation...
                  </div>
                ) : (
                  messages.map((msg) =>
                    msg.role === "user" ? (
                      <div key={msg.id} className="flex flex-col items-end gap-2">
                        {msg.attachments && msg.attachments.length > 0 ? (
                          <div className="flex flex-wrap justify-end gap-2">
                            {msg.attachments.map((att, idx) =>
                              att.kind === "image" ? (
                                <img
                                  key={`${att.url}-${idx}`}
                                  src={att.url}
                                  alt={att.name}
                                  className="max-h-44 max-w-[260px] rounded-xl border border-[#e5e7eb] object-cover"
                                />
                              ) : (
                                <a
                                  key={`${att.url}-${idx}`}
                                  href={att.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#e5e7eb] bg-[#f8fafc] px-3 py-1.5 text-[12.5px] text-[#334155] hover:bg-[#f1f5f9]"
                                >
                                  <FileText className="size-3.5" aria-hidden="true" />
                                  <span className="max-w-[200px] truncate">{att.name}</span>
                                </a>
                              ),
                            )}
                          </div>
                        ) : null}
                        <div className="max-w-[82%] whitespace-pre-wrap rounded-[18px] bg-[#f3f4f6] px-4 py-2.5 text-[15px] leading-relaxed text-[#0f172a]">
                          {msg.content}
                        </div>
                      </div>
                    ) : (
                      <div key={msg.id} className="min-w-0">
                        {msg.content ? (
                          <MarkdownMessage content={msg.content} />
                        ) : streaming ? (
                          <div className="inline-flex items-center gap-2 text-[14px] text-[#64748b]">
                            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                            <span>Thinking...</span>
                          </div>
                        ) : null}
                      </div>
                    ),
                  )
                )}
                {error ? (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-[13.5px] text-red-700"
                  >
                    {error}
                  </div>
                ) : null}
                <div ref={scrollEndRef} />
              </div>
            </div>

            <div className="shrink-0 bg-gradient-to-t from-white via-white to-white/90 px-4 pb-5 pt-2">
              <div className="mx-auto flex max-w-[740px] justify-center">
                {renderComposer("Ask for follow-up changes")}
              </div>
            </div>
          </>
        )}
      </main>

      {/* Personalization & Account Settings Modal */}
      {settingsOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 px-4 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-[480px] rounded-2xl border border-[#e5e7eb] bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-[18px] font-semibold text-[#0f172a]">Settings</h2>
              <button
                type="button"
                aria-label="Close settings"
                onClick={() => setSettingsOpen(false)}
                className="flex size-8 cursor-pointer items-center justify-center rounded-lg text-[#64748b] hover:bg-[#f1f5f9]"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mb-4 flex gap-1 rounded-xl border border-[#e5e7eb] bg-[#f8fafc] p-1">
              <button
                type="button"
                onClick={() => setSettingsTab("general")}
                className={`h-8 flex-1 cursor-pointer rounded-lg text-[13px] font-medium transition ${
                  settingsTab === "general"
                    ? "bg-white text-[#0f172a] shadow-sm"
                    : "text-[#64748b] hover:text-[#0f172a]"
                }`}
              >
                General
              </button>
              <button
                type="button"
                onClick={() => setSettingsTab("usage")}
                className={`h-8 flex-1 cursor-pointer rounded-lg text-[13px] font-medium transition ${
                  settingsTab === "usage"
                    ? "bg-white text-[#0f172a] shadow-sm"
                    : "text-[#64748b] hover:text-[#0f172a]"
                }`}
              >
                Usage
              </button>
            </div>

            {settingsTab === "general" ? (
              <div className="space-y-3.5">
                {session ? (
                  <div className="flex items-center justify-between rounded-xl border border-[#e5e7eb] bg-[#f8fafc] px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate text-[14px] font-medium text-[#0f172a]">
                        {session.user.displayName}
                      </div>
                      <div className="truncate text-[12.5px] text-[#64748b]">{session.user.email}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsOpen(false);
                        triggerSignOut();
                      }}
                      className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#e2e8f0] bg-white px-3 text-[13px] font-medium text-[#334155] hover:bg-[#f1f5f9]"
                    >
                      <LogOut className="size-3.5" aria-hidden="true" />
                      <span>Sign out</span>
                    </button>
                  </div>
                ) : null}

                <div>
                  <label htmlFor="pref-nick" className="mb-1 block text-[13px] font-medium text-[#334155]">
                    Nickname
                  </label>
                  <input
                    id="pref-nick"
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="What should Apricity call you?"
                    className="h-10 w-full rounded-xl border border-[#e5e7eb] px-3 text-[14px] focus:border-[#2563eb] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="pref-tone" className="mb-1 block text-[13px] font-medium text-[#334155]">
                    Default tone
                  </label>
                  <select
                    id="pref-tone"
                    value={tone}
                    onChange={(e) => setTone(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[#e5e7eb] bg-white px-3 text-[14px] focus:border-[#2563eb] focus:outline-none"
                  >
                    {TONE_OPTIONS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="pref-inst" className="mb-1 block text-[13px] font-medium text-[#334155]">
                    Custom instructions
                  </label>
                  <textarea
                    id="pref-inst"
                    rows={3}
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    placeholder="Example: Answer in crisp Hinglish and show code first."
                    className="w-full rounded-xl border border-[#e5e7eb] p-3 text-[14px] focus:border-[#2563eb] focus:outline-none"
                  />
                </div>

                {prefsNotice ? (
                  <div className="text-[13px] text-[#334155]">{prefsNotice}</div>
                ) : null}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(false)}
                    className="h-10 cursor-pointer rounded-xl border border-[#e5e7eb] px-4 text-[13.5px] font-medium text-[#334155] hover:bg-[#f8fafc]"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    disabled={savingPrefs}
                    onClick={() => void handleSavePersonalization()}
                    className="h-10 cursor-pointer rounded-xl bg-[#0f172a] px-4 text-[13.5px] font-medium text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {savingPrefs ? "Saving..." : "Save"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {usageLoading ? (
                  <div className="py-8 text-center text-[13.5px] text-[#64748b]">
                    Loading today&apos;s usage...
                  </div>
                ) : usageError ? (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">
                    {usageError}
                  </div>
                ) : usage ? (
                  <>
                    <div className="rounded-xl border border-[#e5e7eb] bg-[#f8fafc] p-4">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[13px] font-medium text-[#334155]">
                          Daily allowance
                        </span>
                        <span className="text-[13px] font-semibold tabular-nums text-[#0f172a]">
                          {formatTokenCount(usage.tokensUsed)} / {formatTokenCount(usage.limitTokens)}
                        </span>
                      </div>
                      <div
                        className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#e2e8f0]"
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={usage.limitTokens}
                        aria-valuenow={Math.min(usage.tokensUsed, usage.limitTokens)}
                      >
                        <div
                          className="h-full rounded-full bg-[#0f172a] transition-all"
                          style={{
                            width: `${Math.min(
                              100,
                              usage.limitTokens > 0
                                ? Math.round((usage.tokensUsed / usage.limitTokens) * 100)
                                : 0,
                            )}%`,
                          }}
                        />
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[12px] text-[#64748b]">
                        <span className="tabular-nums">
                          {formatTokenCount(usage.remainingTokens)} remaining today
                        </span>
                        <span className="tabular-nums">{usage.requestCount} requests</span>
                      </div>
                    </div>

                    {Object.keys(usage.byModel).length > 0 ? (
                      <div className="space-y-1.5">
                        <div className="text-[12px] font-medium text-[#64748b]">By model</div>
                        <div className="divide-y divide-[#f1f5f9] rounded-xl border border-[#e5e7eb]">
                          {Object.entries(usage.byModel).map(([mId, count]) => (
                            <div
                              key={mId}
                              className="flex items-center justify-between px-3.5 py-2 text-[13px]"
                            >
                              <span className="font-medium text-[#334155]">{mId}</span>
                              <span className="tabular-nums text-[#64748b]">
                                {formatTokenCount(count)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    <p className="text-[12px] text-[#64748b]">
                      Resets daily at 00:00 UTC ({usage.day}).
                    </p>
                  </>
                ) : (
                  <div className="py-6 text-center text-[13.5px] text-[#64748b]">
                    Sign in to view your daily usage.
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void loadUsage()}
                    className="h-10 cursor-pointer rounded-xl border border-[#e5e7eb] px-4 text-[13.5px] font-medium text-[#334155] hover:bg-[#f8fafc]"
                  >
                    Refresh
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(false)}
                    className="h-10 cursor-pointer rounded-xl bg-[#0f172a] px-4 text-[13.5px] font-medium text-white hover:opacity-90"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
