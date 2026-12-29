import { Check, Copy, History, Pencil, Search, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { RichMarkdownMessage } from "./RichMarkdownMessage.js";

export interface CloudConversation {
  id: string;
  title: string;
  model?: string;
  created_at?: string;
  updated_at?: string;
}

interface CloudMessage {
  id: string;
  role: string;
  content: string;
  created_at?: string;
}

function formatDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function formatCompactAge(iso?: string): string {
  if (!iso) return "";
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 60_000) return "now";
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

/**
 * Renders saved Supabase conversations natively inside the sidebar Task list
 * so chats remain visible and clickable even after server rebuilds.
 */
export function CloudTaskListRows({
  excludeTitles,
  fallbackEmpty,
}: {
  excludeTitles: string[];
  fallbackEmpty: ReactNode;
}) {
  const [chats, setChats] = useState<CloudConversation[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");

  const fetchList = useCallback(async () => {
    try {
      const resp = await fetch("/api/chats", { cache: "no-store" });
      if (!resp.ok) {
        setChats([]);
        return;
      }
      const data = (await resp.json()) as { conversations?: CloudConversation[] };
      const list = (Array.isArray(data.conversations) ? data.conversations : []).filter(
        (c) => c && c.model !== "ws-acl" && !c.title?.startsWith("ws:"),
      );
      setChats(list);
    } catch {
      setChats([]);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void fetchList();
    const onAuth = () => void fetchList();
    const onChanged = () => void fetchList();
    window.addEventListener("apricity-auth-change", onAuth);
    window.addEventListener("apricity-cloud-chats-changed", onChanged);
    return () => {
      window.removeEventListener("apricity-auth-change", onAuth);
      window.removeEventListener("apricity-cloud-chats-changed", onChanged);
    };
  }, [fetchList]);

  const commitRename = useCallback(async (id: string) => {
    const clean = editingTitle.trim().slice(0, 120);
    setEditingId(null);
    if (!clean) return;
    setChats((prev) => prev.map((x) => (x.id === id ? { ...x, title: clean } : x)));
    await fetch(`/api/chats/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: clean }),
    }).catch(() => {});
  }, [editingTitle]);

  const excludeSet = new Set(excludeTitles.map((t) => t.trim().toLowerCase()).filter(Boolean));
  const visible = chats.filter((c) => !excludeSet.has((c.title || "").trim().toLowerCase()));

  if (!loaded || visible.length === 0) {
    return (
      <>
        {fallbackEmpty}
        <CloudHistoryModal
          open={Boolean(selectedId)}
          initialChatId={selectedId}
          onClose={() => {
            setSelectedId(null);
            void fetchList();
          }}
        />
      </>
    );
  }

  return (
    <div className="space-y-0.5 px-1 pb-2">
      {visible.map((chat) => (
        <div key={chat.id} className="group relative flex items-center">
          {editingId === chat.id ? (
            <form
              className="flex min-h-[34px] w-full items-center gap-1 rounded-lg border border-border bg-input px-2 py-1"
              onSubmit={(e) => {
                e.preventDefault();
                void commitRename(chat.id);
              }}
            >
              <input
                autoFocus
                type="text"
                value={editingTitle}
                onChange={(e) => setEditingTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setEditingId(null);
                }}
                onBlur={() => void commitRename(chat.id)}
                className="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none"
              />
              <button
                type="submit"
                aria-label="Save name"
                className="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-foreground-subtle hover:bg-selected hover:text-foreground"
              >
                <Check className="size-3.5" aria-hidden="true" />
              </button>
            </form>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setSelectedId(chat.id)}
                className="flex min-h-[34px] w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 pr-14 text-left text-[13px] text-foreground transition hover:bg-selected/70"
              >
                <span className="min-w-0 flex-1 truncate">{chat.title || "Untitled chat"}</span>
                <span className="shrink-0 text-[11px] tabular-nums text-foreground-subtlest group-hover:hidden">
                  {formatCompactAge(chat.updated_at || chat.created_at)}
                </span>
              </button>
              <div className="absolute right-1 flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                <button
                  type="button"
                  aria-label={`Rename ${chat.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingTitle(chat.title || "");
                    setEditingId(chat.id);
                  }}
                  className="flex size-6 cursor-pointer items-center justify-center rounded-md text-foreground-subtlest transition hover:bg-selected hover:text-foreground"
                >
                  <Pencil className="size-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${chat.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    void fetch(`/api/chats/${encodeURIComponent(chat.id)}`, {
                      method: "DELETE",
                    }).then((res) => {
                      if (res.ok) setChats((prev) => prev.filter((x) => x.id !== chat.id));
                    });
                  }}
                  className="flex size-6 cursor-pointer items-center justify-center rounded-md text-foreground-subtlest transition hover:bg-selected hover:text-destructive"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            </>
          )}
        </div>
      ))}
      <CloudHistoryModal
        open={Boolean(selectedId)}
        initialChatId={selectedId}
        onClose={() => {
          setSelectedId(null);
          void fetchList();
        }}
      />
    </div>
  );
}

