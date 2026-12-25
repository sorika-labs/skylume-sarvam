import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router, type Request, type Response } from "express";
import { callSarvamJson, callSarvamText } from "../../router.js";

/**
 * Multi-File Web IDE Coding Harness Backend (Cursor / DSH / camelAI style).
 * Virtual multi-file workspace (index.html, styles.css, app.js, README.md, ...)
 * with real line-by-line diffs, tool execution traces, terminal logs, static checks,
 * manual file edits, and iterative agent patching powered by Sarvam 105B.
 */

export interface ToolCallTrace {
  id: string;
  name: string;
  summary: string;
  status: "running" | "success" | "error";
  startedAt: number;
  durationMs?: number;
  args?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: string;
}

export interface DiffLine {
  type: "ctx" | "add" | "del";
  oldLine?: number;
  newLine?: number;
  text: string;
}

export interface FileDiff {
  path: string;
  kind: "added" | "modified" | "deleted";
  added: number;
  removed: number;
  lines: DiffLine[];
}

export interface TerminalLog {
  ts: string;
  stream: "cmd" | "stdout" | "ok" | "warn" | "err";
  text: string;
}

export interface DesignBrief {
  title: string;
  aesthetic: string;
  fontHeading: string;
  fontBody: string;
  palette: {
    bg: string;
    surface: string;
    text: string;
    muted: string;
    accent: string;
    border: string;
  };
  files: string[];
}

export interface AuditCheck {
  label: string;
  ok: boolean;
  note: string;
}

export interface SandboxVersion {
  version: number;
  prompt: string;
  html: string; // bundled preview HTML (inlines styles.css & app.js for iframe)
  files: Record<string, string>;
  diffs: FileDiff[];
  createdAt: string;
  auditChecks: AuditCheck[];
}

export interface CodingTask {
  id: string;
  title: string;
  prompt: string;
  workspacePath: string;
  summary: string;
  steps: string[];
  targetFiles: string[];
  status: "running" | "ready" | "failed";
  designBrief: DesignBrief | null;
  files: Record<string, string>;
  versions: SandboxVersion[];
  toolCalls: ToolCallTrace[];
  terminalLogs: TerminalLog[];
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

const storageDir = path.resolve(process.cwd(), "uploads", "coding-sandboxes");
const indexFile = path.join(storageDir, "index.json");
let tasks: CodingTask[] = [];

function nowStamp(): string {
  return new Date().toLocaleTimeString("en-IN", { hour12: false });
}

function pushLog(task: CodingTask, stream: TerminalLog["stream"], text: string): void {
  task.terminalLogs.push({ ts: nowStamp(), stream, text });
  if (task.terminalLogs.length > 200) {
    task.terminalLogs = task.terminalLogs.slice(-200);
  }
}

function ensureStorage(): void {
  fs.mkdirSync(storageDir, { recursive: true });
}

function loadTasks(): void {
  try {
    if (!fs.existsSync(indexFile)) return;
    const raw = JSON.parse(fs.readFileSync(indexFile, "utf8")) as CodingTask[];
    if (Array.isArray(raw)) {
      tasks = raw.map((t) => {
        const safeVersions = Array.isArray(t.versions) ? t.versions : [];
        const latestFiles =
          t.files && Object.keys(t.files).length > 0
            ? t.files
            : safeVersions.length > 0
              ? safeVersions[safeVersions.length - 1].files ?? {
                  "index.html": safeVersions[safeVersions.length - 1].html ?? "",
                }
              : {};
        return {
          ...t,
          status: t.status === "running" ? "failed" : t.status,
          files: latestFiles,
          versions: safeVersions.map((v) => ({
            ...v,
            files: v.files ?? { "index.html": v.html ?? "" },
            diffs: Array.isArray(v.diffs) ? v.diffs : [],
          })),
          toolCalls: Array.isArray(t.toolCalls) ? t.toolCalls : [],
          terminalLogs: Array.isArray(t.terminalLogs) ? t.terminalLogs : [],
        };
      });
    }
  } catch {
    tasks = [];
  }
}

function saveTasks(): void {
  try {
    ensureStorage();
    fs.writeFileSync(indexFile, JSON.stringify(tasks, null, 2), "utf8");
  } catch (err) {
    console.warn("[coding] failed to persist workspaces:", err instanceof Error ? err.message : err);
  }
}

loadTasks();

/**
 * Simple, fast LCS-capped line diff generator (zero external dependencies).
 * Produces clean Cursor/GitHub-style context/add/del lines.
 */
function computeLineDiff(filePath: string, oldText: string | undefined, newText: string | undefined): FileDiff {
  if (oldText === undefined && newText !== undefined) {
    const lines = newText.split(/\r?\n/);
    return {
      path: filePath,
      kind: "added",
      added: lines.length,
      removed: 0,
      lines: lines.slice(0, 260).map((text, idx) => ({ type: "add", newLine: idx + 1, text })),
    };
  }
  if (oldText !== undefined && newText === undefined) {
    const lines = oldText.split(/\r?\n/);
    return {
      path: filePath,
      kind: "deleted",
      added: 0,
      removed: lines.length,
      lines: lines.slice(0, 260).map((text, idx) => ({ type: "del", oldLine: idx + 1, text })),
    };
  }

  const a = (oldText ?? "").split(/\r?\n/);
  const b = (newText ?? "").split(/\r?\n/);
  const lines: DiffLine[] = [];
  let added = 0;
  let removed = 0;

  // Compact prefix/suffix trim + middle LCS for speed on typical 100-500 line files
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) {
    suf++;
  }

