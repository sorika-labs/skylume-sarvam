import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { Hono } from "hono";
import { isCloudinaryConfigured, uploadFileToCloudinary } from "../cloudinary.js";
import { callSarvamJson, loadServerEnvFiles } from "../sarvam.js";
import {
  deleteStudioJobFromSupabase,
  listStudioJobsFromSupabase,
  resolveUserFromAuthHeader,
  uploadLocalFileToSupabaseStorage,
  upsertStudioJobToSupabase,
} from "../supabase.js";
import { dubVideoWithSarvam, translateTextSarvam } from "./dubbingEngine.js";
import {
  analyzeFraming,
  downloadYouTubeWindow,
  fetchYouTubeCaptions,
  inspectYouTubeUrl,
  renderCaptionedClip,
  resolveMediaTools,
  transcribeClipWithSarvamWords,
  trimLocalVideo,
  writeAssFile,
  writeSrtFile,
  type FramingMode,
  type FramingPlan,
} from "./mediaEngine.js";
import {
  buildRangeDownloadSpec,
  distributeWordsProportionally,
  formatClock,
  groupWordsIntoCues,
  isYouTubeUrl,
  parseClock,
  type MediaToolsStatus,
  type RangeDownloadSpec,
  type TimedCue,
  type TimedWord,
} from "./pipeline.js";
import {
  CAPTION_TEMPLATES,
  getTemplateById,
  type CaptionTemplate,
  type CaptionTemplateId,
} from "./templates.js";

/**
 * Content Studio Hono Router (Zero extra npm dependencies!)
 * Mounted natively on @apricity/server under /api/content-studio/*.
 */

export type PipelineStageStatus =
  | "queued"
  | "running"
  | "completed"
  | "ready"
  | "engine_pending"
  | "failed";

export interface PipelineStage {
  id: string;
  label: string;
  detail: string;
  status: PipelineStageStatus;
}

export interface PipelineLogEntry {
  ts: string;
  message: string;
}

export interface ContentProject {
  id: string;
  title: string;
  jobStatus: "running" | "completed" | "failed";
  progressPct: number;
  currentStepLabel: string;
  errorMessage: string | null;
  startedAt: string;
  completedAt: string | null;
  logs: PipelineLogEntry[];
  sourceUrl: string;
  sourceType: "youtube" | "upload";
  uploadedFilename?: string;
  uploadedSizeBytes?: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  startLabel: string;
  endLabel: string;
  clipCount: number;
  targetLanguage: string;
  aspectRatio: "9:16" | "16:9" | "1:1";
  framingMode: FramingMode;
  resolvedFraming?: FramingPlan["resolvedMode"];
  captionSource: "youtube_captions" | "local_asr";
  templateId: CaptionTemplateId;
  template: CaptionTemplate;
  captionsEnabled: boolean;
  dubbingEnabled: boolean;
  speakerGender?: "auto" | "male" | "female";
  instructions: string;
  rangeSpec: RangeDownloadSpec | null;
  tools: MediaToolsStatus;
  stages: PipelineStage[];
  cues: TimedCue[];
  hookIdeas: string[];
  rawTranscriptCount: number;
  mediaUrl: string | null;
  srtUrl: string | null;
  ownerId?: string | null;
  createdAt: string;
}

const MAX_WINDOW_SECONDS = 300;
const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;
const dataRoot =
  process.env["APRICITY_CONTENT_STUDIO_DIR"]?.trim() ||
  path.resolve(process.cwd(), "uploads");
const uploadsDir = path.join(dataRoot, "content-studio");
const projectsDir = path.join(dataRoot, "content-studio-projects");
const indexFile = path.join(projectsDir, "index.json");
fs.mkdirSync(uploadsDir, { recursive: true });
fs.mkdirSync(projectsDir, { recursive: true });

function loadPersistedProjects(): ContentProject[] {
  try {
    if (!fs.existsSync(indexFile)) return [];
    const parsed = JSON.parse(fs.readFileSync(indexFile, "utf8")) as ContentProject[];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((p) =>
      p.jobStatus === "running"
        ? {
            ...p,
            jobStatus: "failed",
            currentStepLabel: "Interrupted by server restart",
            errorMessage: "Server restarted while this pipeline was running.",
          }
        : p,
    );
  } catch {
    return [];
  }
}

const projects: ContentProject[] = loadPersistedProjects();

function toSupabaseStudioRow(p: ContentProject) {
  return {
    id: p.id,
    owner_id: p.ownerId ?? null,
    title: p.title,
    source_kind: p.sourceType === "youtube" ? ("youtube" as const) : ("upload" as const),
    source_url: p.sourceUrl ?? null,
    start_label: p.startLabel || "00:00",
    end_label: p.endLabel || "00:30",
    template_id: p.templateId || p.template.id,
    caption_language: p.targetLanguage,
    dub_enabled: p.dubbingEnabled,
    dub_language: p.dubbingEnabled ? p.targetLanguage : null,
    dub_method: null,
    status: p.jobStatus,
    progress_pct: p.progressPct,
    video_url: p.mediaUrl,
    srt_url: p.srtUrl,
    error_message: p.errorMessage ?? null,
    cues: Array.isArray(p.cues) ? p.cues : [],
    created_at: p.createdAt,
  };
}

function hydrateProjectFromSupabaseRow(
  row: NonNullable<Awaited<ReturnType<typeof listStudioJobsFromSupabase>>>[number],
): ContentProject {
  const template = getTemplateById(row.template_id as CaptionTemplateId);
  const startLabel = row.start_label || "00:00";
  const endLabel = row.end_label || "00:30";
  const startSec = parseClock(startLabel) ?? 0;
  const endSec = parseClock(endLabel) ?? 30;
  const createdAt = row.created_at ?? new Date().toISOString();
  return {
    id: row.id,
    title: row.title,
    sourceType: row.source_kind === "youtube" ? "youtube" : "upload",
    sourceUrl: row.source_url ?? "",
    startLabel,
    endLabel,
    startSec,
    endSec,
    durationSec: Math.max(1, endSec - startSec),
    clipCount: 1,
    aspectRatio: "9:16",
    framingMode: "auto",
    captionSource: row.source_kind === "youtube" ? "youtube_captions" : "local_asr",
    targetLanguage: row.caption_language || "en-IN",
    templateId: template.id,
    template,
    captionsEnabled: true,
    dubbingEnabled: Boolean(row.dub_enabled),
    instructions: "",
    rangeSpec: null,
    tools: getPublicTools(),
    jobStatus: row.status === "running" || row.status === "queued" ? "failed" : row.status,
    progressPct: row.progress_pct ?? (row.status === "completed" ? 100 : 0),
    currentStepLabel:
      row.status === "completed"
        ? "Ready — restored from Supabase"
        : row.error_message || "Restored from Supabase",
    errorMessage: row.error_message ?? null,
    startedAt: createdAt,
    completedAt: row.status === "completed" ? createdAt : null,
    logs: [],
    stages: [],
    cues: Array.isArray(row.cues) ? (row.cues as TimedCue[]) : [],
    hookIdeas: [],
    rawTranscriptCount: Array.isArray(row.cues) ? row.cues.length : 0,
    mediaUrl: row.video_url ?? null,
    srtUrl: row.srt_url ?? null,
    ownerId: row.owner_id ?? null,
    createdAt,
  };
}