/**
 * Permanent Supabase-backed chat history viewer inside Apricity Web.
 * Ensures every mirrored conversation survives server rebuilds and stays
 * strictly isolated to the signed-in user's owner_id.
 */
export function CloudHistoryModal({
  open,
  initialChatId,
  onClose,
}: {
  open: boolean;
  initialChatId?: string | null;
  onClose: () => void;
}) {
  const [chats, setChats] = useState<CloudConversation[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [search, setSearch] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<CloudMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedChat, setCopiedChat] = useState(false);

  const loadList = useCallback(async () => {
    setLoadingList(true);
    setError(null);
    try {
      const resp = await fetch("/api/chats", { cache: "no-store" });
      if (resp.status === 401) {
        setChats([]);
        setError("Sign in to view your saved cloud chats.");
        return;
      }
      if (!resp.ok) {
        throw new Error("Could not load cloud history.");
      }
      const data = (await resp.json()) as { conversations?: CloudConversation[] };
      const list = (Array.isArray(data.conversations) ? data.conversations : []).filter(
        (c) => c && c.model !== "ws-acl" && !c.title?.startsWith("ws:"),
      );
      setChats(list);
      setActiveId((prev) => {
        if (initialChatId && list.some((x) => x.id === initialChatId)) return initialChatId;
        if (prev && list.some((x) => x.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load cloud history.");
    } finally {
      setLoadingList(false);
    }
  }, [initialChatId]);

  const loadMessages = useCallback(async (id: string) => {
    setLoadingMsgs(true);
    try {
      const resp = await fetch(`/api/chats/${encodeURIComponent(id)}/messages`, {
        cache: "no-store",
      });
      if (!resp.ok) throw new Error("Could not load messages.");
      const data = (await resp.json()) as { messages?: CloudMessage[] };
      setMessages(Array.isArray(data.messages) ? data.messages : []);
    } catch (err) {
      setMessages([]);
      setError(err instanceof Error ? err.message : "Could not load messages.");
    } finally {
      setLoadingMsgs(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadList();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, loadList, onClose]);

  useEffect(() => {
    if (!open || !activeId) {
      setMessages([]);
      return;
    }
    void loadMessages(activeId);
  }, [open, activeId, loadMessages]);

  const handleDelete = async (id: string) => {
    try {
      await fetch(`/api/chats/${encodeURIComponent(id)}`, { method: "DELETE" });
      setChats((prev) => {
        const next = prev.filter((c) => c.id !== id);
        if (activeId === id) {
          setActiveId(next[0]?.id ?? null);
        }
        return next;
      });
    } catch {
      setError("Could not delete conversation.");
    }
  };

  const handleCopyAll = () => {
    const md = messages
      .map((m) => `### ${m.role === "user" ? "You" : "Apricity"}\n\n${m.content}`)
      .join("\n\n---\n\n");
    void navigator.clipboard?.writeText(md).then(() => {
      setCopiedChat(true);
      window.setTimeout(() => setCopiedChat(false), 1600);
    });
  };

  if (!open) return null;

  const filtered = search.trim()
    ? chats.filter((c) => (c.title || "").toLowerCase().includes(search.trim().toLowerCase()))
    : chats;
  const activeChat = chats.find((c) => c.id === activeId) ?? null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cloud chat history"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/35 p-3 backdrop-blur-[3px] sm:p-5"
    >
      <div className="flex h-[min(86dvh,760px)] w-full max-w-[980px] flex-col overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white text-[#0f172a] shadow-2xl">
        {/* Header */}
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#e5e7eb] px-4 sm:px-5">
          <div className="flex items-center gap-2">
            <History className="size-4 text-[#334155]" aria-hidden="true" />
            <h2 className="text-[15.5px] font-semibold text-[#0f172a]">Cloud history</h2>
            <span className="rounded-full border border-[#e2e8f0] bg-[#f8fafc] px-2 py-0.5 text-[11px] font-medium text-[#64748b]">
              Supabase
            </span>
          </div>
          <button
            type="button"
            aria-label="Close cloud history"
            onClick={onClose}
            className="flex size-9 cursor-pointer items-center justify-center rounded-lg text-[#475569] transition hover:bg-[#f1f5f9] hover:text-[#0f172a]"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* Conversation list */}
          <div className="flex max-h-[38%] shrink-0 flex-col border-b border-[#e5e7eb] bg-[#f8fafc] sm:max-h-none sm:w-72 sm:border-b-0 sm:border-r">
            <div className="p-2.5">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#94a3b8]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search saved chats..."
                  className="h-9 w-full rounded-lg border border-[#e2e8f0] bg-white pl-8 pr-3 text-[13px] text-[#0f172a] focus:border-[#0f172a] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
              {loadingList ? (
                <div className="px-3 py-6 text-center text-[13px] text-[#64748b]">
                  Loading saved chats...
                </div>
              ) : filtered.length === 0 ? (
                <div className="px-3 py-6 text-center text-[13px] text-[#64748b]">
                  {chats.length === 0 ? "No saved cloud chats yet." : "No matching chats."}
                </div>
              ) : (
                <ul className="space-y-1">
                  {filtered.map((chat) => {
                    const isActive = chat.id === activeId;
                    return (
                      <li key={chat.id} className="group relative flex items-center">
                        <button
                          type="button"
                          onClick={() => setActiveId(chat.id)}
                          className={`flex min-h-[44px] w-full cursor-pointer flex-col items-start justify-center rounded-xl px-3 py-2 pr-9 text-left transition ${
                            isActive
                              ? "bg-white text-[#0f172a] shadow-sm ring-1 ring-[#e2e8f0]"
                              : "text-[#334155] hover:bg-white/70"
                          }`}
                        >
                          <span className="w-full truncate text-[13px] font-medium">
                            {chat.title || "Untitled chat"}
                          </span>
                          <span className="text-[11px] text-[#94a3b8]">
                            {formatDate(chat.updated_at || chat.created_at)}
                            {chat.model ? ` · ${chat.model}` : ""}
                          </span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${chat.title}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDelete(chat.id);
                          }}
                          className="absolute right-1.5 flex size-7 cursor-pointer items-center justify-center rounded-lg text-[#94a3b8] opacity-100 transition hover:bg-[#fee2e2] hover:text-[#b91c1c] sm:opacity-0 sm:group-hover:opacity-100"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {/* Messages pane */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-white">
            {activeChat ? (
              <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#f1f5f9] px-4">
                <div className="min-w-0 truncate text-[13.5px] font-semibold text-[#0f172a]">
                  {activeChat.title}
                </div>
                {messages.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleCopyAll}
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#e2e8f0] bg-white px-2.5 text-[12px] font-medium text-[#334155] transition hover:bg-[#f8fafc]"
                  >
                    {copiedChat ? (
                      <Check className="size-3.5 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <Copy className="size-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedChat ? "Copied" : "Copy chat"}</span>
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
              {error ? (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">
                  {error}
                </div>
              ) : loadingMsgs ? (
                <div className="py-12 text-center text-[13.5px] text-[#64748b]">
                  Loading messages...
                </div>
              ) : !activeChat ? (
                <div className="flex h-full flex-col items-center justify-center text-center text-[13.5px] text-[#64748b]">
                  Select a saved chat on the left to read its full transcript.
                </div>
              ) : messages.length === 0 ? (
                <div className="py-12 text-center text-[13.5px] text-[#64748b]">
                  No messages stored for this conversation yet.
                </div>
              ) : (
                <div className="mx-auto flex max-w-[700px] flex-col gap-5">
                  {messages.map((m) =>
                    m.role === "user" ? (
                      <div key={m.id} className="flex justify-end">
                        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-[#f3f4f6] px-4 py-2.5 text-[14.5px] leading-relaxed text-[#0f172a]">
                          {m.content}
                        </div>
                      </div>
                    ) : (
                      <div key={m.id} className="min-w-0">
                        <RichMarkdownMessage content={m.content} />
                      </div>
                    ),
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
