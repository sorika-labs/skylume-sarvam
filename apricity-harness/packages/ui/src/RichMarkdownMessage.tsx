import katex from "katex";
import { Check, Copy, Download, PanelRightOpen } from "lucide-react";
import { useState, type ReactNode } from "react";

export interface MarkdownCodeArtifact {
  lang: string;
  code: string;
  title: string;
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
  yaml: "yml",
  yml: "yml",
};

function MathSpan({ expr, display }: { expr: string; display: boolean }) {
  const clean = expr.trim();
  let html = "";
  try {
    html = katex.renderToString(clean, {
      displayMode: display,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return (
      <code className="rounded bg-[#f1f5f9] px-1.5 py-0.5 font-mono text-[0.9em] text-[#0f172a]">
        {clean}
      </code>
    );
  }
  if (display) {
    return (
      <div
        className="my-4 overflow-x-auto rounded-xl border border-[#f1f5f9] bg-[#fafafa] px-4 py-3 text-center text-[#0f172a]"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }
  return (
    <span
      className="mx-0.5 inline-block align-baseline text-[#0f172a]"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function CodeBlock({
  lang,
  code,
  onPreviewCode,
}: {
  lang: string;
  code: string;
  onPreviewCode?: (artifact: MarkdownCodeArtifact) => void;
}) {
  const [copied, setCopied] = useState(false);
  const normLang = (lang || "code").toLowerCase();
  const canPreview = Boolean(onPreviewCode) && code.trim().length > 0;
  const isRenderable =
    normLang === "html" || normLang === "htm" || normLang === "svg" || normLang === "md" || normLang === "markdown";

  const handleCopy = () => {
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  };

  const handleDownload = () => {
    const ext = LANG_EXT[normLang] ?? "txt";
    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `apricity-snippet.${ext}`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="my-4 overflow-hidden rounded-xl border border-[#e5e7eb] bg-[#f8fafc]">
      <div className="flex items-center justify-between gap-2 border-b border-[#e5e7eb] bg-[#f1f5f9] px-3 py-1.5 text-[12px] text-[#475569]">
        <span className="font-mono font-medium">{normLang}</span>
        <div className="flex items-center gap-1">
          {canPreview ? (
            <button
              type="button"
              onClick={() =>
                onPreviewCode?.({
                  lang: normLang,
                  code,
                  title: isRenderable ? `${normLang.toUpperCase()} preview` : `${normLang} snippet`,
                })
              }
              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[12px] font-medium text-[#334155] transition hover:bg-white"
            >
              <PanelRightOpen className="size-3.5" aria-hidden="true" />
              <span>{isRenderable ? "Preview" : "Open"}</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleDownload}
            aria-label="Download code"
            className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] text-[#334155] transition hover:bg-white"
          >
            <Download className="size-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[12px] font-medium text-[#334155] transition hover:bg-white"
          >
            {copied ? (
              <Check className="size-3.5 text-emerald-600" aria-hidden="true" />
            ) : (
              <Copy className="size-3.5" aria-hidden="true" />
            )}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
      </div>
      <pre className="overflow-x-auto p-3.5 text-[13px] leading-[1.6] text-[#0f172a]">
        <code className="font-mono">{code}</code>
      </pre>
    </div>
  );
}

const INLINE_TOKEN_RE =
  /(\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]|\$\$[\s\S]+?\$\$|`[^`\n]+`|\*\*[^*\n]+\*\*|~~[^~\n]+~~|(?<!\*)\*[^*\n]+\*(?!\*)|\[[^\]]+\]\(https?:\/\/[^)\s]+\)|(?<![\w\\])\$(?!\s)([^$\n]+?)(?<!\s)\$(?![\w\d]))/g;

function renderInline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  INLINE_TOKEN_RE.lastIndex = 0;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = INLINE_TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("\\(") && token.endsWith("\\)")) {
      parts.push(<MathSpan key={key++} expr={token.slice(2, -2)} display={false} />);
    } else if (token.startsWith("\\[") && token.endsWith("\\]")) {
      parts.push(<MathSpan key={key++} expr={token.slice(2, -2)} display={true} />);
    } else if (token.startsWith("$$") && token.endsWith("$$")) {
      parts.push(<MathSpan key={key++} expr={token.slice(2, -2)} display={true} />);
    } else if (token.startsWith("$") && token.endsWith("$") && token.length > 2) {
      parts.push(<MathSpan key={key++} expr={token.slice(1, -1)} display={false} />);
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={key++}
          className="rounded-md bg-[#f1f5f9] px-1.5 py-0.5 font-mono text-[0.88em] text-[#0f172a]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={key++} className="font-semibold text-[#0f172a]">
          {renderInline(token.slice(2, -2))}
        </strong>,
      );
    } else if (token.startsWith("~~") && token.endsWith("~~")) {
      parts.push(
        <del key={key++} className="text-[#64748b] line-through">
          {renderInline(token.slice(2, -2))}
        </del>,
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(
        <em key={key++} className="italic">
          {renderInline(token.slice(1, -1))}
        </em>,
      );
    } else {
      const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(token);
      if (linkMatch) {
        parts.push(
          <a
            key={key++}
            href={linkMatch[2]}
            target="_blank"
            rel="noreferrer"
            className="text-[#2563eb] underline decoration-[#93c5fd] underline-offset-2 hover:text-[#1d4ed8]"
          >
            {linkMatch[1]}
          </a>,
        );
      } else {
        parts.push(token);
      }
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function splitTableRow(row: string): string[] {
  return row
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

/**
 * Rich, zero-XSS Markdown + KaTeX/LaTeX renderer using @apricity/ui's bundled KaTeX.
 * Supports \[...\], \(...\), $$...$$, $...$, GFM tables, blockquotes, lists, and code blocks.
 */
export function RichMarkdownMessage({
  content,
  onPreviewCode,
}: {
  content: string;
  onPreviewCode?: (artifact: MarkdownCodeArtifact) => void;
}) {
  const blocks: ReactNode[] = [];
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i]!;
    const trimmed = line.trim();

    // Fenced code block
    if (line.trimStart().startsWith("```")) {
      const lang = line.trimStart().slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i]!.trimStart().startsWith("```")) {
        codeLines.push(lines[i]!);
        i += 1;
      }
      i += 1;
      blocks.push(
        <CodeBlock
          key={key++}
          lang={lang}
          code={codeLines.join("\n")}
          onPreviewCode={onPreviewCode}
        />,
      );
      continue;
    }

    // Block display math: \[ ... \]
    if (trimmed.startsWith("\\[")) {
      if (trimmed.includes("\\]") && trimmed !== "\\[") {
        const expr = trimmed.slice(2, trimmed.indexOf("\\]"));
        blocks.push(<MathSpan key={key++} expr={expr} display={true} />);
        i += 1;
        continue;
      }
      const mathLines: string[] = [];
      const firstRest = trimmed.slice(2).trim();
      if (firstRest) mathLines.push(firstRest);
      i += 1;
      while (i < lines.length) {
        const cur = lines[i]!;
        const endIdx = cur.indexOf("\\]");
        if (endIdx !== -1) {
          const before = cur.slice(0, endIdx).trim();
          if (before) mathLines.push(before);
          i += 1;
          break;
        }
        mathLines.push(cur);
        i += 1;
      }
      blocks.push(<MathSpan key={key++} expr={mathLines.join("\n")} display={true} />);
      continue;
    }

    // Block display math: $$ ... $$
    if (trimmed.startsWith("$$")) {
      const afterOpen = trimmed.slice(2);
      if (afterOpen.includes("$$")) {
        const expr = afterOpen.slice(0, afterOpen.indexOf("$$"));
        blocks.push(<MathSpan key={key++} expr={expr} display={true} />);
        i += 1;
        continue;
      }
      const mathLines: string[] = [];
      if (afterOpen.trim()) mathLines.push(afterOpen.trim());
      i += 1;
      while (i < lines.length) {
        const cur = lines[i]!;
        const endIdx = cur.indexOf("$$");
        if (endIdx !== -1) {
          const before = cur.slice(0, endIdx).trim();
          if (before) mathLines.push(before);
          i += 1;
          break;
        }
        mathLines.push(cur);
        i += 1;
      }
      blocks.push(<MathSpan key={key++} expr={mathLines.join("\n")} display={true} />);
      continue;
    }

    // Horizontal rule
    if (/^(\s*[-*_]\s*){3,}$/.test(line)) {
      blocks.push(<hr key={key++} className="my-5 border-t border-[#e5e7eb]" />);
      i += 1;
      continue;
    }

    // Headings (# .. ####)
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1]!.length;
      const cls =
        level === 1
          ? "mt-6 mb-2.5 text-[22px] font-semibold tracking-[-0.02em] text-[#0f172a]"
          : level === 2
            ? "mt-5 mb-2 text-[18px] font-semibold tracking-[-0.015em] text-[#0f172a]"
            : level === 3
              ? "mt-4 mb-1.5 text-[16px] font-semibold text-[#0f172a]"
              : "mt-3.5 mb-1 text-[15px] font-semibold text-[#0f172a]";
      blocks.push(
        <div key={key++} className={cls}>
          {renderInline(headingMatch[2]!)}
        </div>,
      );
      i += 1;
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i]!)) {
        quoteLines.push(lines[i]!.replace(/^\s*>\s?/, ""));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={key++}
          className="my-3.5 border-l-[3px] border-[#cbd5e1] pl-4 text-[14.5px] leading-[1.68] text-[#475569]"
        >
          {quoteLines.map((ql, idx) => (
            <p key={idx} className={idx > 0 ? "mt-1.5" : ""}>
              {renderInline(ql)}
            </p>
          ))}
        </blockquote>,
      );
      continue;
    }

    // GFM Table
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]+\|?\s*$/.test(lines[i + 1]!)
    ) {
      const headers = splitTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i]!.includes("|") && lines[i]!.trim()) {
        rows.push(splitTableRow(lines[i]!));
        i += 1;
      }
      blocks.push(
        <div key={key++} className="my-4 overflow-x-auto rounded-xl border border-[#e5e7eb]">
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead className="bg-[#f8fafc]">
              <tr>
                {headers.map((h, idx) => (
                  <th
                    key={idx}
                    className="border-b border-[#e5e7eb] px-3.5 py-2 font-semibold text-[#0f172a]"
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1f5f9] bg-white">
              {rows.map((r, rIdx) => (
                <tr key={rIdx}>
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-3.5 py-2 text-[#334155]">
                      {renderInline(r[cIdx] ?? "")}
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

    // Unordered list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i]!)) {
        items.push(lines[i]!.replace(/^\s*[-*•]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul key={key++} className="my-3 list-disc space-y-1.5 pl-6 text-[15px] leading-[1.7] text-[#18181b]">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i]!)) {
        items.push(lines[i]!.replace(/^\s*\d+[.)]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol key={key++} className="my-3 list-decimal space-y-1.5 pl-6 text-[15px] leading-[1.7] text-[#18181b]">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    // Blank line
    if (!trimmed) {
      i += 1;
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i]!.trim() &&
      !lines[i]!.trimStart().startsWith("```") &&
      !lines[i]!.trim().startsWith("\\[") &&
      !lines[i]!.trim().startsWith("$$") &&
      !/^#{1,4}\s+/.test(lines[i]!) &&
      !/^\s*>\s?/.test(lines[i]!) &&
      !/^\s*[-*•]\s+/.test(lines[i]!) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]!) &&
      !/^(\s*[-*_]\s*){3,}$/.test(lines[i]!)
    ) {
      paraLines.push(lines[i]!);
      i += 1;
    }
    blocks.push(
      <p key={key++} className="my-3 text-[15px] leading-[1.72] text-[#18181b]">
        {paraLines.map((p, idx) => (
          <span key={idx}>
            {idx > 0 ? <br /> : null}
            {renderInline(p)}
          </span>
        ))}
      </p>,
    );
  }

  return <div className="min-w-0 break-words">{blocks}</div>;
}