  const aMid = a.slice(pre, a.length - suf);
  const bMid = b.slice(pre, b.length - suf);

  const pushCtx = (oldNo: number, newNo: number, text: string) => {
    lines.push({ type: "ctx", oldLine: oldNo, newLine: newNo, text });
  };

  // Show up to 3 lines of leading context
  for (let i = Math.max(0, pre - 3); i < pre; i++) {
    pushCtx(i + 1, i + 1, a[i]);
  }

  if (aMid.length * bMid.length <= 180_000) {
    const m = aMid.length;
    const n = bMid.length;
    const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        dp[i][j] = aMid[i] === bMid[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (aMid[i] === bMid[j]) {
        pushCtx(pre + i + 1, pre + j + 1, aMid[i]);
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        lines.push({ type: "del", oldLine: pre + i + 1, text: aMid[i] });
        removed++;
        i++;
      } else {
        lines.push({ type: "add", newLine: pre + j + 1, text: bMid[j] });
        added++;
        j++;
      }
    }
    while (i < m) {
      lines.push({ type: "del", oldLine: pre + i + 1, text: aMid[i] });
      removed++;
      i++;
    }
    while (j < n) {
      lines.push({ type: "add", newLine: pre + j + 1, text: bMid[j] });
      added++;
      j++;
    }
  } else {
    for (let i = 0; i < aMid.length; i++) {
      lines.push({ type: "del", oldLine: pre + i + 1, text: aMid[i] });
      removed++;
    }
    for (let j = 0; j < bMid.length; j++) {
      lines.push({ type: "add", newLine: pre + j + 1, text: bMid[j] });
      added++;
    }
  }

  // Up to 3 lines of trailing context
  const sufStartA = a.length - suf;
  const sufStartB = b.length - suf;
  for (let k = 0; k < Math.min(3, suf); k++) {
    pushCtx(sufStartA + k + 1, sufStartB + k + 1, a[sufStartA + k]);
  }

  return { path: filePath, kind: "modified", added, removed, lines: lines.slice(0, 320) };
}

