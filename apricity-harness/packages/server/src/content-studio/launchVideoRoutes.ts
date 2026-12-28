import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Hono } from "hono";
import { isCloudinaryConfigured, uploadFileToCloudinary } from "../cloudinary.js";
import { isImageKitConfigured, uploadFileToImageKit } from "../imagekit.js";
import { callSarvamJson } from "../sarvam.js";
import {
  deleteStudioJobFromSupabase,
  listStudioJobsFromSupabase,
  resolveUserFromAuthHeader,
  upsertStudioJobToSupabase,
  type SupabaseStudioJobRow,
} from "../supabase.js";

export type LaunchTemplateId =
  | "mono-cinema"
  | "aurora-saas"
  | "void-kinetic"
  | "swiss-editorial";

export type LaunchBgmId =
  | "mono-ambient"
  | "aurora-synth"
  | "void-idm"
  | "swiss-groove"
  | "none";

export interface LaunchVideoSceneInput {
  id: string;
  headline: string;
  accentWord?: string;
  subline?: string;
  mediaUrl?: string;
  mediaKind?: "image" | "video";
  mediaStartSec?: number;
  voLine?: string;
}

export interface LaunchVideoSpecInput {
  templateId: LaunchTemplateId;
  aspect: "16:9" | "9:16";
  brandName: string;
  domain: string;
  logoMarkUrl?: string;
  accentColor: string;
  secondaryColor: string;
  tagline: string;
  scenes: LaunchVideoSceneInput[];
  bgmId: LaunchBgmId;
  voice: {
    enabled: boolean;
    model: "bulbul:v4-flash";
    speaker: string;
    lang: "en-IN" | "hi-IN";
  };
}

export interface LaunchVideoJob {
  id: string;
  ownerId: string;
  title: string;
  templateId: LaunchTemplateId;
  aspect: "16:9" | "9:16";
  status: "queued" | "running" | "completed" | "failed";
  progressPct: number;
  step: string;
  videoUrl: string | null;
  errorMessage: string | null;
  spec: LaunchVideoSpecInput;
  createdAt: string;
}

export const LAUNCH_TEMPLATES = [
  {
    id: "mono-cinema" as const,
    name: "Mono Cinema",
    durationSec: 40,
    fps: 24,
    defaultBgmId: "mono-ambient" as const,
    defaultVoiceEnabled: false,
    accentColor: "#E8E8EA",
    secondaryColor: "#737373",
    surface: "dark-to-light",
    mood: "Quiet monochrome pacing with eclipse reveal and gallery light resolve.",
  },
  {
    id: "aurora-saas" as const,
    name: "Aurora SaaS",
    durationSec: 34,
    fps: 30,
    defaultBgmId: "aurora-synth" as const,
    defaultVoiceEnabled: true,
    accentColor: "#2563EB",
    secondaryColor: "#60A5FA",
    surface: "deep-navy",
    mood: "Clean product walkthrough with soft blue light sweeps and voice narration.",
  },
  {
    id: "void-kinetic" as const,
    name: "Void Kinetic",
    durationSec: 22,
    fps: 25,
    defaultBgmId: "void-idm" as const,
    defaultVoiceEnabled: false,
    accentColor: "#3B82F6",
    secondaryColor: "#8B5CF6",
    surface: "pure-black",
    mood: "Fast 22s launch cut with sharp transitions and node-line motion.",
  },
  {
    id: "swiss-editorial" as const,
    name: "Swiss Editorial",
    durationSec: 32,
    fps: 30,
    defaultBgmId: "swiss-groove" as const,
    defaultVoiceEnabled: true,
    accentColor: "#2563EB",
    secondaryColor: "#F8CF77",
    surface: "paper-cobalt",
    mood: "Bold editorial typography paired with warm narration and crisp cuts.",
  },
];

export const LAUNCH_BGM_OPTIONS = [
  { id: "mono-ambient" as const, label: "Vastness (ambient cinema)" },
  { id: "aurora-synth" as const, label: "Better Times (warm synth)" },
  { id: "void-idm" as const, label: "Machine Drum (kinetic pulse)" },
  { id: "swiss-groove" as const, label: "Tech House (editorial groove)" },
  { id: "none" as const, label: "No music" },
];

export const LAUNCH_VOICE_OPTIONS = [
  { id: "ishita_en_stories", label: "Ishita (Stories, soft English)", lang: "en-IN" as const },
  { id: "ishita_en_social", label: "Ishita (Social, upbeat English)", lang: "en-IN" as const },
  { id: "ishita_en_customer", label: "Ishita (Calm, neutral English)", lang: "en-IN" as const },
  { id: "neha_en_latenight", label: "Neha (Warm, relaxed English)", lang: "en-IN" as const },
  { id: "ritu_en_reels", label: "Ritu (Crisp, reel pacing)", lang: "en-IN" as const },
];

