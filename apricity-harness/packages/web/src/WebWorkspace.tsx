import {
  ArrowUp,
  Check,
  ChevronDown,
  Copy,
  FileText,
  Film,
  LoaderCircle,
  LogOut,
  Menu,
  MessageSquarePlus,
  Mic,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  Settings,
  Square,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { ApricityBrandMark, ContentStudioWorkspace } from "@apricity/ui";
import { readStoredAuthSession, type StoredAuthSession } from "./auth/SupabaseAuthGate.js";

type ReasoningEffort = "none" | "low" | "medium" | "high";
type ToneKey = "friendly" | "concise" | "professional" | "direct" | "playful";

interface ConversationSummary {
  id: string;
  title: string;
  model: string;
  reasoning_effort: ReasoningEffort;
  updated_at?: string;
  created_at?: string;
}

interface ChatAttachment {
  url: string;
  name: string;
  mime: string;
  kind: "image" | "document";
  fileId?: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  attachments?: ChatAttachment[];
}

interface Personalization {
  nickname: string;
  tone: ToneKey;
  instructions: string;
}

const MODEL_OPTIONS: Array<{ id: string; label: string; hint: string }> = [
  { id: "sarvam-105b", label: "Sarvam 105B", hint: "Indic reasoning + Doc AI OCR" },
  { id: "glm5.3-flash", label: "GLM 5.3 Flash", hint: "Fast vision & multimodal" },
  { id: "glm5.3", label: "GLM 5.3", hint: "Deep vision & complex tasks" },
  { id: "sarvam-105b-conversations", label: "Sarvam Chat", hint: "Fluid conversation" },
];

const REASONING_OPTIONS: Array<{ id: ReasoningEffort; label: string }> = [
  { id: "none", label: "None" },
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
];

const TONE_OPTIONS: Array<{ id: ToneKey; label: string }> = [
  { id: "friendly", label: "Friendly" },
  { id: "concise", label: "Concise" },
  { id: "professional", label: "Professional" },
  { id: "direct", label: "Direct" },
  { id: "playful", label: "Playful" },
];

const STARTER_PROMPTS = [
  {
    title: "Summarize a document",
    prompt: "Summarize the key numbers, dates, and action items from an attached bill or PDF in a clean table.",
  },
  {
    title: "Draft in Hinglish or Hindi",
    prompt: "Write a crisp 20-second YouTube Shorts script in warm Hinglish explaining how voice AI saves time for Indian creators.",
  },
  {
    title: "Plan a research brief",
    prompt: "Help me structure a clear one-page launch brief with audience, problem, core metrics, and 3-step rollout plan.",
  },
];

function applyAppTheme(mode: "light" | "dark"): void {
  const theme = mode === "dark" ? "dark" : "light";
  try {
    window.localStorage.setItem("apricity-theme", theme);
  } catch {
    // ignore storage quota errors
  }
  document.documentElement.classList.toggle("dark", mode === "dark");
  document.documentElement.classList.remove("theme-apricity-light", "theme-apricity-dark");
}

function readInitialThemeMode(): "light" | "dark" {
  try {
    const saved = window.localStorage.getItem("apricity-theme");
    if (saved === "dark" || saved === "apricity-dark") return "dark";
  } catch {
    // default light
  }
  return "light";
}

function openAuthModal(): void {
  (window as unknown as { __apricityOpenAuth?: () => void }).__apricityOpenAuth?.();
}

function triggerSignOut(): void {
  (window as unknown as { __apricitySignOut?: () => void }).__apricitySignOut?.();
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-border bg-surface">
      <div className="flex items-center justify-between border-b border-border px-3.5 py-2 text-[12px] text-foreground-subtle">
        <span className="font-mono">{language || "code"}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-[12px] font-medium text-foreground-subtle transition hover:bg-hover hover:text-foreground"
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[13px] leading-relaxed text-foreground">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={key++} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={key++}
          className="rounded-md bg-hover px-1.5 py-0.5 font-mono text-[12.5px] text-foreground"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("[")) {
      const m = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(token);
      if (m) {
        nodes.push(
          <a
            key={key++}
            href={m[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#2563eb] underline underline-offset-4 hover:opacity-80 dark:text-[#60a5fa]"
          >
            {m[1]}
          </a>,
        );
      } else {
        nodes.push(token);
      }
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function SafeMarkdown({ content }: { content: string }) {
  const blocks = useMemo(() => {
    const out: Array<
      | { type: "code"; lang: string; code: string }
      | { type: "text"; raw: string }
    > = [];
    const fenceRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
    let last = 0;
    let match: RegExpExecArray | null;
    while ((match = fenceRegex.exec(content)) !== null) {
      if (match.index > last) {
        out.push({ type: "text", raw: content.slice(last, match.index) });
      }
      out.push({ type: "code", lang: match[1] || "", code: match[2].replace(/\n$/, "") });
      last = match.index + match[0].length;
    }
    if (last < content.length) {
      out.push({ type: "text", raw: content.slice(last) });
    }
    return out;
  }, [content]);

  return (
    <div className="space-y-2.5 text-[14.5px] leading-[1.68] text-foreground">
      {blocks.map((block, bIdx) => {
        if (block.type === "code") {
          return <CodeBlock key={bIdx} language={block.lang} code={block.code} />;
        }
        const lines = block.raw.split(/\r?\n/);
        const elements: ReactNode[] = [];
        let i = 0;
        while (i < lines.length) {
          const line = lines[i] ?? "";
          if (!line.trim()) {
            i++;
            continue;
          }
          // Markdown table
          if (
            line.includes("|") &&
            i + 1 < lines.length &&
            /^\s*\|?[\s:-]+\|[\s|:-]+\s*$/.test(lines[i + 1] ?? "")
          ) {
            const parseRow = (r: string) =>
              r
                .trim()
                .replace(/^\|/, "")
                .replace(/\|$/, "")
                .split("|")
                .map((cell) => cell.trim());
            const headers = parseRow(line);
            i += 2;
            const rows: string[][] = [];
            while (i < lines.length && (lines[i] ?? "").includes("|") && (lines[i] ?? "").trim()) {
              rows.push(parseRow(lines[i]!));
              i++;
            }
            elements.push(
              <div key={`t-${i}`} className="my-3 overflow-x-auto rounded-xl border border-border">
                <table className="w-full border-collapse text-left text-[13.5px]">
                  <thead className="bg-surface">
                    <tr>
                      {headers.map((h, hIdx) => (
                        <th
                          key={hIdx}
                          className="border-b border-border px-3.5 py-2.5 font-semibold text-foreground"
                        >
                          {renderInlineMarkdown(h)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, rIdx) => (
                      <tr key={rIdx} className="border-b border-border/60 last:border-b-0">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-3.5 py-2 text-foreground-subtle">
                            {renderInlineMarkdown(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>,
            );
            continue;
          }
          // Headings
          const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line);
          if (headingMatch) {
            const level = headingMatch[1]!.length;
            const cls =
              level === 1
                ? "mt-3 text-[19px] font-semibold tracking-tight text-foreground"
                : level === 2
                  ? "mt-2.5 text-[16.5px] font-semibold tracking-tight text-foreground"
                  : "mt-2 text-[15px] font-semibold text-foreground";
            elements.push(
              <div key={`h-${i}`} className={cls}>
                {renderInlineMarkdown(headingMatch[2]!)}
              </div>,
            );
            i++;
            continue;
          }
          // Unordered list
          if (/^\s*[-*]\s+/.test(line)) {
            const items: string[] = [];
            while (i < lines.length && /^\s*[-*]\s+/.test(lines[i] ?? "")) {
              items.push((lines[i] ?? "").replace(/^\s*[-*]\s+/, ""));
              i++;
            }
            elements.push(
              <ul key={`ul-${i}`} className="list-disc space-y-1 pl-5">
                {items.map((item, idx) => (
                  <li key={idx}>{renderInlineMarkdown(item)}</li>
                ))}
              </ul>,
            );
            continue;
          }
          // Ordered list
          if (/^\s*\d+\.\s+/.test(line)) {
            const items: string[] = [];
            while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i] ?? "")) {
              items.push((lines[i] ?? "").replace(/^\s*\d+\.\s+/, ""));
              i++;
            }
            elements.push(
              <ol key={`ol-${i}`} className="list-decimal space-y-1 pl-5">
                {items.map((item, idx) => (
                  <li key={idx}>{renderInlineMarkdown(item)}</li>
                ))}
              </ol>,
            );
            continue;
          }
          elements.push(<p key={`p-${i}`}>{renderInlineMarkdown(line)}</p>);
          i++;
        }
        return (
          <div key={bIdx} className="space-y-2">
            {elements}
          </div>
        );
      })}
    </div>
  );
}

export function WebWorkspace() {
  const [session, setSession] = useState<StoredAuthSession | null>(() => readStoredAuthSession());
  const [view, setView] = useState<"chat" | "studio">("chat");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [themeMode, setThemeMode] = useState<"light" | "dark">(() => readInitialThemeMode());

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loadingChats, setLoadingChats] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [composerText, setComposerText] = useState("");
  const [model, setModel] = useState<string>("sarvam-105b");
  const [reasoningEffort, setReasoningEffort] = useState<ReasoningEffort>("medium");
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [personalization, setPersonalization] = useState<Personalization>({
    nickname: "",
    tone: "friendly",
    instructions: "",
  });
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsSavedToast, setPrefsSavedToast] = useState(false);

  const [showOnboarding, setShowOnboarding] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    applyAppTheme(themeMode);
  }, [themeMode]);

  // Listen to Supabase auth changes (login / signup / Google OAuth / logout)
  useEffect(() => {
    const syncAuth = () => {
      const next = readStoredAuthSession();
      setSession(next);
      if (!next) {
        setConversations([]);
        setActiveConversationId(null);
        setMessages([]);
        setPendingAttachments([]);
        setShowOnboarding(false);
      }
    };
    window.addEventListener("apricity-auth-change", syncAuth);
    return () => window.removeEventListener("apricity-auth-change", syncAuth);
  }, []);

  const loadConversations = useCallback(async () => {
    if (!session?.accessToken) {
      setConversations([]);
      return;
    }
    setLoadingChats(true);
    try {
      const resp = await fetch("/api/chats");
      if (resp.ok) {
        const data = (await resp.json()) as { conversations?: ConversationSummary[] };
        setConversations(data.conversations ?? []);
      }
    } catch {
      // non-fatal
    } finally {
      setLoadingChats(false);
    }
  }, [session?.accessToken]);

  const loadPersonalization = useCallback(async () => {
    if (!session?.accessToken) return;
    try {
      const resp = await fetch("/api/personalization");
      if (resp.ok) {
        const data = (await resp.json()) as Partial<Personalization>;
        setPersonalization({
          nickname: data.nickname ?? "",
          tone: TONE_OPTIONS.some((t) => t.id === data.tone) ? (data.tone as ToneKey) : "friendly",
          instructions: data.instructions ?? "",
        });
      }
    } catch {
      // non-fatal
    }
  }, [session?.accessToken]);

  useEffect(() => {
    if (session?.user?.id) {
      void loadConversations();
      void loadPersonalization();
      const key = `apricity-web-onboarded-${session.user.id}`;
      try {
        if (!window.localStorage.getItem(key)) {
          setShowOnboarding(true);
        }
      } catch {
        // ignore
      }
    }
  }, [session?.user?.id, loadConversations, loadPersonalization]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  // Auto-grow composer textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [composerText]);

  const handleSelectConversation = async (id: string) => {
    setView("chat");
    setMobileDrawerOpen(false);
    setActiveConversationId(id);
    setChatError(null);
    setLoadingMessages(true);
    try {
      const resp = await fetch(`/api/chats/${encodeURIComponent(id)}/messages`);
      if (resp.ok) {
        const data = (await resp.json()) as {
          messages?: Array<{ id: string; role: string; content: string }>;
        };
        setMessages(
          (data.messages ?? [])
            .filter((m) => m.role === "user" || m.role === "assistant")
            .map((m) => ({
              id: m.id,
              role: m.role as "user" | "assistant",
              content: m.content,
            })),
        );
      }
    } catch {
      setChatError("Could not load messages.");
    } finally {
      setLoadingMessages(false);
    }
  };

  const handleNewChat = () => {
    abortRef.current?.abort();
    setStreaming(false);
    setView("chat");
    setMobileDrawerOpen(false);
    setActiveConversationId(null);
    setMessages([]);
    setPendingAttachments([]);
    setChatError(null);
    setComposerText("");
    textareaRef.current?.focus();
  };

  const handleDeleteConversation = async (id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeConversationId === id) {
      handleNewChat();
    }
    try {
      await fetch(`/api/chats/${encodeURIComponent(id)}`, { method: "DELETE" });
    } catch {
      void loadConversations();
    }
  };

  const handleFileUpload = async (file: File) => {
    if (!session) {
      openAuthModal();
      return;
    }
    setChatError(null);
    setUploadingFile(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const resp = await fetch("/api/media/upload", { method: "POST", body: form });
      const data = (await resp.json().catch(() => null)) as {
        url?: string;
        fileId?: string;
        originalName?: string;
        mime?: string;
        kind?: "image" | "document";
        error?: { message?: string };
      } | null;
      if (!resp.ok || !data?.url) {
        throw new Error(data?.error?.message || "Upload failed.");
      }
      setPendingAttachments((prev) => [
        ...prev,
        {
          url: data.url!,
          name: data.originalName || file.name,
          mime: data.mime || file.type || "application/octet-stream",
          kind: data.kind || (file.type.startsWith("image/") ? "image" : "document"),
          fileId: data.fileId,
        },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Could not upload attachment.");
    } finally {
      setUploadingFile(false);
    }
  };

  const toggleRecording = async () => {
    if (!session) {
      openAuthModal();
      return;
    }
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    setChatError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        if (blob.size < 200) return;
        setTranscribing(true);
        try {
          const ext = blob.type.includes("mp4") ? "mp4" : "webm";
          const form = new FormData();
          form.append("file", new File([blob], `dictate.${ext}`, { type: blob.type }));
          const resp = await fetch("/api/sarvam/stt", { method: "POST", body: form });
          const data = (await resp.json().catch(() => null)) as {
            transcript?: string;
            text?: string;
            error?: { message?: string };
          } | null;
          if (!resp.ok) throw new Error(data?.error?.message || "Speech transcription failed.");
          const transcript = (data?.transcript ?? data?.text ?? "").trim();
          if (transcript) {
            setComposerText((prev) => (prev ? `${prev} ${transcript}` : transcript));
          }
        } catch (err) {
          setChatError(err instanceof Error ? err.message : "Dictate failed.");
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setChatError("Microphone permission denied.");
    }
  };

  const handleSend = async (overrideText?: string) => {
    if (!session) {
      openAuthModal();
      return;
    }
    const text = (overrideText ?? composerText).trim();
    const attachments = overrideText ? [] : pendingAttachments;
    if ((!text && attachments.length === 0) || streaming) return;

    setChatError(null);
    setComposerText("");
    setPendingAttachments([]);

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: text || `Attached ${attachments.length} file(s)`,
      ...(attachments.length > 0 ? { attachments } : {}),
    };
    const assistantMsgId = `a-${Date.now()}`;
    const historyForApi = [...messages, userMsg].map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMsg, { id: assistantMsgId, role: "assistant", content: "" }]);
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const resp = await fetch("/api/web-chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          conversationId: activeConversationId ?? undefined,
          model,
          reasoningEffort,
          messages: historyForApi,
          attachments,
        }),
      });

      if (resp.status === 401) {
        openAuthModal();
        throw new Error("Please sign in to continue.");
      }
      if (!resp.ok || !resp.body) {
        const errData = (await resp.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(errData?.error?.message || `Request failed (${resp.status})`);
      }

      const returnedConvId = resp.headers.get("X-Conversation-Id");
      if (returnedConvId && returnedConvId !== activeConversationId) {
        setActiveConversationId(returnedConvId);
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
                prev.map((m) => (m.id === assistantMsgId ? { ...m, content: accumulated } : m)),
              );
            }
          } catch {
            // ignore partial SSE JSON
          }
        }
      }

      if (!accumulated.trim()) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId ? { ...m, content: "No response received. Please retry." } : m,
          ),
        );
      }
      void loadConversations();
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") {
        return;
      }
      const message = err instanceof Error ? err.message : "Something went wrong.";
      setChatError(message);
      setMessages((prev) => prev.filter((m) => !(m.id === assistantMsgId && !m.content)));
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleSavePersonalization = async (closeAfter = false) => {
    if (!session) return;
    setSavingPrefs(true);
    try {
      const resp = await fetch("/api/personalization", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(personalization),
      });
      if (resp.ok) {
        setPrefsSavedToast(true);
        setTimeout(() => setPrefsSavedToast(false), 1800);
        if (closeAfter) {
          try {
            window.localStorage.setItem(`apricity-web-onboarded-${session.user.id}`, "1");
          } catch {
            // ignore
          }
          setShowOnboarding(false);
        }
      }
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const greetingName = personalization.nickname || session?.user.displayName?.split(" ")[0] || "";
  const activeModelObj = MODEL_OPTIONS.find((m) => m.id === model) ?? MODEL_OPTIONS[0]!;

  if (view === "studio") {
    return (
      <ContentStudioWorkspace
        key={session?.user.id ?? "guest"}
        onBackToWorkspace={() => setView("chat")}
      />
    );
  }

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Top logo & collapse */}
      <div className="flex h-14 shrink-0 items-center justify-between px-2.5">
        <ApricityBrandMark onClick={handleNewChat} />
        <button
          type="button"
          aria-label="Collapse sidebar"
          onClick={() => {
            setSidebarOpen(false);
            setMobileDrawerOpen(false);
          }}
          className="flex size-9 items-center justify-center rounded-xl text-foreground-subtle transition hover:bg-hover hover:text-foreground active:scale-95"
        >
          <PanelLeftClose className="size-4" />
        </button>
      </div>

      {/* Primary actions */}
      <div className="flex flex-col gap-1.5 px-2.5 pb-3 pt-1">
        <button
          type="button"
          onClick={handleNewChat}
          className="flex h-10 w-full items-center gap-2.5 rounded-xl border border-border bg-card px-3 text-[13.5px] font-medium text-foreground shadow-[0_1px_2px_rgb(0_0_0/4%)] transition hover:border-border-hover hover:bg-surface-hover active:scale-[0.985]"
        >
          <MessageSquarePlus className="size-4 shrink-0 text-[#2563eb] dark:text-[#60a5fa]" />
          <span>New chat</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMobileDrawerOpen(false);
            setView("studio");
          }}
          className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-[13.5px] font-medium text-foreground-subtle transition hover:bg-hover hover:text-foreground active:scale-[0.985]"
        >
          <Film className="size-4 shrink-0" />
          <span>Content Studio</span>
        </button>
      </div>

      {/* Personal Chat History (strictly isolated in Supabase by owner_id) */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-2.5 pb-3">
        <div className="px-2 pb-1.5 pt-2 text-[11.5px] font-medium uppercase tracking-[0.06em] text-foreground-subtlest">
          Recent chats
        </div>

        {!session ? (
          <div className="rounded-xl border border-border bg-surface/60 px-3 py-4 text-[12.5px] leading-relaxed text-foreground-subtle">
            Sign in to save your private chats across sessions. Content Studio stays open anytime.
          </div>
        ) : loadingChats && conversations.length === 0 ? (
          <div className="space-y-1.5 px-1 pt-1">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="h-9 animate-pulse rounded-xl bg-hover/70" />
            ))}
          </div>
        ) : conversations.length === 0 ? (
          <div className="px-2 py-6 text-[13px] text-foreground-subtlest">No chats yet</div>
        ) : (
          <ul className="space-y-0.5">
            {conversations.map((conv) => {
              const active = conv.id === activeConversationId;
              return (
                <li key={conv.id} className="group relative flex items-center">
                  <button
                    type="button"
                    onClick={() => void handleSelectConversation(conv.id)}
                    className={`flex h-9.5 min-h-[38px] w-full items-center rounded-xl px-3 pr-9 text-left text-[13.5px] transition active:scale-[0.99] ${
                      active
                        ? "bg-selected font-medium text-foreground"
                        : "text-foreground-subtle hover:bg-hover hover:text-foreground"
                    }`}
                  >
                    <span className="truncate">{conv.title || "New chat"}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${conv.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDeleteConversation(conv.id);
                    }}
                    className="absolute right-1.5 flex size-7 items-center justify-center rounded-lg text-foreground-subtlest opacity-0 transition hover:bg-surface-hover hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Footer: User Profile + Theme + Settings */}
      <div className="shrink-0 border-t border-border p-2.5">
        <div className="flex items-center gap-1.5">
          {session ? (
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 text-left transition hover:bg-hover active:scale-[0.99]"
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#2563eb] text-[12px] font-semibold text-white dark:bg-[#3b82f6]">
                {(session.user.displayName || session.user.email || "U").slice(0, 1).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-foreground">
                {session.user.displayName}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={openAuthModal}
              className="flex h-10 min-w-0 flex-1 items-center justify-center rounded-xl bg-[#2563eb] px-3 text-[13.5px] font-medium text-white transition hover:opacity-95 active:scale-[0.985] dark:bg-[#3b82f6]"
            >
              Sign in
            </button>
          )}

          <button
            type="button"
            aria-label={themeMode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            onClick={() => setThemeMode((t) => (t === "dark" ? "light" : "dark"))}
            className="flex size-9 shrink-0 items-center justify-center rounded-xl text-foreground-subtle transition hover:bg-hover hover:text-foreground active:scale-95"
          >
            {themeMode === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>

          {session ? (
            <button
              type="button"
              aria-label="Settings"
              onClick={() => setSettingsOpen(true)}
              className="flex size-9 shrink-0 items-center justify-center rounded-xl text-foreground-subtle transition hover:bg-hover hover:text-foreground active:scale-95"
            >
              <Settings className="size-4" />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
      {/* Desktop sidebar */}
      <aside
        className={`hidden shrink-0 border-r border-border bg-sidebar transition-[width] duration-200 md:block ${
          sidebarOpen ? "w-64" : "w-0 overflow-hidden border-r-0"
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileDrawerOpen ? (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/35"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 border-r border-border bg-sidebar shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      {/* Main chat area */}
      <main className="relative flex min-w-0 flex-1 flex-col bg-background">
        {/* Top bar */}
        <header className="flex h-14 shrink-0 items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileDrawerOpen(true)}
              className="flex size-9 items-center justify-center rounded-xl text-foreground-subtle transition hover:bg-hover hover:text-foreground md:hidden"
            >
              <Menu className="size-4.5" />
            </button>
            {!sidebarOpen ? (
              <button
                type="button"
                aria-label="Expand sidebar"
                onClick={() => setSidebarOpen(true)}
                className="hidden size-9 items-center justify-center rounded-xl text-foreground-subtle transition hover:bg-hover hover:text-foreground md:flex"
              >
                <PanelLeftOpen className="size-4" />
              </button>
            ) : null}
            <span className="text-[14px] font-medium text-foreground-subtle">
              {activeConversationId
                ? conversations.find((c) => c.id === activeConversationId)?.title || "Chat"
                : "Apricity Work"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setView("studio")}
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-border bg-card px-3 text-[13px] font-medium text-foreground transition hover:bg-surface-hover active:scale-[0.98]"
            >
              <Film className="size-3.5 text-[#2563eb] dark:text-[#60a5fa]" />
              <span className="hidden sm:inline">Content Studio</span>
            </button>
          </div>
        </header>

        {/* Thread / Empty State */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6">
          <div className="mx-auto flex w-full max-w-[780px] flex-col py-6">
            {loadingMessages ? (
              <div className="flex items-center justify-center py-20 text-foreground-subtlest">
                <LoaderCircle className="size-5 animate-spin" />
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-2 pb-10 pt-14 text-center sm:pt-24">
                <h1 className="text-[28px] font-semibold tracking-tight text-foreground sm:text-[32px]">
                  {greetingName ? `Hi ${greetingName}, what's next?` : "What can I help you with?"}
                </h1>
                <p className="mt-2 max-w-[460px] text-[14.5px] leading-relaxed text-foreground-subtle">
                  Private chat powered by Sarvam Token Factory, Document AI, and Dictate. Upload
                  images or docs straight to secure cloud storage.
                </p>

                <div className="mt-8 grid w-full max-w-[680px] grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {STARTER_PROMPTS.map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => {
                        if (!session) {
                          openAuthModal();
                          return;
                        }
                        void handleSend(item.prompt);
                      }}
                      className="flex min-h-[76px] flex-col items-start justify-between rounded-2xl border border-border bg-card p-3.5 text-left transition hover:border-border-hover hover:bg-surface-hover active:scale-[0.985]"
                    >
                      <span className="text-[13.5px] font-medium text-foreground">{item.title}</span>
                      <span className="mt-1 line-clamp-2 text-[12px] leading-snug text-foreground-subtlest">
                        {item.prompt}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-6 pb-8">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    {msg.role === "user" ? (
                      <div className="max-w-[85%] space-y-2 rounded-2xl bg-surface px-4 py-3 text-[14.5px] leading-relaxed text-foreground">
                        {msg.attachments && msg.attachments.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {msg.attachments.map((att) =>
                              att.kind === "image" ? (
                                <img
                                  key={att.url}
                                  src={att.url}
                                  alt={att.name}
                                  className="h-24 w-auto max-w-[200px] rounded-xl border border-border object-cover"
                                />
                              ) : (
                                <a
                                  key={att.url}
                                  href={att.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-2.5 py-1.5 text-[12.5px] text-foreground-subtle hover:text-foreground"
                                >
                                  <FileText className="size-3.5" />
                                  <span className="max-w-[160px] truncate">{att.name}</span>
                                </a>
                              ),
                            )}
                          </div>
                        ) : null}
                        <div className="whitespace-pre-wrap">{msg.content}</div>
                      </div>
                    ) : (
                      <div className="w-full min-w-0">
                        {msg.content ? (
                          <SafeMarkdown content={msg.content} />
                        ) : (
                          <div className="inline-flex items-center gap-2 py-1 text-[13.5px] text-foreground-subtlest">
                            <LoaderCircle className="size-4 animate-spin" />
                            <span>Thinking...</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                <div ref={scrollEndRef} />
              </div>
            )}
          </div>
        </div>

        {/* Composer */}
        <div className="shrink-0 px-4 pb-5 pt-2 sm:px-6">
          <div className="mx-auto w-full max-w-[780px]">
            {chatError ? (
              <div
                role="alert"
                className="mb-2 flex items-center justify-between rounded-xl border border-red-500/25 bg-red-500/10 px-3.5 py-2 text-[13px] text-red-600 dark:text-red-400"
              >
                <span>{chatError}</span>
                <button
                  type="button"
                  aria-label="Dismiss error"
                  onClick={() => setChatError(null)}
                  className="ml-2 rounded-lg p-1 hover:bg-red-500/10"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ) : null}

            <div className="rounded-2xl border border-border bg-card p-2.5 shadow-[0_2px_12px_rgb(0_0_0/5%)] transition-colors focus-within:border-border-hover">
              {/* Attachment chips */}
              {(pendingAttachments.length > 0 || uploadingFile) && (
                <div className="mb-2 flex flex-wrap gap-2 px-1">
                  {pendingAttachments.map((att) => (
                    <div
                      key={att.url}
                      className="flex items-center gap-2 rounded-xl border border-border bg-surface px-2 py-1.5 text-[12.5px]"
                    >
                      {att.kind === "image" ? (
                        <img
                          src={att.url}
                          alt={att.name}
                          className="size-7 rounded-md object-cover"
                        />
                      ) : (
                        <FileText className="size-4 text-[#2563eb] dark:text-[#60a5fa]" />
                      )}
                      <span className="max-w-[140px] truncate text-foreground">{att.name}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${att.name}`}
                        onClick={() =>
                          setPendingAttachments((prev) => prev.filter((p) => p.url !== att.url))
                        }
                        className="rounded-md p-0.5 text-foreground-subtlest hover:bg-hover hover:text-foreground"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  ))}
                  {uploadingFile ? (
                    <div className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-2.5 py-1.5 text-[12.5px] text-foreground-subtle">
                      <LoaderCircle className="size-3.5 animate-spin" />
                      <span>Uploading...</span>
                    </div>
                  ) : null}
                </div>
              )}

              <textarea
                ref={textareaRef}
                rows={1}
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
                onKeyDown={handleComposerKeyDown}
                onFocus={() => {
                  if (!session) openAuthModal();
                }}
                placeholder={session ? "Ask anything..." : "Sign in to start chatting..."}
                className="max-h-[180px] min-h-[42px] w-full resize-none bg-transparent px-2 py-2 text-[14.5px] leading-relaxed text-foreground placeholder:text-foreground-subtlest focus:outline-none"
              />

              <div className="mt-1 flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    className="hidden"
                    accept="image/*,.pdf,.txt,.md,.csv,.json,.doc,.docx"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) void handleFileUpload(f);
                    }}
                  />
                  <button
                    type="button"
                    aria-label="Attach image or document"
                    title="Attach image or document"
                    onClick={() => {
                      if (!session) {
                        openAuthModal();
                        return;
                      }
                      fileInputRef.current?.click();
                    }}
                    className="flex size-9 items-center justify-center rounded-xl text-foreground-subtle transition hover:bg-hover hover:text-foreground active:scale-95"
                  >
                    <Paperclip className="size-4" />
                  </button>

                  {/* Model picker */}
                  <div className="relative">
                    <select
                      aria-label="Model"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      className="h-9 cursor-pointer appearance-none rounded-xl border border-border bg-surface pl-3 pr-7 text-[12.5px] font-medium text-foreground transition hover:border-border-hover focus:outline-none"
                    >
                      {MODEL_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-foreground-subtlest" />
                  </div>

                  {/* Reasoning selector */}
                  <div className="relative">
                    <select
                      aria-label="Reasoning effort"
                      value={reasoningEffort}
                      onChange={(e) => setReasoningEffort(e.target.value as ReasoningEffort)}
                      className="h-9 cursor-pointer appearance-none rounded-xl border border-border bg-surface pl-3 pr-7 text-[12.5px] font-medium text-foreground-subtle transition hover:border-border-hover focus:outline-none"
                    >
                      {REASONING_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          Reasoning: {opt.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-foreground-subtlest" />
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={recording ? "Stop recording" : "Voice dictate"}
                    title={recording ? "Stop recording" : "Dictate (Saaras v4)"}
                    disabled={transcribing}
                    onClick={() => void toggleRecording()}
                    className={`flex size-9 items-center justify-center rounded-xl transition active:scale-95 ${
                      recording
                        ? "bg-red-500 text-white"
                        : "text-foreground-subtle hover:bg-hover hover:text-foreground"
                    }`}
                  >
                    {transcribing ? (
                      <LoaderCircle className="size-4 animate-spin" />
                    ) : (
                      <Mic className="size-4" />
                    )}
                  </button>

                  {streaming ? (
                    <button
                      type="button"
                      aria-label="Stop generation"
                      onClick={() => abortRef.current?.abort()}
                      className="flex size-9 items-center justify-center rounded-xl bg-foreground text-background transition hover:opacity-90 active:scale-95"
                    >
                      <Square className="size-3.5 fill-current" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      aria-label="Send message"
                      disabled={session ? !composerText.trim() && pendingAttachments.length === 0 : false}
                      onClick={() => void handleSend()}
                      className="flex size-9 items-center justify-center rounded-xl bg-[#2563eb] text-white transition hover:opacity-95 active:scale-95 disabled:opacity-35 dark:bg-[#3b82f6]"
                    >
                      <ArrowUp className="size-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <p className="mt-2 text-center text-[11.5px] text-foreground-subtlest">
              {activeModelObj.label} · {activeModelObj.hint}
            </p>
          </div>
        </div>
      </main>

      {/* Settings / Personalization Modal */}
      {settingsOpen && session ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="w-full max-w-[460px] rounded-2xl border border-border bg-card p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-4">
              <div>
                <h2 className="text-[17px] font-semibold text-foreground">Personalization</h2>
                <p className="mt-0.5 text-[13px] text-foreground-subtle">{session.user.email}</p>
              </div>
              <button
                type="button"
                aria-label="Close settings"
                onClick={() => setSettingsOpen(false)}
                className="flex size-9 items-center justify-center rounded-xl text-foreground-subtle hover:bg-hover hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-foreground">
                  Nickname
                </label>
                <input
                  value={personalization.nickname}
                  onChange={(e) =>
                    setPersonalization((p) => ({ ...p, nickname: e.target.value.slice(0, 60) }))
                  }
                  placeholder="How should Apricity address you?"
                  className="h-10 w-full rounded-xl border border-border bg-background px-3.5 text-[13.5px] text-foreground focus:border-[#2563eb] focus:outline-none dark:focus:border-[#3b82f6]"
                />
              </div>

              <div>
                <span className="mb-1.5 block text-[13px] font-medium text-foreground">Tone</span>
                <div className="flex flex-wrap gap-2">
                  {TONE_OPTIONS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setPersonalization((p) => ({ ...p, tone: t.id }))}
                      className={`h-9 rounded-xl border px-3.5 text-[13px] font-medium transition ${
                        personalization.tone === t.id
                          ? "border-[#2563eb] bg-[#2563eb]/10 text-[#2563eb] dark:border-[#3b82f6] dark:bg-[#3b82f6]/15 dark:text-[#60a5fa]"
                          : "border-border bg-background text-foreground-subtle hover:bg-hover hover:text-foreground"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-foreground">
                  Custom instructions
                </label>
                <textarea
                  rows={3}
                  value={personalization.instructions}
                  onChange={(e) =>
                    setPersonalization((p) => ({
                      ...p,
                      instructions: e.target.value.slice(0, 4000),
                    }))
                  }
                  placeholder="E.g. Reply in Hinglish, keep code minimal..."
                  className="w-full resize-none rounded-xl border border-border bg-background p-3 text-[13.5px] text-foreground focus:border-[#2563eb] focus:outline-none dark:focus:border-[#3b82f6]"
                />
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-border pt-4">
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(false);
                  triggerSignOut();
                }}
                className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-[13.5px] font-medium text-red-600 transition hover:bg-red-500/10 dark:text-red-400"
              >
                <LogOut className="size-4" />
                <span>Sign out</span>
              </button>

              <button
                type="button"
                disabled={savingPrefs}
                onClick={() => void handleSavePersonalization(false)}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563eb] px-5 text-[13.5px] font-medium text-white transition hover:opacity-95 active:scale-[0.98] disabled:opacity-50 dark:bg-[#3b82f6]"
              >
                {savingPrefs ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : prefsSavedToast ? (
                  <Check className="size-4" />
                ) : null}
                <span>{prefsSavedToast ? "Saved" : "Save"}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Post-login welcome onboarding (shown once per user after sign-in) */}
      {showOnboarding && session && !settingsOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-[440px] rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <h2 className="text-[20px] font-semibold tracking-tight text-foreground">
              Welcome to Apricity
            </h2>
            <p className="mt-1 text-[13.5px] text-foreground-subtle">
              Quickly personalize how Apricity talks to you. You can change this anytime.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-foreground">
                  What should we call you?
                </label>
                <input
                  value={personalization.nickname}
                  onChange={(e) =>
                    setPersonalization((p) => ({ ...p, nickname: e.target.value.slice(0, 60) }))
                  }
                  placeholder={session.user.displayName}
                  className="h-10 w-full rounded-xl border border-border bg-background px-3.5 text-[13.5px] text-foreground focus:border-[#2563eb] focus:outline-none dark:focus:border-[#3b82f6]"
                />
              </div>

              <div>
                <span className="mb-1.5 block text-[13px] font-medium text-foreground">
                  Preferred tone
                </span>
                <div className="flex flex-wrap gap-2">
                  {TONE_OPTIONS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setPersonalization((p) => ({ ...p, tone: t.id }))}
                      className={`h-9 rounded-xl border px-3.5 text-[13px] font-medium transition ${
                        personalization.tone === t.id
                          ? "border-[#2563eb] bg-[#2563eb]/10 text-[#2563eb] dark:border-[#3b82f6] dark:bg-[#3b82f6]/15 dark:text-[#60a5fa]"
                          : "border-border bg-background text-foreground-subtle hover:bg-hover hover:text-foreground"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  try {
                    window.localStorage.setItem(`apricity-web-onboarded-${session.user.id}`, "1");
                  } catch {
                    // ignore
                  }
                  setShowOnboarding(false);
                }}
                className="h-10 rounded-xl px-4 text-[13.5px] font-medium text-foreground-subtle hover:bg-hover hover:text-foreground"
              >
                Skip
              </button>
              <button
                type="button"
                disabled={savingPrefs}
                onClick={() => void handleSavePersonalization(true)}
                className="h-10 rounded-xl bg-[#2563eb] px-5 text-[13.5px] font-medium text-white transition hover:opacity-95 active:scale-[0.98] dark:bg-[#3b82f6]"
              >
                {savingPrefs ? "Saving..." : "Start using Apricity"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
