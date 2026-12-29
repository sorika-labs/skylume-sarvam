const WEB_SANDBOX_HTML_EXT_RE = /\.(html|htm|svg)$/i;
const WEB_PREVIEW_SAFE_EXT_RE = /\.(html|htm|svg|css|js|mjs|md|txt|csv)$/i;
const WEB_PREVIEW_MAX_BYTES = 2 * 1024 * 1024;

export interface WebPreviewFileReader {
  readTextFile: (params: {
    path: string;
    offset: number;
    length: number;
  }) => Promise<{ content: string; isBinary?: boolean }>;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function normalizeWebLocalPath(rawPath: string, workspacePath?: string): string {
  let clean = rawPath.trim();
  if (/^file:\/\//i.test(clean)) {
    clean = clean.replace(/^file:\/\//i, "");
    try {
      clean = decodeURIComponent(clean);
    } catch {
      // Keep raw path when percent-encoding is malformed.
    }
  }
  if (!clean) return "";
  if (!clean.startsWith("/") && workspacePath?.trim()) {
    return `${workspacePath.replace(/\/+$/, "")}/${clean.replace(/^\/+/, "")}`;
  }
  return clean;
}

export function isWebSandboxHtmlPath(filePath: string): boolean {
  return WEB_SANDBOX_HTML_EXT_RE.test(filePath);
}

export function isWebPreviewSafePath(filePath: string): boolean {
  if (!filePath || filePath.includes("\0") || filePath.includes("..")) return false;
  return WEB_PREVIEW_SAFE_EXT_RE.test(filePath);
}

function buildSandboxedPreviewBlobUrl(content: string, filePath: string): string {
  const title = filePath.split(/[\\/]/).pop() || "Preview";
  if (WEB_SANDBOX_HTML_EXT_RE.test(filePath)) {
    // Opaque null origin via sandbox="allow-scripts" (no allow-same-origin) keeps
    // interactive HTML/JS isolated from app cookies, localStorage, and auth tokens.
    const wrapper = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtmlAttr(title)}</title>
<style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#0b0f19}iframe{display:block;width:100%;height:100%;border:0}</style>
</head><body><iframe sandbox="allow-scripts" referrerpolicy="no-referrer" title="${escapeHtmlAttr(title)}" srcdoc="${escapeHtmlAttr(content)}"></iframe></body></html>`;
    return URL.createObjectURL(new Blob([wrapper], { type: "text/html;charset=utf-8" }));
  }
  return URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
}

export function openServerFileInSandboxedTab(params: {
  fileService: WebPreviewFileReader | undefined;
  rawPath: string;
  workspacePath?: string;
  onError?: (error: unknown) => void;
}): boolean {
  const localPath = normalizeWebLocalPath(params.rawPath, params.workspacePath);
  if (!params.fileService || !isWebPreviewSafePath(localPath)) {
    params.onError?.("unsupported-web-preview");
    return false;
  }

  // Open synchronously inside the click gesture so popup blockers allow the tab.
  const popup = window.open("about:blank", "_blank");
  if (popup) {
    popup.opener = null;
  }

  void params.fileService
    .readTextFile({
      path: localPath,
      offset: 0,
      length: WEB_PREVIEW_MAX_BYTES,
    })
    .then((result) => {
      if (result.isBinary) {
        popup?.close();
        params.onError?.("binary-file");
        return;
      }
      const blobUrl = buildSandboxedPreviewBlobUrl(result.content, localPath);
      if (popup && !popup.closed) {
        popup.location.replace(blobUrl);
      } else {
        const opened = window.open(blobUrl, "_blank", "noopener,noreferrer");
        if (!opened) {
          URL.revokeObjectURL(blobUrl);
          params.onError?.("popup-blocked");
          return;
        }
      }
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    })
    .catch((error: unknown) => {
      popup?.close();
      params.onError?.(error);
    });

  return true;
}
