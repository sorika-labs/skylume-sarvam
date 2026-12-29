import {
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Download,
  Eye,
  FileText,
  FolderOpen,
  LoaderCircle,
  Share2,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { MarkdownMessage, type MarkdownCodeArtifact } from "./MarkdownMessage.js";

export interface ChatExtraAttachment {
  url: string;
  name: string;
  mime: string;
  kind: "image" | "document";
}

export interface ChatArtifactEntry extends MarkdownCodeArtifact {
  id: string;
  messageId: string;
}

const LANG_EXT: Record<string, string> = {
  html: "html",
  htm: "html",
  svg: "svg",
  css: "css",
  js: "js",
  javascript: "js",
  ts: "ts",
  typescript: "ts",
  tsx: "tsx",
  jsx: "jsx",
  py: "py",
  python: "py",
  json: "json",
  md: "md",
  markdown: "md",
  sql: "sql",
  sh: "sh",
  bash: "sh",
};

export function extractCodeArtifacts(
  messages: Array<{ id: string; role: string; content: string }>,
): ChatArtifactEntry[] {
  const out: ChatArtifactEntry[] = [];
  const fenceRe = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g;
  for (const msg of messages) {
    if (msg.role !== "assistant" || !msg.content) continue;
    fenceRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    let idx = 0;
    while ((m = fenceRe.exec(msg.content)) !== null) {
      const lang = (m[1] || "code").toLowerCase();
      const code = (m[2] || "").replace(/\n$/, "");
      if (!code.trim()) continue;
      out.push({
        id: `${msg.id}_code_${idx}`,
        messageId: msg.id,
        lang,
        code,
        title: `${lang.toUpperCase()} snippet ${idx + 1}`,
      });
      idx += 1;
    }
  }
  return out;
}

export function formatShortTokens(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

function downloadTextFile(filename: string, text: string): void {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ReasoningAccordion({
  reasoning,
  durationMs,
  isStreaming,
  startedAt,
}: {
  reasoning?: string;
  durationMs?: number;
  isStreaming: boolean;
  startedAt?: number;
}) {
  const [open, setOpen] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!isStreaming) return;
    const base = startedAt ?? Date.now();
    const tick = () => setElapsedSec(Math.max(0, Math.floor((Date.now() - base) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [isStreaming, startedAt]);

  const hasText = Boolean(reasoning && reasoning.trim());
  const finalSec = durationMs ? Math.max(1, Math.round(durationMs / 1000)) : elapsedSec;

  if (!isStreaming && !hasText && !durationMs) return null;

  const label = isStreaming
    ? elapsedSec > 0
      ? `Working ${elapsedSec}s`
      : "Thinking..."
    : finalSec > 0
      ? `Thought for ${finalSec}s`
      : "Thought";

  return (
    <div className="mb-2.5">
      <button
        type="button"
        onClick={() => hasText && setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 rounded-lg px-1 py-0.5 text-[13px] font-medium text-[#64748b] transition ${
          hasText ? "cursor-pointer hover:bg-[#f8fafc] hover:text-[#0f172a]" : "cursor-default"
        }`}
      >
        {isStreaming ? (
          <LoaderCircle className="size-3.5 animate-spin text-[#64748b]" aria-hidden="true" />
        ) : open ? (
          <ChevronDown className="size-3.5 text-[#64748b]" aria-hidden="true" />
        ) : (
          <ChevronRight className="size-3.5 text-[#64748b]" aria-hidden="true" />
        )}
        <span className="tabular-nums">{label}</span>
      </button>

      {open && hasText ? (
        <div className="mt-1.5 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[#e5e7eb] bg-[#f8fafc] px-3.5 py-2.5 text-[13px] leading-[1.6] text-[#475569]">
          {reasoning!.trim()}
        </div>
      ) : null}
    </div>
  );
}

export function MessageActionsBar({
  content,
  feedback,
  onFeedback,
}: {
  content: string;
  feedback?: "up" | "down" | null;
  onFeedback: (next: "up" | "down" | null) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [shared, setShared] = useState(false);

  const handleCopy = () => {
    void navigator.clipboard?.writeText(content).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  };

  const handleShare = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: "Apricity response", text: content });
      } else {
        await navigator.clipboard?.writeText(content);
      }
      setShared(true);
      window.setTimeout(() => setShared(false), 1600);
    } catch {
      // user cancelled native share dialog
    }
  };

  return (
    <div className="mt-2.5 flex items-center gap-0.5 text-[#64748b]">
      <button
        type="button"
        onClick={handleCopy}
        aria-label="Copy response"
        title="Copy"
        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-1.5 text-[12px] transition hover:bg-[#f1f5f9] hover:text-[#0f172a]"
      >
        {copied ? (
          <Check className="size-3.5 text-emerald-600" aria-hidden="true" />
        ) : (
          <Copy className="size-3.5" aria-hidden="true" />
        )}
        {copied ? <span className="text-emerald-600">Copied</span> : null}
      </button>

      <button
        type="button"
        onClick={() => onFeedback(feedback === "up" ? null : "up")}
        aria-label="Like response"
        title="Helpful"
        aria-pressed={feedback === "up"}
        className={`flex size-7 cursor-pointer items-center justify-center rounded-md transition hover:bg-[#f1f5f9] ${
          feedback === "up" ? "text-[#0f172a]" : "hover:text-[#0f172a]"
        }`}
      >
        <ThumbsUp
          className={`size-3.5 ${feedback === "up" ? "fill-current" : ""}`}
          aria-hidden="true"
        />
      </button>

      <button
        type="button"
        onClick={() => onFeedback(feedback === "down" ? null : "down")}
        aria-label="Dislike response"
        title="Not helpful"
        aria-pressed={feedback === "down"}
        className={`flex size-7 cursor-pointer items-center justify-center rounded-md transition hover:bg-[#f1f5f9] ${
          feedback === "down" ? "text-[#0f172a]" : "hover:text-[#0f172a]"
        }`}
      >
        <ThumbsDown
          className={`size-3.5 ${feedback === "down" ? "fill-current" : ""}`}
          aria-hidden="true"
        />
      </button>

      <button
        type="button"
        onClick={() => void handleShare()}
        aria-label="Share response"
        title="Share"
        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-1.5 text-[12px] transition hover:bg-[#f1f5f9] hover:text-[#0f172a]"
      >
        {shared ? (
          <Check className="size-3.5 text-emerald-600" aria-hidden="true" />
        ) : (
          <Share2 className="size-3.5" aria-hidden="true" />
        )}
        {shared ? <span className="text-emerald-600">Copied</span> : null}
      </button>
    </div>
  );
}

export function UsageCircleButton({
  tokensUsed,
  limitTokens,
  onClick,
}: {
  tokensUsed: number;
  limitTokens: number;
  onClick: () => void;
}) {
  const safeLimit = limitTokens > 0 ? limitTokens : 2_000_000;
  const pct = Math.min(1, Math.max(0, tokensUsed / safeLimit));
  const r = 7;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - pct);
  const strokeColor = pct >= 0.9 ? "#dc2626" : pct >= 0.7 ? "#d97706" : "#0f172a";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Daily usage ${formatShortTokens(tokensUsed)} of ${formatShortTokens(safeLimit)}`}
      title={`Daily allowance: ${formatShortTokens(tokensUsed)} / ${formatShortTokens(safeLimit)}`}
      className="flex size-8 cursor-pointer items-center justify-center rounded-full transition hover:bg-[#f1f5f9]"
    >
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r={r} fill="none" stroke="#e2e8f0" strokeWidth="2.2" />
        <circle
          cx="10"
          cy="10"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.2"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform="rotate(-90 10 10)"
        />
      </svg>
    </button>
  );
}

export function RightArtifactsPanel({
  open,
  tab,
  onTabChange,
  onClose,
  selectedArtifact,
  onSelectArtifact,
  artifacts,
  files,
}: {
  open: boolean;
  tab: "preview" | "code" | "files";
  onTabChange: (tab: "preview" | "code" | "files") => void;
  onClose: () => void;
  selectedArtifact: MarkdownCodeArtifact | null;
  onSelectArtifact: (artifact: MarkdownCodeArtifact) => void;
  artifacts: ChatArtifactEntry[];
  files: ChatExtraAttachment[];
}) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const active = selectedArtifact ?? artifacts[artifacts.length - 1] ?? null;
  const normLang = (active?.lang || "code").toLowerCase();
  const isHtml = normLang === "html" || normLang === "htm";
  const isSvg = normLang === "svg";
  const isMd = normLang === "md" || normLang === "markdown";
  const svgDoc = isSvg
    ? `<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#fff;">${active?.code ?? ""}</body></html>`
    : "";

  const handleCopy = () => {
    if (!active) return;
    void navigator.clipboard?.writeText(active.code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  };

  return (
    <aside className="fixed inset-y-0 right-0 z-40 flex w-[420px] max-w-[94vw] flex-col border-l border-[#e5e7eb] bg-white shadow-xl lg:static lg:z-auto lg:w-[420px] lg:shadow-none">
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#e5e7eb] px-3">
        <div className="flex items-center gap-1 rounded-lg bg-[#f8fafc] p-0.5">
          {(
            [
              { id: "preview", label: "Preview", Icon: Eye },
              { id: "code", label: `Code (${artifacts.length})`, Icon: Code2 },
              { id: "files", label: `Files (${files.length})`, Icon: FolderOpen },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-[12px] font-medium transition ${
                tab === id
                  ? "bg-white text-[#0f172a] shadow-sm"
                  : "text-[#64748b] hover:text-[#0f172a]"
              }`}
            >
              <Icon className="size-3.5" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label="Close panel"
          onClick={onClose}
          className="flex size-8 cursor-pointer items-center justify-center rounded-lg text-[#64748b] hover:bg-[#f1f5f9] hover:text-[#0f172a]"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain p-3.5">
        {tab === "preview" ? (
          active ? (
            <div className="flex h-full flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[13px] font-semibold text-[#0f172a]">
                  {active.title}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-[#e5e7eb] px-2 text-[12px] font-medium text-[#334155] hover:bg-[#f8fafc]"
                  >
                    {copied ? <Check className="size-3 text-emerald-600" /> : <Copy className="size-3" />}
                    <span>{copied ? "Copied" : "Copy"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(`apricity-output.${LANG_EXT[normLang] ?? "txt"}`, active.code)
                    }
                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-[#e5e7eb] px-2 text-[12px] font-medium text-[#334155] hover:bg-[#f8fafc]"
                  >
                    <Download className="size-3" />
                    <span>Save</span>
                  </button>
                </div>
              </div>

              {isHtml || isSvg ? (
                <iframe
                  title={active.title}
                  sandbox="allow-scripts"
                  srcDoc={isHtml ? active.code : svgDoc}
                  className="min-h-[420px] w-full flex-1 rounded-xl border border-[#e5e7eb] bg-white"
                />
              ) : isMd ? (
                <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
                  <MarkdownMessage content={active.code} />
                </div>
              ) : (
                <pre className="overflow-x-auto rounded-xl border border-[#e5e7eb] bg-[#f8fafc] p-3.5 text-[12.5px] leading-[1.6] text-[#0f172a]">
                  <code className="font-mono">{active.code}</code>
                </pre>
              )}
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <Eye className="mb-2 size-6 text-[#cbd5e1]" aria-hidden="true" />
              <p className="text-[13.5px] font-medium text-[#334155]">No output selected</p>
              <p className="mt-1 text-[12.5px] text-[#64748b]">
                Click Preview on any code block in the chat to view HTML, SVG, Markdown, or code
                right here.
              </p>
            </div>
          )
        ) : tab === "code" ? (
          artifacts.length > 0 ? (
            <div className="space-y-2.5">
              {artifacts.map((art) => (
                <div
                  key={art.id}
                  className="overflow-hidden rounded-xl border border-[#e5e7eb] bg-[#f8fafc]"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-[#e5e7eb] bg-white px-3 py-2">
                    <span className="truncate font-mono text-[12px] font-medium text-[#0f172a]">
                      {art.title}
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectArtifact(art);
                          onTabChange("preview");
                        }}
                        className="cursor-pointer rounded-md px-2 py-0.5 text-[11.5px] font-medium text-[#334155] hover:bg-[#f1f5f9]"
                      >
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile(
                            `apricity-snippet.${LANG_EXT[art.lang] ?? "txt"}`,
                            art.code,
                          )
                        }
                        className="cursor-pointer rounded-md px-2 py-0.5 text-[11.5px] font-medium text-[#334155] hover:bg-[#f1f5f9]"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                  <pre className="max-h-36 overflow-auto p-3 text-[11.5px] leading-relaxed text-[#334155]">
                    <code className="font-mono">{art.code}</code>
                  </pre>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <Code2 className="mb-2 size-6 text-[#cbd5e1]" aria-hidden="true" />
              <p className="text-[13.5px] font-medium text-[#334155]">No code outputs yet</p>
              <p className="mt-1 text-[12.5px] text-[#64748b]">
                Code blocks and HTML pages generated in this chat appear here for quick preview and
                download.
              </p>
            </div>
          )
        ) : files.length > 0 ? (
          <div className="space-y-2.5">
            {files.map((file, idx) => (
              <a
                key={`${file.url}-${idx}`}
                href={file.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-3 rounded-xl border border-[#e5e7eb] bg-white p-2.5 transition hover:bg-[#f8fafc]"
              >
                {file.kind === "image" ? (
                  <img
                    src={file.url}
                    alt={file.name}
                    className="size-12 shrink-0 rounded-lg border border-[#e5e7eb] object-cover"
                  />
                ) : (
                  <div className="flex size-12 shrink-0 items-center justify-center rounded-lg border border-[#e5e7eb] bg-[#f8fafc] text-[#64748b]">
                    <FileText className="size-5" aria-hidden="true" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium text-[#0f172a]">{file.name}</div>
                  <div className="truncate text-[11.5px] text-[#64748b]">
                    {file.mime || file.kind}
                  </div>
                </div>
                <Download className="size-4 shrink-0 text-[#64748b]" aria-hidden="true" />
              </a>
            ))}
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <FolderOpen className="mb-2 size-6 text-[#cbd5e1]" aria-hidden="true" />
            <p className="text-[13.5px] font-medium text-[#334155]">No files uploaded</p>
            <p className="mt-1 text-[12.5px] text-[#64748b]">
              Images and documents you attach in this chat will be listed here.
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