const TEMPLATE_IDS = new Set<string>(LAUNCH_TEMPLATES.map((t) => t.id));
const BGM_IDS = new Set<string>(LAUNCH_BGM_OPTIONS.map((b) => b.id));
const SPEAKER_IDS = new Set<string>(LAUNCH_VOICE_OPTIONS.map((v) => v.id));
const SAFE_HEX = /^#[0-9a-fA-F]{6}$/;
const MAX_ACTIVE_JOBS_PER_USER = 2;

const jobsCache = new Map<string, LaunchVideoJob>();
const hydratedOwners = new Set<string>();

function getWorkerConfig(): { url: string; secret: string; hfToken: string } | null {
  const url = process.env["LAUNCH_WORKER_URL"]?.trim().replace(/\/+$/, "");
  const secret = process.env["LAUNCH_WORKER_SECRET"]?.trim();
  const hfToken = process.env["LAUNCH_WORKER_HF_TOKEN"]?.trim() || "";
  if (!url || !secret) return null;
  return { url, secret, hfToken };
}

function workerHeaders(cfg: { secret: string; hfToken: string }): Record<string, string> {
  return {
    "Content-Type": "application/json",
    "X-Worker-Secret": cfg.secret,
    ...(cfg.hfToken ? { Authorization: `Bearer ${cfg.hfToken}` } : {}),
  };
}

function isSafeHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return false;
    const h = parsed.hostname.toLowerCase();
    if (
      h === "localhost" ||
      h.startsWith("127.") ||
      h.startsWith("10.") ||
      h.startsWith("192.168.") ||
      h.startsWith("169.254.") ||
      h.endsWith(".local") ||
      h.endsWith(".internal") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function sanitizeAssetUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().slice(0, 1200);
  if (!trimmed) return undefined;
  if (trimmed.startsWith("https://")) {
    return isSafeHttpsUrl(trimmed) ? trimmed : undefined;
  }
  if (!trimmed.includes("..") && !trimmed.startsWith("/") && /^[a-zA-Z0-9._/-]+$/.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

function validateSpec(raw: unknown): { spec?: LaunchVideoSpecInput; error?: string } {
  if (!raw || typeof raw !== "object") return { error: "Missing launch video spec." };
  const rec = raw as Record<string, unknown>;
  const templateId = String(rec["templateId"] ?? "");
  if (!TEMPLATE_IDS.has(templateId)) return { error: "Unsupported template selected." };

  const aspect = rec["aspect"] === "9:16" ? "9:16" : "16:9";
  const brandName = String(rec["brandName"] ?? "").trim().slice(0, 60);
  const domain = String(rec["domain"] ?? "").trim().slice(0, 120);
  if (!brandName) return { error: "Enter a brand or product name." };
  if (!domain) return { error: "Enter a domain or app link." };

  const accentRaw = String(rec["accentColor"] ?? "").trim();
  const secondaryRaw = String(rec["secondaryColor"] ?? "").trim();
  const tpl = LAUNCH_TEMPLATES.find((t) => t.id === templateId)!;
  const accentColor = SAFE_HEX.test(accentRaw) ? accentRaw : tpl.accentColor;
  const secondaryColor = SAFE_HEX.test(secondaryRaw) ? secondaryRaw : tpl.secondaryColor;
  const tagline = String(rec["tagline"] ?? "").trim().slice(0, 160);
  const logoMarkUrl = sanitizeAssetUrl(rec["logoMarkUrl"]);

  const bgmRaw = String(rec["bgmId"] ?? tpl.defaultBgmId);
  const bgmId = (BGM_IDS.has(bgmRaw) ? bgmRaw : tpl.defaultBgmId) as LaunchBgmId;

  const voiceRec =
    rec["voice"] && typeof rec["voice"] === "object"
      ? (rec["voice"] as Record<string, unknown>)
      : {};
  const speakerRaw = String(voiceRec["speaker"] ?? "ishita_en_stories");
  const speaker = SPEAKER_IDS.has(speakerRaw) ? speakerRaw : "ishita_en_stories";
  const lang = voiceRec["lang"] === "hi-IN" ? "hi-IN" : "en-IN";
  const voiceEnabled = Boolean(voiceRec["enabled"]);

  const rawScenes = Array.isArray(rec["scenes"]) ? rec["scenes"].slice(0, 6) : [];
  if (rawScenes.length === 0) return { error: "Add at least one scene headline." };
  const scenes: LaunchVideoSceneInput[] = [];
  for (let i = 0; i < rawScenes.length; i += 1) {
    const s = rawScenes[i] as Record<string, unknown>;
    const headline = String(s?.["headline"] ?? "").trim().slice(0, 120);
    if (!headline) continue;
    const mediaUrl = sanitizeAssetUrl(s?.["mediaUrl"]);
    const mediaKind =
      s?.["mediaKind"] === "video" ? "video" : mediaUrl ? "image" : undefined;
    scenes.push({
      id: String(s?.["id"] ?? `scene-${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) || `scene-${i + 1}`,
      headline,
      ...(typeof s?.["accentWord"] === "string" && s["accentWord"].trim()
        ? { accentWord: s["accentWord"].trim().slice(0, 40) }
        : {}),
      ...(typeof s?.["subline"] === "string" && s["subline"].trim()
        ? { subline: s["subline"].trim().slice(0, 160) }
        : {}),
      ...(mediaUrl ? { mediaUrl, mediaKind } : {}),
      ...(typeof s?.["voLine"] === "string" && s["voLine"].trim()
        ? { voLine: s["voLine"].trim().slice(0, 260) }
        : {}),
    });
  }
  if (scenes.length === 0) return { error: "Add at least one non-empty scene headline." };

  return {
    spec: {
      templateId: templateId as LaunchTemplateId,
      aspect,
      brandName,
      domain,
      ...(logoMarkUrl ? { logoMarkUrl } : {}),
      accentColor,
      secondaryColor,
      tagline,
      scenes,
      bgmId,
      voice: {
        enabled: voiceEnabled,
        model: "bulbul:v4-flash",
        speaker,
        lang,
      },
    },
  };
}

function toSupabaseRow(job: LaunchVideoJob): SupabaseStudioJobRow {
  const tpl = LAUNCH_TEMPLATES.find((t) => t.id === job.templateId);
  return {
    id: job.id,
    owner_id: job.ownerId,
    title: job.title,
    source_kind: "upload",
    source_url: null,
    start_label: "0:00",
    end_label: `0:${String(tpl?.durationSec ?? 32).padStart(2, "0")}`,
    template_id: `launch:${job.templateId}`,
    caption_language: job.spec.voice.lang,
    dub_enabled: job.spec.voice.enabled,
    dub_language: job.spec.voice.enabled ? job.spec.voice.speaker : null,
    dub_method: "launch-video-worker",
    status: job.status,
    progress_pct: job.progressPct,
    video_url: job.videoUrl,
    srt_url: null,
    error_message: job.errorMessage,
    cues: [{ kind: "launch_video", step: job.step, spec: job.spec }],
    created_at: job.createdAt,
  };
}

function fromSupabaseRow(row: SupabaseStudioJobRow): LaunchVideoJob | null {
  if (!row.owner_id || !row.template_id?.startsWith("launch:")) return null;
  const tplId = row.template_id.slice("launch:".length) as LaunchTemplateId;
  if (!TEMPLATE_IDS.has(tplId)) return null;
  const meta = (Array.isArray(row.cues) ? row.cues[0] : null) as {
    step?: string;
    spec?: LaunchVideoSpecInput;
  } | null;
  const spec = meta?.spec;
  if (!spec) return null;
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    templateId: tplId,
    aspect: spec.aspect ?? "16:9",
    status: row.status,
    progressPct: row.progress_pct ?? 0,
    step: meta?.step || (row.status === "completed" ? "Ready" : row.status === "failed" ? "Failed" : "Rendering..."),
    videoUrl: row.video_url ?? null,
    errorMessage: row.error_message ?? null,
    spec,
    createdAt: row.created_at ?? new Date().toISOString(),
  };
}

async function ensureOwnerHydrated(ownerId: string): Promise<void> {
  if (hydratedOwners.has(ownerId)) return;
  const rows = await listStudioJobsFromSupabase(ownerId);
  if (rows) {
    for (const row of rows) {
      const parsed = fromSupabaseRow(row);
      if (parsed && !jobsCache.has(parsed.id)) {
        jobsCache.set(parsed.id, parsed);
      }
    }
    hydratedOwners.add(ownerId);
  }
}

async function syncJobFromWorker(job: LaunchVideoJob): Promise<LaunchVideoJob> {
  if (job.status === "completed" || job.status === "failed") return job;
  const cfg = getWorkerConfig();
  if (!cfg) return job;
  try {
    const resp = await fetch(`${cfg.url}/jobs/${encodeURIComponent(job.id)}`, {
      headers: workerHeaders(cfg),
      signal: AbortSignal.timeout(8_000),
    });
    if (!resp.ok) return job;
    const data = (await resp.json()) as {
      status?: LaunchVideoJob["status"];
      progressPct?: number;
      step?: string;
      videoUrl?: string | null;
      error?: string | null;
    };
    const next: LaunchVideoJob = {
      ...job,
      status: data.status ?? job.status,
      progressPct: typeof data.progressPct === "number" ? data.progressPct : job.progressPct,
      step: typeof data.step === "string" ? data.step : job.step,
      videoUrl: data.videoUrl ?? job.videoUrl,
      errorMessage: data.error ?? job.errorMessage,
    };
    const changed =
      next.status !== job.status ||
      next.progressPct !== job.progressPct ||
      next.step !== job.step ||
      next.videoUrl !== job.videoUrl ||
      next.errorMessage !== job.errorMessage;
    if (changed) {
      jobsCache.set(next.id, next);
      void upsertStudioJobToSupabase(toSupabaseRow(next));
    }
    return next;
  } catch {
    return job;
  }
}

export function createLaunchVideoRouter(): Hono {
  const router = new Hono();

  router.get("/templates", (c) => {
    return c.json({
      templates: LAUNCH_TEMPLATES,
      bgmOptions: LAUNCH_BGM_OPTIONS,
      voiceOptions: LAUNCH_VOICE_OPTIONS,
      workerConfigured: Boolean(getWorkerConfig()),
    });
  });

  router.get("/jobs", async (c) => {
    const user = await resolveUserFromAuthHeader(c.req.header("authorization"));
    if (!user) return c.json({ jobs: [] });
    await ensureOwnerHydrated(user.id);
    const mine = [...jobsCache.values()]
      .filter((j) => j.ownerId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const synced = await Promise.all(
      mine.map((j) => (j.status === "queued" || j.status === "running" ? syncJobFromWorker(j) : j)),
    );
    return c.json({ jobs: synced });
  });

  router.get("/jobs/:id", async (c) => {
    const user = await resolveUserFromAuthHeader(c.req.header("authorization"));
    if (!user) return c.json({ error: { message: "Please sign in to view this video." } }, 401);
    const id = String(c.req.param("id")).replace(/[^a-zA-Z0-9_-]/g, "");
    await ensureOwnerHydrated(user.id);
    const job = jobsCache.get(id);
    if (!job || job.ownerId !== user.id) {
      return c.json({ error: { message: "Launch video not found." } }, 404);
    }
    const latest = await syncJobFromWorker(job);
    return c.json({ job: latest });
  });

  router.delete("/jobs/:id", async (c) => {
    const user = await resolveUserFromAuthHeader(c.req.header("authorization"));
    if (!user) return c.json({ error: { message: "Please sign in first." } }, 401);
    const id = String(c.req.param("id")).replace(/[^a-zA-Z0-9_-]/g, "");
    await ensureOwnerHydrated(user.id);
    const job = jobsCache.get(id);
    if (!job || job.ownerId !== user.id) {
      return c.json({ error: { message: "Launch video not found." } }, 404);
    }
    jobsCache.delete(id);
    await deleteStudioJobFromSupabase(id, user.id);
    return c.body(null, 204);
  });

function extractMetaTag(html: string, key: string): string {
  const re = new RegExp(
    `<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']{1,500})["']|<meta[^>]+content=["']([^"']{1,500})["'][^>]+(?:property|name)=["']${key}["']`,
    "i",
  );
  const m = re.exec(html);
  return (m?.[1] || m?.[2] || "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim();
}

function extractLinkHref(html: string, relPattern: string): string {
  const re = new RegExp(
    `<link[^>]+rel=["'][^"']*(?:${relPattern})[^"']*["'][^>]+href=["']([^"']{1,500})["']`,
    "i",
  );
  const m = re.exec(html);
  return (m?.[1] || "").trim();
}

function resolveAbsoluteHttps(base: string, maybeRel: string): string | undefined {
  if (!maybeRel) return undefined;
  try {
    const abs = new URL(maybeRel, base).href;
    return isSafeHttpsUrl(abs) ? abs : undefined;
  } catch {
    return undefined;
  }
}

function stripHtmlText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 3500);
}

function looksLikeBotWall(html: string): boolean {
  return /just a moment|attention required|verify you are human|cf-challenge|turnstile|enable javascript and cookies/i.test(
    html.slice(0, 8000),
  );
}

  router.post("/auto-prepare", async (c) => {
    const user = await resolveUserFromAuthHeader(c.req.header("authorization"));
    if (!user) {
      return c.json({ error: { message: "Sign in to auto-build a launch video from a website." } }, 401);
    }
    const body = (await c.req.json().catch(() => null)) as {
      url?: string;
      templateId?: string;
      lang?: string;
    } | null;
    let rawUrl = String(body?.url ?? "").trim();
    if (!rawUrl) {
      return c.json({ error: { message: "Enter a website URL, like https://openai.com." } }, 400);
    }
    if (!/^https?:\/\//i.test(rawUrl)) {
      rawUrl = `https://${rawUrl}`;
    }
    if (!isSafeHttpsUrl(rawUrl)) {
      return c.json({ error: { message: "Enter a valid public HTTPS website URL." } }, 400);
    }

    const parsedUrl = new URL(rawUrl);
    const domain = parsedUrl.hostname.replace(/^www\./i, "");
    const fallbackBrand = domain.split(".")[0]!.replace(/[-_]/g, " ");
    const capBrand = fallbackBrand.charAt(0).toUpperCase() + fallbackBrand.slice(1);
    const requestedTpl = LAUNCH_TEMPLATES.find((t) => t.id === body?.templateId) ?? LAUNCH_TEMPLATES[0]!;
    const lang: "en-IN" | "hi-IN" = body?.lang === "hi-IN" ? "hi-IN" : "en-IN";

    // Step 1: Safe HTML metadata fetch
    let siteTitle = "";
    let siteDesc = "";
    let themeColor = "";
    let ogImage: string | undefined;
    let logoUrl: string | undefined;
    let pageText = "";
    let htmlBlocked = false;
    try {
      const resp = await fetch(parsedUrl.href, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; ApricityStudio/1.0)",
          Accept: "text/html,application/xhtml+xml",
        },
        signal: AbortSignal.timeout(12_000),
      });
      if (resp.ok) {
        const html = (await resp.text()).slice(0, 350_000);
        htmlBlocked = looksLikeBotWall(html);
        if (!htmlBlocked) {
          const titleMatch = /<title[^>]*>([^<]{1,160})<\/title>/i.exec(html);
          siteTitle = extractMetaTag(html, "og:site_name") || extractMetaTag(html, "og:title") || (titleMatch?.[1]?.trim() ?? "");
          siteDesc = extractMetaTag(html, "og:description") || extractMetaTag(html, "description");
          themeColor = extractMetaTag(html, "theme-color");
          ogImage = resolveAbsoluteHttps(
            parsedUrl.href,
            extractMetaTag(html, "og:image") || extractMetaTag(html, "twitter:image"),
          );
          logoUrl = resolveAbsoluteHttps(
            parsedUrl.href,
            extractLinkHref(html, "apple-touch-icon|icon"),
          );
          pageText = stripHtmlText(html);
        }
      } else {
        htmlBlocked = resp.status === 403 || resp.status === 429;
      }
    } catch {
      // Fall through cleanly to Sarvam research + worker capture
    }

    // Step 2: Optional real headless Chromium screenshot on private sorika-ai/launch-worker
    let screenshotUrl: string | undefined;
    let screenshotStatus: "chromium" | "og_image" | "none" = "none";
    let screenshotNote = "";
    const cfg = getWorkerConfig();
    if (cfg) {
      try {
        const capResp = await fetch(`${cfg.url}/capture`, {
          method: "POST",
          headers: workerHeaders(cfg),
          body: JSON.stringify({ url: parsedUrl.href, ownerId: user.id }),
          signal: AbortSignal.timeout(35_000),
        });
        if (capResp.ok) {
          const cap = (await capResp.json()) as {
            ok?: boolean;
            blocked?: boolean;
            screenshotUrl?: string | null;
            title?: string | null;
            reason?: string;
          };
          if (cap.ok && cap.screenshotUrl) {
            screenshotUrl = cap.screenshotUrl;
            screenshotStatus = "chromium";
          } else if (cap.blocked) {
            screenshotNote = "Site showed a verification screen, so automated screenshot was skipped. You can upload your own screenshot in Customize.";
          } else if (cap.reason) {
            screenshotNote = cap.reason;
          }
          if (!siteTitle && cap.title && !looksLikeBotWall(cap.title)) {
            siteTitle = cap.title;
          }
        }
      } catch {
        // Non-fatal; fall back to og:image or user upload
      }
    }
    if (!screenshotUrl && ogImage) {
      screenshotUrl = ogImage;
      screenshotStatus = "og_image";
    }

    // Step 3: Sarvam 105B Creative Director picks the strongest hook, scenes, accent colors & VO
    const systemPrompt =
      "You are a senior motion-graphics creative director writing a crisp product launch video spec. Never use em dashes or buzzwords (revolutionary, seamless, cutting-edge, AI-powered). Return strict JSON only.";
    const userPrompt = [
      `Target website: ${parsedUrl.href} (domain: ${domain})`,
      `Fetched title: ${siteTitle || "(not accessible directly)"}`,
      `Fetched description: ${siteDesc || "(not accessible directly)"}`,
      `Theme color hint: ${themeColor || "(none)"}`,
      `Page text excerpt: ${pageText ? pageText.slice(0, 2200) : "(site blocked or empty; use well-known public facts about this brand only if widely known, otherwise keep copy neutral and accurate to the domain)"}`,
      `Template: ${requestedTpl.name} (${requestedTpl.durationSec}s, ${requestedTpl.mood})`,
      `Narration language: ${lang === "hi-IN" ? "natural Hindi/Hinglish" : "crisp plain English"}`,
      `Return strict JSON:`,
      `{"brandName":"short real brand name","tagline":"max 9 words","accentColor":"#RRGGBB","secondaryColor":"#RRGGBB","hookReason":"one short sentence why this opening hook works","scenes":[{"id":"hook","headline":"max 6 words punchy hook","subline":"max 8 words","voLine":"max 14 words"},{"id":"walk","headline":"max 6 words","subline":"max 8 words","voLine":"max 14 words"},{"id":"studio","headline":"max 6 words","subline":"max 8 words","voLine":"max 14 words"},{"id":"end","headline":"max 6 words","subline":"max 8 words","voLine":"max 12 words"}]}`,
      "Rules: pick real brand colors (e.g. crisp dark/white/brand accent, never default neon purple), keep every headline short enough for big display typography, no em dashes, no hype adjectives.",
    ].join("\n");

    let ai: {
      brandName?: string;
      tagline?: string;
      accentColor?: string;
      secondaryColor?: string;
      hookReason?: string;
      scenes?: Array<{ id?: string; headline?: string; subline?: string; voLine?: string }>;
    } | null = null;
    try {
      ai = await callSarvamJson(systemPrompt, userPrompt, { maxTokens: 700, temperature: 0.25 });
    } catch {
      ai = null;
    }

    const cleanBrand = String(ai?.brandName || siteTitle.split(/[|–-]/)[0]?.trim() || capBrand)
      .replace(/—/g, ",")
      .slice(0, 60);
    const cleanAccent =
      ai?.accentColor && SAFE_HEX.test(ai.accentColor)
        ? ai.accentColor
        : SAFE_HEX.test(themeColor)
          ? themeColor
          : requestedTpl.id === "mono-cinema"
            ? "#111827"
            : requestedTpl.accentColor;
    const cleanSecondary =
      ai?.secondaryColor && SAFE_HEX.test(ai.secondaryColor)
        ? ai.secondaryColor
        : requestedTpl.secondaryColor;
    const cleanTagline = String(ai?.tagline || siteDesc || `Explore ${domain}`)
      .replace(/—/g, ",")
      .slice(0, 140);

    const rawScenes =
      Array.isArray(ai?.scenes) && ai.scenes.length >= 2
        ? ai.scenes.slice(0, 4)
        : [
            { id: "hook", headline: `Meet ${cleanBrand}`, subline: cleanTagline.slice(0, 60), voLine: `Introducing ${cleanBrand}.` },
            { id: "walk", headline: "Built for real work", subline: domain, voLine: `${cleanTagline}` },
            { id: "studio", headline: "Clear, fast, focused", subline: "Zero clutter", voLine: `See what ${cleanBrand} helps you ship.` },
            { id: "end", headline: cleanBrand, subline: domain, voLine: `Explore ${domain}.` },
          ];

    const spec: LaunchVideoSpecInput = {
      templateId: requestedTpl.id,
      aspect: "16:9",
      brandName: cleanBrand,
      domain,
      ...(logoUrl ? { logoMarkUrl: logoUrl } : {}),
      accentColor: cleanAccent,
      secondaryColor: cleanSecondary,
      tagline: cleanTagline,
      scenes: rawScenes.map((s, idx) => ({
        id: String(s?.id ?? `scene-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, "") || `scene-${idx + 1}`,
        headline: String(s?.headline ?? cleanBrand).replace(/—/g, ",").slice(0, 100),
        subline: String(s?.subline ?? "").replace(/—/g, ",").slice(0, 140),
        voLine: String(s?.voLine ?? "").replace(/—/g, ",").slice(0, 240),
        ...(screenshotUrl && (idx === 1 || idx === 2 || idx === 3)
          ? { mediaUrl: screenshotUrl, mediaKind: "image" as const }
          : {}),
      })),
      bgmId: requestedTpl.defaultBgmId,
      voice: {
        enabled: requestedTpl.defaultVoiceEnabled,
        model: "bulbul:v4-flash",
        speaker: "ishita_en_stories",
        lang,
      },
    };

    return c.json({
      spec,
      summary: {
        domain,
        htmlFetched: !htmlBlocked && Boolean(pageText || siteTitle),
        htmlBlocked,
        screenshotStatus,
        screenshotUrl: screenshotUrl ?? null,
        screenshotNote:
          screenshotNote ||
          (screenshotStatus === "chromium"
            ? "Captured a live desktop screenshot from the website."
            : screenshotStatus === "og_image"
              ? "Used the website's official preview image."
              : "No screenshot available automatically; upload one in Customize if you want."),
        hookReason: String(ai?.hookReason ?? "").replace(/—/g, ",").slice(0, 220),
      },
    });
  });

  router.post("/draft-script", async (c) => {
    const user = await resolveUserFromAuthHeader(c.req.header("authorization"));
    if (!user) {
      return c.json({ error: { message: "Sign in to draft scripts with Sarvam 105B." } }, 401);
    }
    const body = (await c.req.json().catch(() => null)) as {
      brandName?: string;
      brief?: string;
      templateId?: string;
      lang?: string;
    } | null;
    const brandName = String(body?.brandName ?? "").trim().slice(0, 60);
    const brief = String(body?.brief ?? "").trim().slice(0, 500);
    if (!brandName || !brief) {
      return c.json({ error: { message: "Enter your product name and a short brief." } }, 400);
    }
    const langLabel = body?.lang === "hi-IN" ? "natural Hindi/Hinglish" : "crisp, plain English";
    const systemPrompt =
      "You write tight product launch video scripts without marketing buzzwords or em dashes. Return strict JSON only.";
    const userPrompt = [
      `Product: ${brandName}`,
      `Brief: ${brief}`,
      `Language for voiceover: ${langLabel}`,
      `Return JSON: {"tagline":"max 9 words","scenes":[{"id":"hook","headline":"max 7 words","subline":"max 8 words","voLine":"max 14 words"},{"id":"walk","headline":"...","subline":"...","voLine":"..."},{"id":"studio","headline":"...","subline":"...","voLine":"..."},{"id":"end","headline":"...","subline":"...","voLine":"..."}]}`,
      "Rules: zero hype words (revolutionary, seamless, cutting-edge, AI-powered), zero em dashes, keep every headline punchy and grounded in the brief.",
    ].join("\n");

    let raw: {
      tagline?: string;
      scenes?: Array<{ id?: string; headline?: string; subline?: string; voLine?: string }>;
    } | null = null;
    try {
      raw = await callSarvamJson<{
        tagline?: string;
        scenes?: Array<{ id?: string; headline?: string; subline?: string; voLine?: string }>;
      }>(systemPrompt, userPrompt, { maxTokens: 600, temperature: 0.25 });
    } catch {
      raw = null;
    }
    if (!raw || !Array.isArray(raw.scenes) || raw.scenes.length === 0) {
      return c.json(
        { error: { message: "Could not draft script right now. Edit the scenes manually or retry." } },
        502,
      );
    }
    return c.json({
      tagline: String(raw.tagline ?? "").replace(/—/g, ",").slice(0, 140),
      scenes: raw.scenes.slice(0, 5).map((s, idx) => ({
        id: String(s?.id ?? `scene-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, "") || `scene-${idx + 1}`,
        headline: String(s?.headline ?? "").replace(/—/g, ",").slice(0, 100),
        subline: String(s?.subline ?? "").replace(/—/g, ",").slice(0, 140),
        voLine: String(s?.voLine ?? "").replace(/—/g, ",").slice(0, 240),
      })),
    });
  });

  router.post("/upload-asset", async (c) => {
    const user = await resolveUserFromAuthHeader(c.req.header("authorization"));
    if (!user) {
      return c.json({ error: { message: "Sign in to upload launch video assets." } }, 401);
    }
    const formData = await c.req.formData().catch(() => null);
    const file = formData?.get("file");
    if (!(file instanceof File)) {
      return c.json({ error: { message: "Select an image or video file to upload." } }, 400);
    }
    const mime = (file.type || "").toLowerCase();
    const isImage = /^image\/(png|jpeg|jpg|webp)$/.test(mime);
    const isVideo = /^video\/(mp4|webm|quicktime)$/.test(mime);
    if (!isImage && !isVideo) {
      return c.json({ error: { message: "Only PNG, JPG, WebP, MP4, WebM, or MOV files are supported." } }, 400);
    }
    const maxBytes = isVideo ? 45 * 1024 * 1024 : 15 * 1024 * 1024;
    if (file.size === 0 || file.size > maxBytes) {
      return c.json(
        { error: { message: isVideo ? "Video must be under 45 MB." : "Image must be under 15 MB." } },
        400,
      );
    }

    const safeOwner = user.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) || "user";
    const ext = isVideo ? ".mp4" : mime.includes("png") ? ".png" : mime.includes("webp") ? ".webp" : ".jpg";
    const safeName = `asset_${crypto.randomBytes(6).toString("hex")}${ext}`;
    const tmpPath = path.join(os.tmpdir(), `apricity_lv_${safeName}`);

    try {
      const buf = Buffer.from(await file.arrayBuffer());
      await fs.writeFile(tmpPath, buf);
      let url: string | null = null;
      if (isImage && isImageKitConfigured()) {
        const ik = await uploadFileToImageKit(
          tmpPath,
          safeName,
          `/apricity/launch-assets/${safeOwner}`,
        );
        url = ik?.url ?? null;
      } else if (isCloudinaryConfigured()) {
        url = await uploadFileToCloudinary(
          tmpPath,
          safeName,
          isVideo ? "video" : "image",
          `apricity/launch-assets/${safeOwner}`,
        );
      }
      if (!url) {
        return c.json({ error: { message: "Cloud media storage is not configured on the server." } }, 503);
      }
      return c.json({
        url,
        kind: isVideo ? "video" : "image",
        name: file.name,
        sizeBytes: file.size,
      });
    } catch (err) {
      return c.json(
        { error: { message: err instanceof Error ? err.message : "Upload failed." } },
        500,
      );
    } finally {
      await fs.rm(tmpPath, { force: true }).catch(() => {});
    }
  });

  router.post("/generate", async (c) => {
    const user = await resolveUserFromAuthHeader(c.req.header("authorization"));
    if (!user) {
      return c.json({ error: { message: "Sign in to render a launch video." } }, 401);
    }
    const cfg = getWorkerConfig();
    if (!cfg) {
      return c.json(
        { error: { message: "Launch Video worker is not connected yet. Check server secrets." } },
        503,
      );
    }

    await ensureOwnerHydrated(user.id);
    const activeMine = [...jobsCache.values()].filter(
      (j) => j.ownerId === user.id && (j.status === "queued" || j.status === "running"),
    );
    if (activeMine.length >= MAX_ACTIVE_JOBS_PER_USER) {
      return c.json(
        { error: { message: "You already have 2 renders running. Wait for one to finish." } },
        429,
      );
    }

    const body = await c.req.json().catch(() => null);
    const { spec, error } = validateSpec(body);
    if (!spec || error) {
      return c.json({ error: { message: error || "Invalid render specification." } }, 400);
    }

    const jobId = `lv_${crypto.randomBytes(8).toString("hex")}`;
    const tpl = LAUNCH_TEMPLATES.find((t) => t.id === spec.templateId)!;
    const job: LaunchVideoJob = {
      id: jobId,
      ownerId: user.id,
      title: `${spec.brandName} (${tpl.name})`,
      templateId: spec.templateId,
      aspect: spec.aspect,
      status: "queued",
      progressPct: 2,
      step: "Sending job to render worker...",
      videoUrl: null,
      errorMessage: null,
      spec,
      createdAt: new Date().toISOString(),
    };

    try {
      const resp = await fetch(`${cfg.url}/render`, {
        method: "POST",
        headers: workerHeaders(cfg),
        body: JSON.stringify({
          jobId: job.id,
          ownerId: user.id,
          spec: job.spec,
        }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!resp.ok) {
        const errBody = (await resp.json().catch(() => null)) as { error?: string } | null;
        return c.json(
          { error: { message: errBody?.error || `Render worker rejected job (${resp.status}).` } },
          resp.status === 429 ? 429 : 502,
        );
      }
    } catch (err) {
      return c.json(
        {
          error: {
            message:
              err instanceof Error
                ? `Could not reach render worker: ${err.message}`
                : "Could not reach render worker.",
          },
        },
        502,
      );
    }

    jobsCache.set(job.id, job);
    await upsertStudioJobToSupabase(toSupabaseRow(job));
    return c.json({ job }, 202);
  });

  return router;
}