const hydratedOwners = new Set<string>();

async function ensureHydratedFromSupabase(ownerId?: string | null): Promise<void> {
  const key = ownerId ?? "__anon__";
  if (hydratedOwners.has(key)) return;
  const rows = await listStudioJobsFromSupabase(ownerId ?? null);
  if (rows === null) return;
  hydratedOwners.add(key);
  if (rows.length === 0) return;
  const existingIds = new Set(projects.map((p) => p.id));
  for (const row of rows) {
    if (row.template_id?.startsWith("launch:")) continue;
    if (!existingIds.has(row.id)) {
      projects.push(hydrateProjectFromSupabaseRow(row));
    }
  }
  projects.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
}

function saveIndex(): void {
  try {
    fs.writeFileSync(indexFile, JSON.stringify(projects.slice(0, 30), null, 2), "utf8");
  } catch {
    // non-fatal
  }
  // Mirror latest active/completed projects to Supabase so restarts never lose history.
  const latest = projects[0];
  if (latest) {
    void upsertStudioJobToSupabase(toSupabaseStudioRow(latest));
  }
}

function addLog(project: ContentProject, message: string): void {
  project.logs.push({ ts: new Date().toLocaleTimeString(), message });
  if (project.logs.length > 30) {
    project.logs.shift();
  }
}

function updateStage(
  project: ContentProject,
  id: string,
  patch: Partial<Pick<PipelineStage, "status" | "detail" | "label">>,
): void {
  const stage = project.stages.find((s) => s.id === id);
  if (stage) {
    Object.assign(stage, patch);
  }
}

const METADATA_ENRICH_PROMPT = `You are an editorial assistant for Content Studio.
You are given ALREADY-SYNCED spoken caption lines with exact timestamps.
DO NOT rewrite the captions and DO NOT invent timestamps.
Return ONLY:
1. "title": short clean 3-6 word title
2. "hookIdeas": 2-3 clean clip/hook angles
3. "emphasis": array of objects { "index": number, "word": string } picking the single strongest 1-word or 2-word phrase verbatim from that caption line.

Respond ONLY with valid JSON (no markdown fences, no extra prose):
{
  "title": "short clean title",
  "hookIdeas": ["clean angle 1", "clean angle 2"],
  "emphasis": [{ "index": 0, "word": "exact word" }]
}`;

const HINGLISH_PROMPT = `Convert each caption line into natural, clean Roman Hinglish (Hindi words spelled casually in English/Latin letters, keeping real English words as English).
Do NOT output any Devanagari characters. Keep each line concise and preserve the exact same number of lines.
Respond ONLY with valid JSON:
{
  "lines": ["roman hinglish line 0", "roman hinglish line 1"]
}`;

function languageMatches(detectedCode: string | null, targetLanguage: string): boolean {
  if (!detectedCode) return true;
  const code = detectedCode.toLowerCase();
  const target = targetLanguage.toLowerCase();
  if (target === "english" && code.startsWith("en")) return true;
  if (target === "hindi" && code.startsWith("hi")) return true;
  if (target === "hinglish") return false;
  if (target === "tamil" && code.startsWith("ta")) return true;
  if (target === "telugu" && code.startsWith("te")) return true;
  if (target === "bengali" && code.startsWith("bn")) return true;
  if (target === "marathi" && code.startsWith("mr")) return true;
  if (target === "kannada" && code.startsWith("kn")) return true;
  return false;
}

function getPublicTools(resolved = resolveMediaTools()): MediaToolsStatus {
  return {
    ffmpeg: resolved.ffmpeg,
    ffprobe: resolved.ffprobe,
    ytdlp: resolved.ytdlp,
  };
}