function parseMultiFileOutput(raw: string): Record<string, string> {
  const files: Record<string, string> = {};
  const regex = /<<<FILE:\s*([^\n>]+?)>>>\s*\r?\n([\s\S]*?)<<<END>>>/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(raw)) !== null) {
    const cleanPath = match[1]
      .trim()
      .replace(/^["'`]+|["'`]+$/g, "")
      .replace(/^\/+/, "")
      .replace(/\.\./g, "");
    const content = match[2].replace(/\s+$/, "") + "\n";
    if (cleanPath && !cleanPath.includes("\\") && content.trim().length > 0) {
      files[cleanPath] = content;
    }
  }

  // Graceful fallback if the model returned a single HTML document directly
  if (Object.keys(files).length === 0) {
    const cleaned = raw.replace(/^```(?:html)?\s*/i, "").replace(/\s*```$/i, "").trim();
    const docIdx = cleaned.search(/<!doctype\s+html>/i);
    if (docIdx !== -1) {
      files["index.html"] = cleaned.slice(docIdx);
    }
  }
  return files;
}

/**
 * Bundles virtual workspace files (index.html + styles.css + app.js) into one
 * self-contained HTML document for the sandboxed iframe preview & HTML download.
 */
export function bundleFilesForPreview(files: Record<string, string>): string {
  const entryKey =
    Object.keys(files).find((k) => k === "index.html") ??
    Object.keys(files).find((k) => k.endsWith(".html"));
  if (!entryKey) {
    return "<!DOCTYPE html><html><body style='font-family:system-ui;padding:24px'>No index.html found.</body></html>";
  }

  let html = files[entryKey];

  // Inline local <link rel="stylesheet" href="styles.css">
  html = html.replace(
    /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["'](?:\.\/)?([^"':]+)["'][^>]*>/gi,
    (full, href: string) => {
      const target = files[href] ?? files[href.replace(/^\/+/, "")];
      if (target) return `<style>\n/* ${href} */\n${target}\n</style>`;
      return full;
    }
  );

  // Inline local <script src="app.js"></script>
  html = html.replace(
    /<script\b[^>]*src=["'](?:\.\/)?([^"':]+)["'][^>]*>\s*<\/script>/gi,
    (full, src: string) => {
      const target = files[src] ?? files[src.replace(/^\/+/, "")];
      if (target) return `<script>\n/* ${src} */\n${target}\n</script>`;
      return full;
    }
  );

  // If styles.css exists and wasn't explicitly linked, inject cleanly before </head>
  if (files["styles.css"] && !html.includes("/* styles.css */") && /<\/head>/i.test(html)) {
    html = html.replace(/<\/head>/i, `<style>\n/* styles.css */\n${files["styles.css"]}\n</style>\n</head>`);
  }
  // If app.js exists and wasn't explicitly linked, inject cleanly before </body>
  if (files["app.js"] && !html.includes("/* app.js */") && /<\/body>/i.test(html)) {
    html = html.replace(/<\/body>/i, `<script>\n/* app.js */\n${files["app.js"]}\n</script>\n</body>`);
  }

  return html;
}

function runWorkspaceChecks(files: Record<string, string>, bundledHtml: string): AuditCheck[] {
  const html = files["index.html"] ?? "";
  const css = Object.entries(files)
    .filter(([k]) => k.endsWith(".css"))
    .map(([, v]) => v)
    .join("\n");
  const js = Object.entries(files)
    .filter(([k]) => k.endsWith(".js"))
    .map(([, v]) => v)
    .join("\n");
  const combined = `${html}\n${css}\n${js}`;

  const hasMultiFile = Boolean(files["index.html"] && (files["styles.css"] || files["app.js"]));
  const hasDoc = /<!doctype\s+html>/i.test(bundledHtml) && /<\/html>/i.test(bundledHtml);
  const hasViewport = /name=["']viewport["']/i.test(html || bundledHtml);
  const hasNoLorem = !/lorem ipsum/i.test(combined);
  const hasNoSlop =
    !/border-left\s*:\s*[2-9]px\s+solid/i.test(css || bundledHtml) &&
    !/linear-gradient\([^)]*(#8b5cf6|#a855f7|#ec4899|#6366f1)/i.test(css || bundledHtml);
  const hasInteractivity = /addEventListener|onclick|requestAnimationFrame/i.test(js || bundledHtml);

  return [
    { label: "Multi-file structure", ok: hasMultiFile, note: `${Object.keys(files).length} workspace files` },
    { label: "Valid HTML5 entry", ok: hasDoc, note: hasDoc ? "index.html complete" : "Check closing tags" },
    { label: "Anti-slop craft", ok: hasNoSlop, note: hasNoSlop ? "Clean palette, no left stripes" : "Banned cliché found" },
    { label: "Interactive JS", ok: hasInteractivity, note: hasInteractivity ? "Live event handlers wired" : "Static markup" },
    { label: "Responsive layout", ok: hasViewport, note: hasViewport ? "Viewport meta configured" : "Missing viewport" },
    { label: "Copy hygiene", ok: hasNoLorem, note: hasNoLorem ? "Real domain copy" : "Placeholder copy detected" },
  ];
}

const DESIGN_BRIEF_PROMPT = `You are a senior design engineer planning a clean multi-file web project.
Pick an intentional aesthetic (editorial warm light, refined dark studio, Swiss minimal — NO purple neon clichés), a real Google Fonts pairing, and a calibrated neutral palette + 1 deliberate accent.
Respond ONLY with valid JSON (no markdown fences):
{
  "title": "short 2-4 word project title",
  "aesthetic": "concise direction",
  "fontHeading": "Google Font name",
  "fontBody": "Google Font name",
  "palette": {
    "bg": "#hex",
    "surface": "#hex",
    "text": "#hex",
    "muted": "#hex",
    "accent": "#hex",
    "border": "#hex"
  },
  "files": ["index.html", "styles.css", "app.js", "README.md"]
}`;

const MULTI_FILE_SYSTEM_PROMPT = `You are a Cursor/Antigravity-grade coding agent building a REAL multi-file web project.

Output ONLY file blocks in this EXACT format (no markdown fences, no commentary outside blocks):
<<<FILE: index.html>>>
...complete HTML5 linking styles.css and app.js...
<<<END>>>
<<<FILE: styles.css>>>
...clean CSS with :root variables, Google Fonts, hairline borders, responsive layout...
<<<END>>>
<<<FILE: app.js>>>
...clean working vanilla JS with real interactivity (no alert())...
<<<END>>>
<<<FILE: README.md>>>
...short concise overview of files and features...
<<<END>>>

CRAFT RULES:
- Use the provided palette & fonts strictly. ONE deliberate accent color only.
- ZERO purple/blue/pink neon gradients, ZERO colored border-left stripes, ZERO lorem ipsum, ZERO emoji icons (use crisp inline SVGs).
- Use font-variant-numeric: tabular-nums on numbers/metrics, @media (hover: hover) for hovers, 40-44px tap targets, responsive down to 375px mobile.
- Every button, tab, filter, chart tooltip, form, or game control must actually work cleanly in app.js.`;

function updateTool(task: CodingTask, id: string, patch: Partial<ToolCallTrace>): void {
  const tool = task.toolCalls.find((t) => t.id === id);
  if (tool) Object.assign(tool, patch);
}

async function runWorkspaceBuild(
  task: CodingTask,
  instructionPrompt: string,
  prevFiles: Record<string, string>,
  isIteration: boolean
): Promise<void> {
  const nextVersion = task.versions.length + 1;
  const planId = `tool_plan_v${nextVersion}`;
  const writeId = `tool_write_v${nextVersion}`;
  const diffId = `tool_diff_v${nextVersion}`;
  const checkId = `tool_check_v${nextVersion}`;

  try {
    pushLog(task, "cmd", `$ apricity agent ${isIteration ? "edit" : "init"} --version v${nextVersion}`);

    // 1. Plan workspace / Design brief
    let brief = task.designBrief;
    if (!brief || !isIteration) {
      const t0 = Date.now();
      task.toolCalls.push({
        id: planId,
        name: "plan_workspace",
        summary: "Planning architecture, palette & file layout",
        status: "running",
        startedAt: t0,
        args: { prompt: instructionPrompt.slice(0, 120) },
      });
      pushLog(task, "stdout", "planning file tree & design tokens...");
      saveTasks();

      const aiBrief = await callSarvamJson<Partial<DesignBrief>>(DESIGN_BRIEF_PROMPT, instructionPrompt);
      brief = {
        title:
          typeof aiBrief?.title === "string" && aiBrief.title.trim()
            ? aiBrief.title.trim()
            : instructionPrompt.slice(0, 36),
        aesthetic:
          typeof aiBrief?.aesthetic === "string" && aiBrief.aesthetic.trim()
            ? aiBrief.aesthetic.trim()
            : "Calm editorial minimal",
        fontHeading:
          typeof aiBrief?.fontHeading === "string" && aiBrief.fontHeading.trim()
            ? aiBrief.fontHeading.trim()
            : "Plus Jakarta Sans",
        fontBody:
          typeof aiBrief?.fontBody === "string" && aiBrief.fontBody.trim()
            ? aiBrief.fontBody.trim()
            : "Inter",
        palette: {
          bg: aiBrief?.palette?.bg || "#F7F7F4",
          surface: aiBrief?.palette?.surface || "#FFFFFF",
          text: aiBrief?.palette?.text || "#161615",
          muted: aiBrief?.palette?.muted || "#66665F",
          accent: aiBrief?.palette?.accent || "#C2593F",
          border: aiBrief?.palette?.border || "#E4E4DE",
        },
        files:
          Array.isArray(aiBrief?.files) && aiBrief.files.length > 0
            ? aiBrief.files.slice(0, 6).map(String)
            : ["index.html", "styles.css", "app.js", "README.md"],
      };
      task.designBrief = brief;
      task.title = brief.title;
      task.summary = `${brief.aesthetic} · ${brief.fontHeading}`;
      task.steps = brief.files;
      updateTool(task, planId, {
        status: "success",
        durationMs: Date.now() - t0,
        summary: `Planned ${brief.files.length} files (${brief.fontHeading})`,
        result: { files: brief.files, accent: brief.palette.accent, aesthetic: brief.aesthetic },
      });
      pushLog(task, "ok", `✓ planned ${brief.files.join(", ")}`);
      saveTasks();
    }

    // 2. Write multi-file workspace
    const tWrite = Date.now();
    task.toolCalls.push({
      id: writeId,
      name: isIteration ? "patch_files" : "write_files",
      summary: isIteration
        ? `Editing workspace files for v${nextVersion}`
        : `Generating index.html, styles.css, app.js, README.md`,
      status: "running",
      startedAt: tWrite,
      args: { version: `v${nextVersion}`, baseFiles: Object.keys(prevFiles) },
    });
    pushLog(task, "stdout", `calling sarvam-105b (${isIteration ? "patching" : "writing"} files)...`);
    saveTasks();

    const currentSnapshot = isIteration
      ? Object.entries(prevFiles)
          .map(([k, v]) => `<<<FILE: ${k}>>>\n${v}<<<END>>>`)
          .join("\n\n")
      : "";

    const userMsg = isIteration
      ? `Design brief:\n${JSON.stringify(brief, null, 2)}\n\nCurrent workspace files:\n${currentSnapshot}\n\nRequested change:\n${instructionPrompt}\n\nOutput ALL files that changed (and unchanged ones may be omitted or kept identical) using <<<FILE: path>>> ... <<<END>>> format.`
      : `User request:\n${instructionPrompt}\n\nDesign brief:\n${JSON.stringify(brief, null, 2)}\n\nGenerate the complete multi-file project (index.html, styles.css, app.js, README.md) using <<<FILE: path>>> ... <<<END>>> blocks.`;

    const rawOut = await callSarvamText(MULTI_FILE_SYSTEM_PROMPT, userMsg, {
      temperature: isIteration ? 0.25 : 0.42,
      maxTokens: 16384,
      reasoningEffort: "none",
    });

    const parsedFiles = parseMultiFileOutput(rawOut);
    if (Object.keys(parsedFiles).length === 0) {
      throw new Error("Model did not return valid <<<FILE: ...>>> blocks. Try retrying.");
    }

    // Merge changed files over previous workspace (true incremental patching!)
    const nextFiles: Record<string, string> = { ...prevFiles, ...parsedFiles };
    updateTool(task, writeId, {
      status: "success",
      durationMs: Date.now() - tWrite,
      summary: `Wrote ${Object.keys(parsedFiles).length} file(s)`,
      result: Object.fromEntries(
        Object.entries(parsedFiles).map(([k, v]) => [k, `${v.split(/\r?\n/).length} lines`])
      ),
    });
    for (const f of Object.keys(parsedFiles)) {
      pushLog(task, "ok", `✓ ${prevFiles[f] ? "modified" : "created"} ${f} (${parsedFiles[f].split(/\r?\n/).length} lines)`);
    }
    saveTasks();

    // 3. Real line-by-line diff
    const tDiff = Date.now();
    const diffs: FileDiff[] = [];
    for (const f of Object.keys(parsedFiles)) {
      const diff = computeLineDiff(f, prevFiles[f], nextFiles[f]);
      if (diff.added > 0 || diff.removed > 0 || diff.kind === "added") {
        diffs.push(diff);
      }
    }
    const totalAdd = diffs.reduce((acc, d) => acc + d.added, 0);
    const totalDel = diffs.reduce((acc, d) => acc + d.removed, 0);
    task.toolCalls.push({
      id: diffId,
      name: "compute_diff",
      summary: `${diffs.length} file(s) changed (+${totalAdd} −${totalDel})`,
      status: "success",
      startedAt: tDiff,
      durationMs: Math.max(12, Date.now() - tDiff),
      result: Object.fromEntries(diffs.map((d) => [d.path, `+${d.added} -${d.removed}`])),
    });
    pushLog(task, "stdout", `diff: ${diffs.length} file(s) (+${totalAdd} / -${totalDel})`);

    // 4. Bundle & static checks
    const tCheck = Date.now();
    const bundledHtml = bundleFilesForPreview(nextFiles);
    const checks = runWorkspaceChecks(nextFiles, bundledHtml);
    const passed = checks.filter((c) => c.ok).length;
    task.toolCalls.push({
      id: checkId,
      name: "run_checks",
      summary: `Static audit ${passed}/${checks.length} passed`,
      status: passed === checks.length ? "success" : "success",
      startedAt: tCheck,
      durationMs: Math.max(18, Date.now() - tCheck),
      result: Object.fromEntries(checks.map((c) => [c.label, `${c.ok ? "PASS" : "WARN"} — ${c.note}`])),
    });
    pushLog(
      task,
      passed === checks.length ? "ok" : "warn",
      `$ apricity check -> ${passed}/${checks.length} checks passed (${Math.round(bundledHtml.length / 1024)} KB bundle)`
    );

    task.files = nextFiles;
    task.targetFiles = Object.keys(nextFiles);
    task.versions.push({
      version: nextVersion,
      prompt: instructionPrompt,
      html: bundledHtml,
      files: { ...nextFiles },
      diffs,
      createdAt: new Date().toISOString(),
      auditChecks: checks,
    });
    task.status = "ready";
    task.errorMessage = undefined;
    task.updatedAt = new Date().toISOString();
    saveTasks();
  } catch (err) {
    const message = err instanceof Error ? err.message : "Workspace build failed";
    pushLog(task, "err", `✗ error: ${message}`);
    for (const t of task.toolCalls) {
      if (t.status === "running") {
        t.status = "error";
        t.durationMs = Date.now() - t.startedAt;
        t.error = message;
      }
    }
    task.status = task.versions.length > 0 ? "ready" : "failed";
    task.errorMessage = message;
    task.updatedAt = new Date().toISOString();
    saveTasks();
  }
}

export const codingRouter = Router();

codingRouter.get("/health", (_req: Request, res: Response) => {
  res.json({ ok: true, module: "coding", mode: "web-ide-multifile", taskCount: tasks.length });
});

codingRouter.get("/tasks", (_req: Request, res: Response) => {
  res.json({ tasks });
});

codingRouter.get("/tasks/:id", (req: Request, res: Response) => {
  const id = String(req.params.id);
  const task = tasks.find((t) => t.id === id);
  if (!task) {
    return res.status(404).json({ error: { message: "Workspace not found." } });
  }
  return res.json({ task });
});

codingRouter.post("/tasks", (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { prompt?: unknown };
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt) {
    return res.status(400).json({ error: { message: "Field 'prompt' is required." } });
  }

  const now = new Date().toISOString();
  const task: CodingTask = {
    id: `ide_${crypto.randomUUID().slice(0, 8)}`,
    title: prompt.length > 38 ? `${prompt.slice(0, 38)}...` : prompt,
    prompt,
    workspacePath: "",
    summary: "Initializing multi-file workspace...",
    steps: ["index.html", "styles.css", "app.js", "README.md"],
    targetFiles: ["index.html", "styles.css", "app.js", "README.md"],
    status: "running",
    designBrief: null,
    files: {},
    versions: [],
    toolCalls: [],
    terminalLogs: [],
    createdAt: now,
    updatedAt: now,
  };

  tasks.unshift(task);
  saveTasks();

  void runWorkspaceBuild(task, prompt, {}, false);
  return res.status(202).json({ task });
});

codingRouter.post("/tasks/:id/iterate", (req: Request, res: Response) => {
  const id = String(req.params.id);
  const task = tasks.find((t) => t.id === id);
  if (!task) {
    return res.status(404).json({ error: { message: "Workspace not found." } });
  }
  if (task.status === "running") {
    return res.status(409).json({ error: { message: "Agent is already working on this workspace." } });
  }
  const body = (req.body ?? {}) as { prompt?: unknown };
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt) {
    return res.status(400).json({ error: { message: "Field 'prompt' is required." } });
  }

  task.status = "running";
  task.errorMessage = undefined;
  task.updatedAt = new Date().toISOString();
  saveTasks();

  void runWorkspaceBuild(task, prompt, task.files, true);
  return res.status(202).json({ task });
});

// Allow direct manual edits right inside the IDE editor!
codingRouter.patch("/tasks/:id/files", (req: Request, res: Response) => {
  const id = String(req.params.id);
  const task = tasks.find((t) => t.id === id);
  if (!task) {
    return res.status(404).json({ error: { message: "Workspace not found." } });
  }
  const body = (req.body ?? {}) as { path?: unknown; content?: unknown };
  const filePath = typeof body.path === "string" ? body.path.trim().replace(/^\/+/, "") : "";
  const content = typeof body.content === "string" ? body.content : null;
  if (!filePath || filePath.includes("..") || content === null) {
    return res.status(400).json({ error: { message: "Valid 'path' and 'content' are required." } });
  }

  task.files[filePath] = content;
  const latest = task.versions[task.versions.length - 1];
  if (latest) {
    latest.files[filePath] = content;
    latest.html = bundleFilesForPreview(task.files);
    latest.auditChecks = runWorkspaceChecks(task.files, latest.html);
  }
  task.targetFiles = Object.keys(task.files);
  task.updatedAt = new Date().toISOString();
  pushLog(task, "stdout", `saved ${filePath} (manual edit)`);
  saveTasks();
  return res.json({ task });
});

// Real checkpoint rollback (/undo): restores workspace files to a previous version snapshot
codingRouter.post("/tasks/:id/undo", (req: Request, res: Response) => {
  const id = String(req.params.id);
  const task = tasks.find((t) => t.id === id);
  if (!task) {
    return res.status(404).json({ error: { message: "Workspace not found." } });
  }
  if (task.versions.length <= 1) {
    return res.status(400).json({ error: { message: "Nothing earlier to restore." } });
  }
  const body = (req.body ?? {}) as { version?: unknown };
  const targetVerNum = typeof body.version === "number" ? body.version : task.versions[task.versions.length - 2].version;
  const target = task.versions.find((v) => v.version === targetVerNum);
  if (!target) {
    return res.status(404).json({ error: { message: "Checkpoint not found." } });
  }

  task.files = { ...target.files };
  task.targetFiles = Object.keys(task.files);
  task.versions = task.versions.filter((v) => v.version <= target.version);
  task.updatedAt = new Date().toISOString();
  pushLog(task, "warn", `$ apricity undo -> restored checkpoint v${target.version}`);
  saveTasks();
  return res.json({ task });
});

codingRouter.delete("/tasks/:id", (req: Request, res: Response) => {
  const id = String(req.params.id);
  const idx = tasks.findIndex((t) => t.id === id);
  if (idx === -1) {
    return res.status(404).json({ error: { message: "Workspace not found." } });
  }
  tasks.splice(idx, 1);
  saveTasks();
  return res.status(204).end();
});
