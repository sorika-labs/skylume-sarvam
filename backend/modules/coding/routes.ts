import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router, type Request, type Response } from "express";
import { callSarvamJson, callSarvamText } from "../../router.js";

/**
 * Coding Sandbox Backend Module (Web-App Live Canvas).
 * Runs Sarvam 105B with strict anti-slop design craft rules (from antislop-ui,
 * better-ui, better-typography, better-colors, better-layout, apple-design, and Sarvam ethos)
 * to generate real, self-contained, interactive HTML/CSS/JS websites & dashboards
 * rendered inside a sandboxed iframe canvas (no local host filesystem mutation).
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

export interface SandboxVersion {
  version: number;
  prompt: string;
  html: string;
  createdAt: string;
  auditChecks: Array<{ label: string; ok: boolean; note: string }>;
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
  sections: string[];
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
  versions: SandboxVersion[];
  toolCalls: ToolCallTrace[];
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

const storageDir = path.resolve(process.cwd(), "uploads", "coding-sandboxes");
const indexFile = path.join(storageDir, "index.json");
let tasks: CodingTask[] = [];

function ensureStorage(): void {
  fs.mkdirSync(storageDir, { recursive: true });
}

function loadTasks(): void {
  try {
    if (!fs.existsSync(indexFile)) return;
    const raw = JSON.parse(fs.readFileSync(indexFile, "utf8")) as CodingTask[];
    if (Array.isArray(raw)) {
      tasks = raw.map((t) => ({
        ...t,
        status: t.status === "running" ? "failed" : t.status,
        versions: Array.isArray(t.versions) ? t.versions : [],
        toolCalls: Array.isArray(t.toolCalls) ? t.toolCalls : [],
      }));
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
    console.warn("[coding] failed to persist tasks:", err instanceof Error ? err.message : err);
  }
}

loadTasks();

const DESIGN_BRIEF_PROMPT = `You are a senior product designer creating a sharp, anti-slop design brief before building a real web app/website.
Follow these strict rules:
- Choose an intentional aesthetic fitting the domain (editorial warm light, refined dark studio, Swiss utilitarian, luxury minimal, etc.) — NEVER generic purple/cyan neon AI templates.
- Pick a real Google Fonts pairing (e.g. Instrument Serif + Plus Jakarta Sans, Space Grotesk + DM Sans, Fraunces + Inter, Sora + JetBrains Mono).
- Cap palette strictly at calibrated neutrals + 1 deliberate accent color with high contrast (WCAG AA >= 4.5:1).
- List 4-6 meaningful sections/panels genuinely needed by the user's request (no fake "Trusted by" logo bars, no cookie-cutter filler).

Respond ONLY with valid JSON (no markdown fences):
{
  "title": "short 2-5 word project title",
  "aesthetic": "concise aesthetic direction",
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
  "sections": ["section 1", "section 2", "section 3", "section 4"]
}`;

const BUILD_HTML_SYSTEM_PROMPT = `You are an elite frontend design engineer building a REAL, production-quality, single-file HTML/CSS/JS website or dashboard.

NON-NEGOTIABLE DESIGN & CRAFT RULES (ZERO AI SLOP):
1. TYPOGRAPHY: Load the specified Google Fonts (<link>) in <head>. Use clear size/weight contrast, tight negative tracking on large headings, generous line-height on body text, font-variant-numeric: tabular-nums on all metrics/tables/prices.
2. COLOR: Strictly use the provided palette CSS custom properties (:root). ONE deliberate accent color only. NEVER use generic purple/blue/pink gradients, neon glow orbs, excessive glassmorphism, or dark-mode-for-no-reason clichés.
3. LAYOUT & ANTI-SLOP:
   - NO colored left borders (no border-left accent stripes anywhere).
   - NO emoji icons — draw crisp inline SVGs (stroke="currentColor" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round").
   - NO fake "Trusted by" logo bars, NO Lorem ipsum, NO generic placeholder copy, NO "How it works 1-2-3" circle templates unless truly warranted.
   - NO copy-paste identical card grids — vary rhythm and hierarchy between hero, primary content, and secondary sections.
   - Generous whitespace, concentric border radii (outer = inner + padding), crisp 1px hairline borders for structure and subtle shadows only on elevated surfaces.
   - Responsive CSS from 375px mobile to 1440px desktop (overflow-x: hidden, clean mobile stacking).
   - Wrap hover effects in @media (hover: hover). Comfortable 40-44px tap targets on buttons/inputs.
   - Respect @media (prefers-reduced-motion: reduce).
4. REAL INTERACTIVITY (VANILLA JS):
   - Every button, tab, filter, search box, sort control, toggle, drawer, or form MUST actually work smoothly in vanilla JS!
   - If building a dashboard, include real interactive SVG charts (with hover tooltips), working timeframe/category filters, and searchable/sortable tables using realistic domain data.
   - If building a landing/product site, include smooth navigation, interactive pricing/plan or variant selector, working inquiry/waitlist form with crisp inline confirmation toast (no alert()).
5. SELF-CONTAINED OUTPUT:
   - Output ONLY the complete HTML document starting with <!DOCTYPE html> and ending with </html>.
   - Put all CSS in <style> and all JS in <script>. No markdown code fences, no explanations before or after.`;

function extractHtmlDocument(raw: string): string {
  const cleaned = raw
    .replace(/^```(?:html)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const docIdx = cleaned.search(/<!doctype\s+html>/i);
  const startIdx = docIdx !== -1 ? docIdx : cleaned.search(/<html[\s>]/i);
  if (startIdx === -1) return cleaned;
  const endIdx = cleaned.toLowerCase().lastIndexOf("</html>");
  if (endIdx !== -1 && endIdx > startIdx) {
    return cleaned.slice(startIdx, endIdx + "</html>".length);
  }
  return cleaned.slice(startIdx);
}

function runCraftAudit(html: string): Array<{ label: string; ok: boolean; note: string }> {
  const lower = html.toLowerCase();
  const hasDoc = lower.includes("<!doctype html") && lower.includes("<html") && lower.includes("</html>");
  const hasViewport = lower.includes('name="viewport"');
  const hasNoLorem = !/lorem ipsum/i.test(html);
  const hasNoLeftStripe = !/border-left\s*:\s*[2-9]px\s+solid/i.test(html);
  const hasNoAlert = !/\balert\s*\(/i.test(html);
  const hasInteractivity = lower.includes("<script") && lower.includes("addeventlistener");
  const hasSvg = lower.includes("<svg");
  const hasResponsive = lower.includes("@media");
  const hasTabular = lower.includes("tabular-nums");
  const hasFonts = lower.includes("fonts.googleapis.com");
  const hasNoNeonSlope = !/linear-gradient\([^)]*(#8b5cf6|#a855f7|#ec4899|#6366f1)/i.test(html);

  return [
    { label: "Valid HTML5 document", ok: hasDoc, note: hasDoc ? `${Math.round(html.length / 1024)} KB single file` : "Missing doctype or closing tag" },
    { label: "Anti-slop palette check", ok: hasNoNeonSlope && hasNoLeftStripe, note: hasNoNeonSlope && hasNoLeftStripe ? "No purple slop or left border stripes" : "Found banned cliché styling" },
    { label: "Typography & numerals", ok: hasFonts || hasTabular, note: hasFonts ? "Google Fonts loaded" : "System type fallback" },
    { label: "Clean SVG icons", ok: hasSvg, note: hasSvg ? "Inline SVG graphics used" : "No inline SVGs found" },
    { label: "Working interactivity", ok: hasInteractivity && hasNoAlert, note: hasInteractivity ? "Event listeners wired" : "Static markup only" },
    { label: "Responsive & copy hygiene", ok: hasViewport && hasResponsive && hasNoLorem, note: hasNoLorem ? "Real copy, mobile-ready" : "Contains placeholder copy" },
  ];
}

function updateTool(task: CodingTask, id: string, patch: Partial<ToolCallTrace>): void {
  const tool = task.toolCalls.find((t) => t.id === id);
  if (tool) {
    Object.assign(tool, patch);
  }
}

async function runSandboxGeneration(
  task: CodingTask,
  instructionPrompt: string,
  previousHtml: string | null,
  isIteration: boolean
): Promise<void> {
  const nextVersion = task.versions.length + 1;
  const briefId = `tool_brief_v${nextVersion}`;
  const buildId = `tool_build_v${nextVersion}`;
  const auditId = `tool_audit_v${nextVersion}`;

  try {
    // 1. Design Brief (create on v1, reuse/update on iteration)
    let brief = task.designBrief;
    if (!brief || !isIteration) {
      const t0 = Date.now();
      task.toolCalls.push({
        id: briefId,
        name: "design_brief",
        summary: "Planning typography, palette & layout structure",
        status: "running",
        startedAt: t0,
        args: { prompt: instructionPrompt.slice(0, 140) },
      });
      saveTasks();

      const aiBrief = await callSarvamJson<Partial<DesignBrief>>(DESIGN_BRIEF_PROMPT, instructionPrompt);
      brief = {
        title:
          typeof aiBrief?.title === "string" && aiBrief.title.trim()
            ? aiBrief.title.trim()
            : instructionPrompt.slice(0, 42),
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
            : "DM Sans",
        palette: {
          bg: aiBrief?.palette?.bg || "#FAF9F6",
          surface: aiBrief?.palette?.surface || "#FFFFFF",
          text: aiBrief?.palette?.text || "#141413",
          muted: aiBrief?.palette?.muted || "#66665F",
          accent: aiBrief?.palette?.accent || "#C2593F",
          border: aiBrief?.palette?.border || "#E6E4DD",
        },
        sections:
          Array.isArray(aiBrief?.sections) && aiBrief.sections.length > 0
            ? aiBrief.sections.slice(0, 6).map(String)
            : ["Header", "Hero", "Primary content", "Interactive detail", "Footer"],
      };

      task.designBrief = brief;
      task.title = brief.title;
      task.summary = `${brief.aesthetic} · ${brief.fontHeading} + ${brief.fontBody}`;
      task.steps = brief.sections;
      updateTool(task, briefId, {
        status: "success",
        durationMs: Date.now() - t0,
        summary: `${brief.aesthetic} (${brief.fontHeading})`,
        result: {
          fonts: `${brief.fontHeading} / ${brief.fontBody}`,
          accent: brief.palette.accent,
          sections: brief.sections,
        },
      });
      saveTasks();
    }

    // 2. Build or Refine real single-file HTML/CSS/JS
    const buildStart = Date.now();
    task.toolCalls.push({
      id: buildId,
      name: isIteration ? "refine_canvas" : "write_sandbox_html",
      summary: isIteration
        ? `Applying refinement for v${nextVersion}`
        : `Building responsive site (v${nextVersion})`,
      status: "running",
      startedAt: buildStart,
      args: { version: `v${nextVersion}`, prompt: instructionPrompt.slice(0, 140) },
    });
    saveTasks();

    const briefJson = JSON.stringify(brief, null, 2);
    const userMsg =
      isIteration && previousHtml
        ? `Design Brief:\n${briefJson}\n\nExisting HTML:\n${previousHtml}\n\nUser refinement request:\n${instructionPrompt}\n\nUpdate the HTML carefully to fulfill the refinement while preserving clean craft and working JS. Return ONLY the full updated HTML document starting with <!DOCTYPE html>.`
        : `User Request:\n${instructionPrompt}\n\nDesign Brief (follow strictly):\n${briefJson}\n\nBuild the complete, real, interactive, anti-slop HTML document now. Start immediately with <!DOCTYPE html>.`;

    const rawHtml = await callSarvamText(BUILD_HTML_SYSTEM_PROMPT, userMsg, {
      temperature: isIteration ? 0.3 : 0.45,
      maxTokens: 16384,
      reasoningEffort: "none",
    });
    const html = extractHtmlDocument(rawHtml);

    if (!html || html.length < 250 || !/<html|<body|<style/i.test(html)) {
      throw new Error("Model returned incomplete HTML. Try a clearer prompt or retry.");
    }

    updateTool(task, buildId, {
      status: "success",
      durationMs: Date.now() - buildStart,
      summary: `Wrote index.html v${nextVersion} (${Math.round(html.length / 1024)} KB)`,
      result: { bytes: html.length, version: nextVersion },
    });
    saveTasks();

    // 3. Anti-slop Craft Audit
    const auditStart = Date.now();
    const checks = runCraftAudit(html);
    const passedCount = checks.filter((c) => c.ok).length;
    task.toolCalls.push({
      id: auditId,
      name: "audit_craft",
      summary: `Craft audit passed ${passedCount}/${checks.length} checks`,
      status: "success",
      startedAt: auditStart,
      durationMs: Math.max(40, Date.now() - auditStart),
      result: Object.fromEntries(checks.map((c) => [c.label, `${c.ok ? "PASS" : "WARN"} — ${c.note}`])),
    });

    task.versions.push({
      version: nextVersion,
      prompt: instructionPrompt,
      html,
      createdAt: new Date().toISOString(),
      auditChecks: checks,
    });
    task.targetFiles = ["index.html"];
    task.status = "ready";
    task.errorMessage = undefined;
    task.updatedAt = new Date().toISOString();
    saveTasks();
  } catch (err) {
    const message = err instanceof Error ? err.message : "Sandbox build failed";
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
  res.json({ ok: true, module: "coding", mode: "web-sandbox", taskCount: tasks.length });
});

codingRouter.get("/tasks", (_req: Request, res: Response) => {
  res.json({ tasks });
});

codingRouter.get("/tasks/:id", (req: Request, res: Response) => {
  const id = String(req.params.id);
  const task = tasks.find((t) => t.id === id);
  if (!task) {
    return res.status(404).json({ error: { message: "Sandbox not found." } });
  }
  return res.json({ task });
});

codingRouter.post("/tasks", (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { prompt?: unknown; workspacePath?: unknown };
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";

  if (!prompt) {
    return res.status(400).json({ error: { message: "Field 'prompt' is required." } });
  }

  const now = new Date().toISOString();
  const task: CodingTask = {
    id: `sbx_${crypto.randomUUID().slice(0, 8)}`,
    title: prompt.length > 42 ? `${prompt.slice(0, 42)}...` : prompt,
    prompt,
    workspacePath: "",
    summary: "Planning design brief and building live sandbox...",
    steps: ["Design brief", "HTML/CSS/JS build", "Anti-slop audit"],
    targetFiles: ["index.html"],
    status: "running",
    designBrief: null,
    versions: [],
    toolCalls: [],
    createdAt: now,
    updatedAt: now,
  };

  tasks.unshift(task);
  saveTasks();

  // Execute asynchronously so frontend polls live ToolCallCard progress immediately!
  void runSandboxGeneration(task, prompt, null, false);
  return res.status(202).json({ task });
});

codingRouter.post("/tasks/:id/iterate", (req: Request, res: Response) => {
  const id = String(req.params.id);
  const task = tasks.find((t) => t.id === id);
  if (!task) {
    return res.status(404).json({ error: { message: "Sandbox not found." } });
  }
  if (task.status === "running") {
    return res.status(409).json({ error: { message: "A build is already running." } });
  }
  const body = (req.body ?? {}) as { prompt?: unknown };
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt) {
    return res.status(400).json({ error: { message: "Field 'prompt' is required." } });
  }

  const latestHtml = task.versions[task.versions.length - 1]?.html ?? null;
  task.status = "running";
  task.errorMessage = undefined;
  task.updatedAt = new Date().toISOString();
  saveTasks();

  void runSandboxGeneration(task, prompt, latestHtml, Boolean(latestHtml));
  return res.status(202).json({ task });
});

codingRouter.delete("/tasks/:id", (req: Request, res: Response) => {
  const id = String(req.params.id);
  const idx = tasks.findIndex((t) => t.id === id);
  if (idx === -1) {
    return res.status(404).json({ error: { message: "Sandbox not found." } });
  }
  tasks.splice(idx, 1);
  saveTasks();
  return res.status(204).end();
});