async function runPipelineJob(
  project: ContentProject,
  manualTranscript: string,
): Promise<void> {
  loadServerEnvFiles();
  const resolvedTools = resolveMediaTools();
  const workDir = path.join(projectsDir, project.id);
  fs.mkdirSync(workDir, { recursive: true });
  const clipPath = path.join(workDir, "clip.mp4");
  const renderedPath = path.join(workDir, "rendered.mp4");
  const srtPath = path.join(workDir, "captions.srt");
  const assPath = path.join(workDir, "captions.ass");

  try {
    // Stage 1: Partial window download / local trim
    project.progressPct = 15;
    project.currentStepLabel =
      project.sourceType === "youtube"
        ? `Downloading only ${project.startLabel}–${project.endLabel} from YouTube...`
        : `Trimming local video to ${project.startLabel}–${project.endLabel}...`;
    updateStage(project, "ingest", { status: "running" });
    addLog(project, project.currentStepLabel);
    saveIndex();

    if (project.sourceType === "youtube") {
      if (resolvedTools.ytdlp && resolvedTools.ffmpeg) {
        try {
          await downloadYouTubeWindow(
            resolvedTools,
            project.sourceUrl,
            clipPath,
            project.startLabel,
            project.endLabel,
          );
          const sizeMb = (fs.statSync(clipPath).size / (1024 * 1024)).toFixed(1);
          updateStage(project, "ingest", {
            status: "completed",
            detail: `Downloaded ONLY ${project.startLabel}–${project.endLabel} (${sizeMb} MB, 720p max).`,
          });
          addLog(project, `Partial window downloaded (${sizeMb} MB).`);
        } catch (err) {
          const msg = err instanceof Error ? err.message.slice(0, 220) : "Partial download failed";
          updateStage(project, "ingest", { status: "failed", detail: msg });
          addLog(project, `Partial download issue: ${msg}`);
        }
      } else {
        updateStage(project, "ingest", {
          status: "engine_pending",
          detail: "yt-dlp or ffmpeg not detected.",
        });
      }
    } else if (project.uploadedFilename) {
      const srcPath = path.join(uploadsDir, project.uploadedFilename);
      if (fs.existsSync(srcPath) && resolvedTools.ffmpeg) {
        try {
          console.info("[content-studio] trim start", { id: project.id, startSec: project.startSec, endSec: project.endSec });
          await trimLocalVideo(resolvedTools, srcPath, clipPath, project.startSec, project.endSec);
          const sizeMb = (fs.statSync(clipPath).size / (1024 * 1024)).toFixed(1);
          console.info("[content-studio] trim done", { id: project.id, sizeMb });
          updateStage(project, "ingest", {
            status: "completed",
            detail: `Trimmed local video to ${project.startLabel}–${project.endLabel} (${sizeMb} MB).`,
          });
          addLog(project, `Trimmed local segment (${sizeMb} MB).`);
        } catch (err) {
          const msg = err instanceof Error ? err.message.slice(0, 220) : "Local trim failed";
          console.warn("[content-studio] trim failed", { id: project.id, msg });
          updateStage(project, "ingest", { status: "failed", detail: msg });
          addLog(project, `Local trim issue: ${msg}`);
        }
      } else {
        updateStage(project, "ingest", {
          status: "failed",
          detail: "Uploaded file or ffmpeg missing.",
        });
      }
    }

    // Stage 2: Prefer YouTube captions when available; otherwise exact word-level Sarvam saaras:v4 ASR
    project.progressPct = 42;
    project.currentStepLabel = manualTranscript
      ? "Timing provided transcript snippet..."
      : project.sourceType === "youtube"
        ? "Checking YouTube captions for selected window..."
        : "Aligning exact word-by-word timestamps with Sarvam saaras:v4...";
    updateStage(project, "transcript", { status: "running" });
    addLog(project, project.currentStepLabel);
    saveIndex();

    let alignedWords: TimedWord[] = [];
    let detectedLang: string | null = null;
    let transcriptCount = 0;
    const hasSarvamKey = Boolean(process.env["SARVAM_API_KEY"]?.trim());

    if (manualTranscript) {
      alignedWords = distributeWordsProportionally(manualTranscript, 0, project.durationSec);
      transcriptCount = alignedWords.length;
      updateStage(project, "transcript", {
        status: "completed",
        detail: `Timed ${alignedWords.length} word(s) proportionally across ${project.durationSec}s.`,
      });
      addLog(project, `Loaded manual transcript (${alignedWords.length} words).`);
    } else if (project.sourceType === "youtube" && resolvedTools.ytdlp) {
      const prefLang =
        project.targetLanguage.toLowerCase().includes("hindi") ||
        project.targetLanguage.toLowerCase().includes("hinglish")
          ? "hi"
          : "en";
      const ytCues = await fetchYouTubeCaptions(
        resolvedTools,
        project.sourceUrl,
        workDir,
        project.startSec,
        project.endSec,
        prefLang,
      );
      if (ytCues.length > 0) {
        for (const c of ytCues) {
          alignedWords.push(...distributeWordsProportionally(c.text, c.startSec, c.endSec));
        }
        transcriptCount = ytCues.length;
        updateStage(project, "transcript", {
          status: "completed",
          detail: `Using ${ytCues.length} YouTube caption line(s) (shifted to 00:00).`,
        });
        addLog(project, `Using ${ytCues.length} YouTube caption line(s) for this window.`);
      } else if (fs.existsSync(clipPath) && hasSarvamKey) {
        project.currentStepLabel =
          "YouTube captions unavailable — syncing exact words with Sarvam saaras:v4...";
        addLog(project, project.currentStepLabel);
        saveIndex();
        const asrMode =
          project.targetLanguage.toLowerCase() === "hinglish" ? "translit" : "transcribe";
        const asr = await transcribeClipWithSarvamWords(resolvedTools, clipPath, workDir, asrMode);
        detectedLang = asr.languageCode;
        if (asr.words.length > 0) {
          alignedWords = asr.words;
          transcriptCount = asr.words.length;
          updateStage(project, "transcript", {
            status: "completed",
            detail: `YouTube captions unavailable — synced ${asr.words.length} exact word(s) via Sarvam saaras:v4${detectedLang ? ` (${detectedLang})` : ""}.`,
          });
          addLog(project, `Word-level Sarvam ASR fallback complete (${asr.words.length} words).`);
        } else {
          updateStage(project, "transcript", {
            status: "ready",
            detail: "No captions or speech detected in this window.",
          });
        }
      } else {
        updateStage(project, "transcript", {
          status: "ready",
          detail: "No YouTube captions available (or rate-limited by YouTube).",
        });
      }
    } else if (fs.existsSync(clipPath) && hasSarvamKey) {
      const asrMode =
        project.targetLanguage.toLowerCase() === "hinglish" ? "translit" : "transcribe";
      const asr = await transcribeClipWithSarvamWords(resolvedTools, clipPath, workDir, asrMode);
      detectedLang = asr.languageCode;
      if (asr.words.length > 0) {
        alignedWords = asr.words;
        transcriptCount = asr.words.length;
        updateStage(project, "transcript", {
          status: "completed",
          detail: `Synced ${asr.words.length} exact word timestamp(s) via Sarvam saaras:v4${detectedLang ? ` (${detectedLang})` : ""}.`,
        });
        addLog(project, `Word-level sync complete (${asr.words.length} words, exact timestamps).`);
      } else {
        updateStage(project, "transcript", {
          status: "ready",
          detail: "No speech detected in trimmed audio.",
        });
      }
    }
    project.rawTranscriptCount = transcriptCount;

    // Stage 3: Group exact spoken words into calm 3-5 word lines
    project.progressPct = 68;
    project.currentStepLabel = `Applying ${project.template.name} soft word animation...`;
    updateStage(project, "template", { status: "running" });
    addLog(project, project.currentStepLabel);
    saveIndex();

    const maxWords = Math.min(5, Math.max(3, project.template.maxWordsPerLine || 4));
    let cues = groupWordsIntoCues(alignedWords, maxWords);

    const isHinglish = project.targetLanguage.toLowerCase() === "hinglish";
    const hasDevanagariCues = cues.some((c) => /[\u0900-\u097F]/.test(c.text));

    if (
      hasSarvamKey &&
      isHinglish &&
      cues.length > 0 &&
      (hasDevanagariCues || detectedLang?.toLowerCase().startsWith("en"))
    ) {
      try {
        const hl = await callSarvamJson<{ lines?: string[] }>(
          HINGLISH_PROMPT,
          JSON.stringify({ lines: cues.map((c) => c.text) }),
        );
        if (Array.isArray(hl?.lines) && hl.lines.length === cues.length) {
          cues = cues.map((cue, idx) => {
            const line = String(hl.lines?.[idx] ?? "").trim() || cue.text;
            return {
              ...cue,
              text: line,
              words: distributeWordsProportionally(line, cue.startSec, cue.endSec),
            };
          });
          addLog(project, `Adapted ${cues.length} cue(s) to Roman Hinglish.`);
        }
      } catch (err) {
        addLog(
          project,
          `Hinglish pass skipped: ${err instanceof Error ? err.message.slice(0, 120) : "error"}`,
        );
      }
    } else if (hasSarvamKey) {
      const needsTranslation =
        cues.length > 0 &&
        project.targetLanguage.trim() !== "" &&
        (project.dubbingEnabled ||
          (detectedLang !== null && !languageMatches(detectedLang, project.targetLanguage)));
      if (needsTranslation && !languageMatches(detectedLang, project.targetLanguage)) {
        // Group tiny caption cues into complete sentences BEFORE translating so grammar & meaning stay intact.
        const sentenceGroups: Array<{ text: string; startSec: number; endSec: number }> = [];
        for (const cue of cues) {
          const t = cue.text.trim();
          if (!t) continue;
          const prev = sentenceGroups[sentenceGroups.length - 1];
          const gap = prev ? cue.startSec - prev.endSec : 0;
          const prevWords = prev ? prev.text.split(/\s+/).filter(Boolean).length : 0;
          const curWords = t.split(/\s+/).filter(Boolean).length;
          const prevEnded = prev ? /[.?!।]$/.test(prev.text) : true;
          if (
            prev &&
            !prevEnded &&
            gap < 0.7 &&
            prevWords + curWords <= 18 &&
            prev.text.length + t.length <= 280
          ) {
            prev.text = `${prev.text} ${t}`.replace(/\s+/g, " ").trim();
            prev.endSec = Math.max(prev.endSec, cue.endSec);
          } else {
            sentenceGroups.push({ text: t, startSec: cue.startSec, endSec: cue.endSec });
          }
        }

        const translatedSentences: string[] = [];
        for (const grp of sentenceGroups) {
          translatedSentences.push(
            (await translateTextSarvam(grp.text, project.targetLanguage, detectedLang ?? "auto")).trim() ||
              grp.text,
          );
        }

        // Lock consistent grammatical gender across ALL sentences (fixes "tha" vs "thi" flipping mid-clip!).
        let finalSentences = translatedSentences;
        const genderPref = project.speakerGender ?? "auto";
        if (translatedSentences.length > 0 && hasSarvamKey) {
          const genderRule =
            genderPref === "male"
              ? "The speaker is MALE. Use strictly masculine first-person grammar (e.g., Hindi: 'raha tha', 'karta hoon', 'mera', 'gaya') in EVERY sentence."
              : genderPref === "female"
                ? "The speaker is FEMALE. Use strictly feminine first-person grammar (e.g., Hindi: 'rahi thi', 'karti hoon', 'meri', 'gayi') in EVERY sentence."
                : "Infer the single most likely speaker gender from the whole transcript (default to masculine when ambiguous in Hindi/Marathi/Punjabi) and keep it 100% CONSISTENT across EVERY sentence — NEVER switch between 'tha'/'thi' or 'raha'/'rahi' mid-clip.";
          try {
            const polished = await callSarvamJson<{ lines?: string[] }>(
              `You are a native ${project.targetLanguage} copy editor polishing spoken video subtitles and voiceover. ` +
                `${genderRule} Keep meaning accurate, natural, and concise for speaking aloud. ` +
                `Return ONLY JSON: { "lines": ["...", ...] } with the EXACT same array length (${translatedSentences.length}).`,
              JSON.stringify({ lines: translatedSentences }),
            );
            if (
              Array.isArray(polished?.lines) &&
              polished.lines.length === translatedSentences.length
            ) {
              finalSentences = polished.lines.map(
                (l, i) => String(l ?? "").trim() || translatedSentences[i]!,
              );
              addLog(project, `Locked consistent grammatical gender (${genderPref}) via Sarvam 105B.`);
            }
          } catch {
            // keep Mayura sentence translations cleanly if polish call times out
          }
        }

        const rebuiltCues: TimedCue[] = [];
        let cSeq = 1;
        for (let gIdx = 0; gIdx < sentenceGroups.length; gIdx++) {
          const grp = sentenceGroups[gIdx]!;
          const translated = finalSentences[gIdx] ?? grp.text;
          const words = translated.split(/\s+/).filter(Boolean);
          const span = Math.max(0.4, grp.endSec - grp.startSec);
          for (let wIdx = 0; wIdx < words.length; wIdx += maxWords) {
            const slice = words.slice(wIdx, wIdx + maxWords);
            const cStart = grp.startSec + (wIdx / Math.max(1, words.length)) * span;
            const cEnd = grp.startSec + (Math.min(words.length, wIdx + maxWords) / Math.max(1, words.length)) * span;
            const chunkText = slice.join(" ");
            rebuiltCues.push({
              id: `cue_${cSeq++}`,
              startSec: Number(cStart.toFixed(2)),
              endSec: Number(cEnd.toFixed(2)),
              startLabel: formatClock(cStart),
              endLabel: formatClock(cEnd),
              text: chunkText,
              emphasis: "",
              overlayType: "caption",
              note: `Translated from ${detectedLang ?? "source"} to ${project.targetLanguage}`,
              words: distributeWordsProportionally(chunkText, cStart, cEnd),
            });
          }
        }
        if (rebuiltCues.length > 0) {
          cues = rebuiltCues;
        }
        addLog(
          project,
          `Translated ${sentenceGroups.length} full sentence(s) (${cues.length} cues) via Sarvam Mayura to ${project.targetLanguage}.`,
        );
      }
    }

    if (hasSarvamKey && cues.length > 0) {
      try {
        const enrich = await callSarvamJson<{
          title?: string;
          hookIdeas?: string[];
          emphasis?: Array<{ index?: number; word?: string }>;
        }>(
          METADATA_ENRICH_PROMPT,
          JSON.stringify({
            lines: cues.slice(0, 40).map((c, index) => ({ index, text: c.text })),
          }),
        );
        if (
          project.title.startsWith("Pipeline ") &&
          typeof enrich?.title === "string" &&
          enrich.title.trim()
        ) {
          project.title = enrich.title.trim();
        }
        project.hookIdeas = Array.isArray(enrich?.hookIdeas)
          ? enrich.hookIdeas.filter((h): h is string => typeof h === "string")
          : [];
        if (Array.isArray(enrich?.emphasis)) {
          for (const item of enrich.emphasis) {
            const idx = Number(item?.index);
            const word = typeof item?.word === "string" ? item.word.trim() : "";
            if (
              Number.isInteger(idx) &&
              idx >= 0 &&
              idx < cues.length &&
              word &&
              cues[idx].text.toLowerCase().includes(word.toLowerCase())
            ) {
              cues[idx].emphasis = word;
            }
          }
        }
      } catch (err) {
        addLog(
          project,
          `Metadata enrichment skipped: ${err instanceof Error ? err.message.slice(0, 100) : "error"}`,
        );
      }
    }

    project.cues = cues;
    if (project.cues.length > 0) {
      writeSrtFile(project.cues, srtPath);
      project.srtUrl = `/api/content-studio/media/${project.id}/captions.srt`;
    }

    updateStage(project, "template", {
      status: cues.length > 0 ? "completed" : "ready",
      detail:
        cues.length > 0
          ? `Locked ${cues.length} word-synced cue(s) with ${project.template.name}.`
          : "No caption cues generated for this clip.",
    });

    // Stage 4: Optional Sarvam Bulbul TTS Dubbing
    let videoInputForRender = clipPath;
    if (project.dubbingEnabled && fs.existsSync(clipPath) && cues.length > 0) {
      project.progressPct = 78;
      project.currentStepLabel = `Dubbing ${project.targetLanguage} voiceover...`;
      updateStage(project, "dub", { status: "running" });
      addLog(project, project.currentStepLabel);
      saveIndex();

      const dubbedPath = path.join(workDir, "dubbed.mp4");
      try {
        const dubRes = await dubVideoWithSarvam(
          resolvedTools,
          clipPath,
          cues,
          project.targetLanguage,
          workDir,
          dubbedPath,
          detectedLang ?? "en-IN",
          Math.min(5, Math.max(3, project.template.maxWordsPerLine || 4)),
          project.speakerGender ?? "auto",
        );
        if (dubRes.ok) {
          videoInputForRender = dubbedPath;
          if (Array.isArray(dubRes.syncedCues) && dubRes.syncedCues.length > 0) {
            project.cues = dubRes.syncedCues;
            writeSrtFile(project.cues, srtPath);
            project.srtUrl = `/api/content-studio/media/${project.id}/captions.srt`;
          }
          updateStage(project, "dub", {
            status: "completed",
            detail: dubRes.note ?? `Dubbed ${dubRes.segmentsDubbed} segment(s).`,
          });
          addLog(project, `[${dubRes.method}] ${dubRes.note ?? "Dubbing complete."}`);
        } else {
          updateStage(project, "dub", {
            status: "failed",
            detail: dubRes.note ?? "TTS returned no audio segments; keeping original audio.",
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message.slice(0, 160) : "Dubbing failed";
        updateStage(project, "dub", { status: "failed", detail: msg });
        addLog(project, `Dubbing error: ${msg}`);
      }
    }

    // Stage 5: Smart Face-Track / Podcast Split Framing + Caption Burn-In
    project.progressPct = 88;
    project.currentStepLabel =
      project.aspectRatio === "9:16" && project.framingMode !== "center"
        ? `Analyzing framing (${project.framingMode}) & rendering ${project.aspectRatio} MP4...`
        : `Rendering ${project.aspectRatio} preview clip (720p fast)...`;
    updateStage(project, "render", { status: "running" });
    addLog(project, project.currentStepLabel);
    saveIndex();

    if (fs.existsSync(videoInputForRender) && resolvedTools.ffmpeg) {
      let framingPlan: FramingPlan | undefined;
      if (project.aspectRatio === "9:16") {
        framingPlan = await analyzeFraming(videoInputForRender, project.framingMode);
        project.resolvedFraming = framingPlan.resolvedMode;
        addLog(
          project,
          `Framing resolved: ${framingPlan.resolvedMode} (faces detected: ${framingPlan.faceCount}).`,
        );
      }

      if (project.captionsEnabled && project.cues.length > 0) {
        try {
          writeAssFile(project.cues, project.template, project.aspectRatio, assPath);
          await renderCaptionedClip(
            resolvedTools,
            videoInputForRender,
            assPath,
            renderedPath,
            project.aspectRatio,
            framingPlan,
            project.template.id,
          );
          const outMb = (fs.statSync(renderedPath).size / (1024 * 1024)).toFixed(1);
          project.mediaUrl = `/api/content-studio/media/${project.id}/rendered.mp4`;
          updateStage(project, "render", {
            status: "completed",
            detail: `Rendered ${project.aspectRatio} MP4 (${outMb} MB) · ${project.resolvedFraming ?? "center"} framing · ${project.template.name}.`,
          });
          addLog(project, `Rendered captioned preview (${outMb} MB).`);
        } catch (err) {
          const rawMsg = err instanceof Error ? err.message : "Burn-in failed";
          const shortMsg = /ETIMEDOUT|killed/i.test(rawMsg)
            ? "ffmpeg timed out while rendering captions (high CPU load)"
            : rawMsg.slice(0, 180);
          project.mediaUrl = `/api/content-studio/media/${project.id}/clip.mp4`;
          updateStage(project, "render", {
            status: "failed",
            detail: `Caption burn-in failed (${shortMsg}); serving raw source clip.`,
          });
          addLog(project, `Caption burn-in failed: ${shortMsg}`);
        }
      } else {
        try {
          await renderCaptionedClip(
            resolvedTools,
            videoInputForRender,
            path.join(workDir, "_none.ass"),
            renderedPath,
            project.aspectRatio,
            framingPlan,
            project.template.id,
          );
          project.mediaUrl = `/api/content-studio/media/${project.id}/rendered.mp4`;
        } catch {
          project.mediaUrl = `/api/content-studio/media/${project.id}/clip.mp4`;
        }
        updateStage(project, "render", {
          status: "completed",
          detail: `Trimmed window clip ready (${project.resolvedFraming ?? "center"} framing).`,
        });
      }
    } else {
      updateStage(project, "render", {
        status: "ready",
        detail: "Interactive template preview ready (no video file was downloaded).",
      });
    }

    // Stage 6: Persist final assets to Cloudinary primary, Supabase Storage fallback.
    const ownerFolder = project.ownerId
      ? project.ownerId.replace(/[^a-zA-Z0-9_-]/g, "")
      : "guest";
    const cldFolder = `apricity/users/${ownerFolder}/videos/${project.id}`;
    const sbPrefix = `${ownerFolder}/${project.id}`;
    const finalVideoFile = fs.existsSync(renderedPath)
      ? renderedPath
      : fs.existsSync(clipPath)
        ? clipPath
        : null;
    let videoUploadedToCloud = false;
    if (finalVideoFile) {
      if (isCloudinaryConfigured()) {
        addLog(project, "Uploading output video to Cloudinary...");
        const cldUrl = await uploadFileToCloudinary(
          finalVideoFile,
          `${project.id}_${path.basename(finalVideoFile)}`,
          "video",
          cldFolder,
        );
        if (cldUrl) {
          project.mediaUrl = cldUrl;
          videoUploadedToCloud = true;
          addLog(project, "Video saved on Cloudinary.");
        } else {
          addLog(project, "Cloudinary upload failed; trying Supabase Storage fallback...");
        }
      }
      if (!videoUploadedToCloud) {
        const sbUrl = await uploadLocalFileToSupabaseStorage(
          finalVideoFile,
          `${sbPrefix}_${path.basename(finalVideoFile)}`,
          "video/mp4",
          "content-studio",
        );
        if (sbUrl) {
          project.mediaUrl = sbUrl;
          videoUploadedToCloud = true;
          addLog(project, "Video saved on Supabase Storage fallback.");
        } else {
          addLog(project, "Cloud upload unavailable; keeping temporary local stream.");
        }
      }
    }
    if (fs.existsSync(srtPath)) {
      let srtUploaded = false;
      if (isCloudinaryConfigured()) {
        const cldSrt = await uploadFileToCloudinary(
          srtPath,
          `${project.id}_captions.srt`,
          "raw",
          cldFolder,
        );
        if (cldSrt) {
          project.srtUrl = cldSrt;
          srtUploaded = true;
        }
      }
      if (!srtUploaded) {
        const sbSrt = await uploadLocalFileToSupabaseStorage(
          srtPath,
          `${sbPrefix}_captions.srt`,
          "text/plain; charset=utf-8",
          "content-studio",
        );
        if (sbSrt) {
          project.srtUrl = sbSrt;
        }
      }
    }
    if (videoUploadedToCloud) {
      try {
        fs.rmSync(workDir, { recursive: true, force: true });
        addLog(project, "Cleaned up temporary server files.");
      } catch {
        // ignore cleanup error
      }
    }

    // Always remove intermediate temp chunks & source uploads right after processing
    for (const tempSub of ["asr_chunks", "dub", "captions.ass", "_none.ass"]) {
      try {
        fs.rmSync(path.join(workDir, tempSub), { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
    if (project.uploadedFilename) {
      try {
        fs.rmSync(path.join(uploadsDir, path.basename(project.uploadedFilename)), { force: true });
      } catch {
        // ignore
      }
    }

    project.progressPct = 100;
    project.jobStatus = "completed";
    project.currentStepLabel = "Ready — output clip & cues generated";
    project.completedAt = new Date().toISOString();
    addLog(project, "Pipeline completed.");
    saveIndex();
  } catch (err) {
    const message = err instanceof Error ? err.message : "Pipeline failed";
    project.jobStatus = "failed";
    project.errorMessage = message;
    project.currentStepLabel = "Pipeline failed";
    project.completedAt = new Date().toISOString();
    addLog(project, `Error: ${message}`);
    saveIndex();
  }
}

export function mountContentStudioRoutes(app: Hono): void {
  const cs = new Hono();

  cs.get("/health", (c) =>
    c.json({
      ok: true,
      module: "content-studio",
      projectCount: projects.length,
      tools: getPublicTools(),
    }),
  );

  cs.get("/templates", (c) => c.json({ templates: CAPTION_TEMPLATES }));

  const DEMO_CLIPS: Record<
    string,
    {
      id: string;
      label: string;
      description: string;
      url: string;
      defaultLanguage: string;
      defaultTemplateId: CaptionTemplateId;
      durationSec: number;
    }
  > = {
    demo_captioned_output: {
      id: "demo_captioned_output",
      label: "Captioned 9:16",
      description: "Pre-rendered vertical clip with animated Serif Glow captions.",
      url: "https://res.cloudinary.com/pagdupbf/video/upload/v1798542300/apricity/demos/demo_captioned_output.mp4",
      defaultLanguage: "Hindi",
      defaultTemplateId: "raj_serif_glow",
      durationSec: 30,
    },
    demo_dubbed_sample: {
      id: "demo_dubbed_sample",
      label: "Raw to Hindi Edited",
      description: "Sample raw clip edited with Hindi animated captions.",
      url: "https://res.cloudinary.com/pagdupbf/video/upload/v1798542304/apricity/demos/demo_dubbed_sample.mp4",
      defaultLanguage: "Hindi",
      defaultTemplateId: "raj_serif_glow",
      durationSec: 30,
    },
  };

  cs.get("/demos", (c) => c.json({ demos: Object.values(DEMO_CLIPS) }));

  cs.post("/inspect-url", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { url?: unknown };
    const url = typeof body.url === "string" ? body.url.trim() : "";
    if (!url || !isYouTubeUrl(url)) {
      return c.json({ error: { message: "Enter a valid YouTube URL." } }, 400);
    }
    try {
      const tools = resolveMediaTools();
      const meta = await inspectYouTubeUrl(tools, url);
      return c.json(meta);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to inspect YouTube URL";
      return c.json({ error: { message } }, 502);
    }
  });

  cs.post("/upload", async (c) => {
    const body = await c.req.parseBody();
    const rawFile = body["file"];
    if (!(rawFile instanceof File)) {
      return c.json({ error: { message: "No media file provided." } }, 400);
    }
    if (rawFile.size > MAX_UPLOAD_BYTES) {
      return c.json({ error: { message: "File exceeds 500 MB upload limit." } }, 413);
    }
    const ext = path.extname(rawFile.name).replace(/[^.a-zA-Z0-9]/g, "") || ".mp4";
    const filename = `${Date.now()}_${crypto.randomUUID().slice(0, 8)}${ext}`;
    const dest = path.join(uploadsDir, filename);
    const buffer = Buffer.from(await rawFile.arrayBuffer());
    fs.writeFileSync(dest, buffer);
    return c.json(
      {
        uploadedFilename: filename,
        originalName: rawFile.name,
        sizeBytes: rawFile.size,
      },
      201,
    );
  });

  cs.get("/projects", async (c) => {
    const user = await resolveUserFromAuthHeader(c.req.header("authorization"));
    if (!user) {
      return c.json({ projects: [] });
    }
    await ensureHydratedFromSupabase(user.id);
    const visible = projects.filter((p) => p.ownerId === user.id);
    return c.json({ projects: visible });
  });

  cs.get("/projects/:id", async (c) => {
    const user = await resolveUserFromAuthHeader(c.req.header("authorization"));
    if (!user) {
      return c.json({ error: { message: "Project not found." } }, 404);
    }
    await ensureHydratedFromSupabase(user.id);
    const id = String(c.req.param("id")).replace(/[^a-zA-Z0-9_-]/g, "");
    const project = projects.find((p) => p.id === id);
    if (!project || project.ownerId !== user.id) {
      return c.json({ error: { message: "Project not found." } }, 404);
    }
    return c.json({ project });
  });

  cs.get("/media/:projectId/:filename", (c) => {
    const projectId = String(c.req.param("projectId")).replace(/[^a-zA-Z0-9_-]/g, "");
    const filename = path.basename(String(c.req.param("filename")));
    const allowed = new Set(["rendered.mp4", "clip.mp4", "captions.srt", "captions.ass"]);
    if (!allowed.has(filename)) {
      return c.json({ error: { message: "File not allowed." } }, 404);
    }
    const filePath = path.join(projectsDir, projectId, filename);
    if (!fs.existsSync(filePath)) {
      return c.json({ error: { message: "Media file not found." } }, 404);
    }

    const stat = fs.statSync(filePath);
    if (filename.endsWith(".srt") || filename.endsWith(".ass")) {
      const webStream = Readable.toWeb(fs.createReadStream(filePath)) as ReadableStream;
      return new Response(webStream, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Content-Disposition": `attachment; filename="${projectId}_${filename}"`,
          "Content-Length": String(stat.size),
        },
      });
    }

    const range = c.req.header("range");
    if (range) {
      const match = /bytes=(\d+)-(\d*)/.exec(range);
      if (match) {
        const start = Number(match[1]);
        const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
        const webStream = Readable.toWeb(
          fs.createReadStream(filePath, { start, end }),
        ) as ReadableStream;
        return new Response(webStream, {
          status: 206,
          headers: {
            "Content-Type": "video/mp4",
            "Accept-Ranges": "bytes",
            "Content-Range": `bytes ${start}-${end}/${stat.size}`,
            "Content-Length": String(end - start + 1),
          },
        });
      }
    }

    const webStream = Readable.toWeb(fs.createReadStream(filePath)) as ReadableStream;
    return new Response(webStream, {
      status: 200,
      headers: {
        "Content-Type": "video/mp4",
        "Accept-Ranges": "bytes",
        "Content-Length": String(stat.size),
      },
    });
  });

  cs.post("/projects", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      title?: unknown;
      sourceUrl?: unknown;
      sourceType?: unknown;
      demoClipId?: unknown;
      uploadedFilename?: unknown;
      uploadedSizeBytes?: unknown;
      startTime?: unknown;
      endTime?: unknown;
      clipCount?: unknown;
      targetLanguage?: unknown;
      aspectRatio?: unknown;
      framingMode?: unknown;
      templateId?: unknown;
      captionsEnabled?: unknown;
      dubbingEnabled?: unknown;
      speakerGender?: unknown;
      transcriptText?: unknown;
      instructions?: unknown;
    };

    const rawDemoId = typeof body.demoClipId === "string" ? body.demoClipId.trim() : "";
    const demoClip = rawDemoId && Object.hasOwn(DEMO_CLIPS, rawDemoId) ? DEMO_CLIPS[rawDemoId] : undefined;

    let sourceUrl = typeof body.sourceUrl === "string" ? body.sourceUrl.trim() : "";
    let sourceType: "youtube" | "upload" =
      demoClip || body.sourceType === "upload" ? "upload" : "youtube";
    let uploadedFilename =
      typeof body.uploadedFilename === "string"
        ? path.basename(body.uploadedFilename.trim())
        : undefined;
    let uploadedSizeBytes =
      typeof body.uploadedSizeBytes === "number" ? body.uploadedSizeBytes : undefined;

    if (demoClip) {
      try {
        const resp = await fetch(demoClip.url);
        if (!resp.ok) {
          throw new Error(`Demo clip fetch failed (${resp.status})`);
        }
        const buf = Buffer.from(await resp.arrayBuffer());
        if (buf.length === 0 || buf.length > MAX_UPLOAD_BYTES) {
          throw new Error("Demo clip is empty or exceeds size limit.");
        }
        const fname = `demo_${demoClip.id}_${crypto.randomUUID().slice(0, 8)}.mp4`;
        fs.writeFileSync(path.join(uploadsDir, fname), buf);
        uploadedFilename = fname;
        uploadedSizeBytes = buf.length;
        sourceType = "upload";
        sourceUrl = `${demoClip.label} (Demo)`;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Could not load demo clip.";
        return c.json({ error: { message: msg } }, 502);
      }
    }

    if (sourceType === "youtube" && !sourceUrl) {
      return c.json({ error: { message: "Please paste a YouTube URL." } }, 400);
    }
    if (sourceType === "youtube" && !isYouTubeUrl(sourceUrl)) {
      return c.json(
        { error: { message: "URL must be a valid YouTube link (youtube.com or youtu.be)." } },
        400,
      );
    }

    const startSec = parseClock(
      typeof body.startTime === "string" || typeof body.startTime === "number"
        ? body.startTime
        : "00:00",
    );
    const endSec = parseClock(
      typeof body.endTime === "string" || typeof body.endTime === "number"
        ? body.endTime
        : "00:30",
    );
    if (startSec === null || endSec === null || endSec <= startSec) {
      return c.json(
        { error: { message: "Invalid time range. End time must be greater than start time." } },
        400,
      );
    }
    const durationSec = Math.round(endSec - startSec);
    if (durationSec > MAX_WINDOW_SECONDS) {
      return c.json(
        {
          error: {
            message: `Selected window (${formatClock(durationSec)}) exceeds the limit of ${formatClock(MAX_WINDOW_SECONDS)}.`,
          },
        },
        400,
      );
    }

    const startLabel = formatClock(startSec);
    const endLabel = formatClock(endSec);
    const clipCount =
      typeof body.clipCount === "number" && Number.isFinite(body.clipCount)
        ? Math.min(10, Math.max(1, Math.round(body.clipCount)))
        : 3;
    const targetLanguage =
      typeof body.targetLanguage === "string" && body.targetLanguage.trim()
        ? body.targetLanguage.trim()
        : "English";
    const aspectRatio: "9:16" | "16:9" | "1:1" =
      body.aspectRatio === "16:9" || body.aspectRatio === "1:1" ? body.aspectRatio : "9:16";
    const framingMode: FramingMode =
      body.framingMode === "track" ||
      body.framingMode === "split" ||
      body.framingMode === "center"
        ? body.framingMode
        : "auto";
    const template = getTemplateById(
      typeof body.templateId === "string" ? body.templateId : undefined,
    );
    const captionsEnabled = body.captionsEnabled !== false;
    const dubbingEnabled = Boolean(body.dubbingEnabled);
    const speakerGender: "auto" | "male" | "female" =
      body.speakerGender === "male" || body.speakerGender === "female"
        ? body.speakerGender
        : "auto";
    const manualTranscript =
      typeof body.transcriptText === "string" ? body.transcriptText.trim() : "";
    const instructions = typeof body.instructions === "string" ? body.instructions.trim() : "";
    const titleInput = typeof body.title === "string" ? body.title.trim() : "";
    const captionSource: "youtube_captions" | "local_asr" =
      sourceType === "youtube" ? "youtube_captions" : "local_asr";

    const resolvedTools = resolveMediaTools();
    const projectId = `clip_${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();

    const authUser = await resolveUserFromAuthHeader(c.req.header("authorization"));
    const project: ContentProject = {
      id: projectId,
      title: titleInput || `Pipeline (${startLabel}–${endLabel})`,
      jobStatus: "running",
      progressPct: 5,
      currentStepLabel: "Queued — starting pipeline...",
      errorMessage: null,
      startedAt: now,
      completedAt: null,
      logs: [
        {
          ts: new Date().toLocaleTimeString(),
          message: `Created pipeline for ${startLabel}–${endLabel}.`,
        },
      ],
      sourceUrl: sourceType === "youtube" ? sourceUrl : uploadedFilename ?? sourceUrl,
      sourceType,
      uploadedFilename,
      uploadedSizeBytes,
      startSec,
      endSec,
      durationSec,
      startLabel,
      endLabel,
      clipCount,
      targetLanguage,
      aspectRatio,
      framingMode,
      captionSource,
      templateId: template.id,
      template,
      captionsEnabled,
      dubbingEnabled,
      speakerGender,
      instructions,
      rangeSpec:
        sourceType === "youtube" ? buildRangeDownloadSpec(sourceUrl, startSec, endSec) : null,
      tools: getPublicTools(resolvedTools),
      stages: [
        {
          id: "ingest",
          label:
            sourceType === "youtube"
              ? `Partial Window Fetch (${startLabel}–${endLabel})`
              : `Local Trim (${startLabel}–${endLabel})`,
          detail:
            sourceType === "youtube"
              ? "Downloads only the selected window (720p max)."
              : "Trims uploaded clip cleanly on CPU.",
          status: "queued",
        },
        {
          id: "transcript",
          label:
            captionSource === "youtube_captions"
              ? "YouTube Captions → Model"
              : "Sarvam ASR (saaras:v4) → Model",
          detail:
            captionSource === "youtube_captions"
              ? "Pulls captions & shifts timestamps to 00:00."
              : "Runs lightweight cloud ASR on trimmed audio.",
          status: "queued",
        },
        {
          id: "template",
          label: `Interactive Template Plan (${template.name})`,
          detail: `Structures timed cues in ${targetLanguage}.`,
          status: "queued",
        },
        ...(dubbingEnabled
          ? [
              {
                id: "dub",
                label: `Voiceover Dub (${targetLanguage})`,
                detail: "Translates with Mayura & synthesizes speech with Sarvam Bulbul.",
                status: "queued" as const,
              },
            ]
          : []),
        {
          id: "render",
          label: `Render Preview (${aspectRatio}, 720p fast)`,
          detail: `Burns ${template.name} captions into MP4.`,
          status: "queued",
        },
      ],
      cues: [],
      hookIdeas: [],
      rawTranscriptCount: 0,
      mediaUrl: null,
      srtUrl: null,
      ownerId: authUser?.id ?? null,
      createdAt: now,
    };

    projects.unshift(project);
    saveIndex();

    void runPipelineJob(project, manualTranscript);
    return c.json({ project }, 202);
  });

  cs.delete("/projects/:id", async (c) => {
    const authUser = await resolveUserFromAuthHeader(c.req.header("authorization"));
    const id = String(c.req.param("id")).replace(/[^a-zA-Z0-9_-]/g, "");
    const idx = projects.findIndex((p) => p.id === id);
    if (idx === -1) {
      return c.json({ error: { message: "Project not found." } }, 404);
    }
    if (!authUser || projects[idx]?.ownerId !== authUser.id) {
      return c.json({ error: { message: "Forbidden." } }, 403);
    }
    projects.splice(idx, 1);
    saveIndex();
    void deleteStudioJobFromSupabase(id, authUser?.id ?? null);
    const workDir = path.join(projectsDir, id);
    if (fs.existsSync(workDir)) {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
    return c.body(null, 204);
  });

  app.route("/api/content-studio", cs);
}
