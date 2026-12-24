import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router, type Request, type Response } from "express";
import multer from "multer";
import { callSarvamJson } from "../../router.js";
import {
  downloadYouTubeWindow,
  fetchYouTubeCaptions,
  renderCaptionedClip,
  resolveMediaTools,
  transcribeClipWithSarvamWords,
  trimLocalVideo,
  writeAssFile,
  writeSrtFile,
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
 * Content Studio Backend Module — async job runner with real live stage progress.
 * Uses D:\ffmpeg-8.0.1-essentials_build + python -m yt_dlp + Sarvam saaras:v4 STT + Sarvam 105B.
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
  captionSource: "youtube_captions" | "local_asr";
  templateId: CaptionTemplateId;
  template: CaptionTemplate;
  captionsEnabled: boolean;
  dubbingEnabled: boolean;
  instructions: string;
  rangeSpec: RangeDownloadSpec | null;
  tools: MediaToolsStatus;
  stages: PipelineStage[];
  cues: TimedCue[];
  hookIdeas: string[];
  rawTranscriptCount: number;
  mediaUrl: string | null;
  srtUrl: string | null;
  createdAt: string;
}

const MAX_WINDOW_SECONDS = 300;
const uploadsDir = path.resolve(process.cwd(), "uploads", "content-studio");
const projectsDir = path.resolve(process.cwd(), "uploads", "content-studio-projects");
const indexFile = path.join(projectsDir, "index.json");
fs.mkdirSync(uploadsDir, { recursive: true });
fs.mkdirSync(projectsDir, { recursive: true });

function loadPersistedProjects(): ContentProject[] {
  try {
    if (!fs.existsSync(indexFile)) return [];
    const parsed = JSON.parse(fs.readFileSync(indexFile, "utf8")) as ContentProject[];
    if (!Array.isArray(parsed)) return [];
    // Mark any previously interrupted job cleanly on restart
    return parsed.map((p) =>
      p.jobStatus === "running"
        ? {
            ...p,
            jobStatus: "failed",
            currentStepLabel: "Interrupted by server restart",
            errorMessage: "Server restarted while this pipeline was running.",
          }
        : p
    );
  } catch {
    return [];
  }
}

const projects: ContentProject[] = loadPersistedProjects();

function saveIndex(): void {
  try {
    fs.writeFileSync(indexFile, JSON.stringify(projects.slice(0, 30), null, 2), "utf8");
  } catch {
    // non-fatal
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
  patch: Partial<Pick<PipelineStage, "status" | "detail" | "label">>
): void {
  const stage = project.stages.find((s) => s.id === id);
  if (stage) {
    Object.assign(stage, patch);
  }
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).replace(/[^.a-zA-Z0-9]/g, "") || ".mp4";
    cb(null, `${Date.now()}_${crypto.randomUUID().slice(0, 8)}${ext}`);
  },
});

const mediaUpload = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024 },
});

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

const TRANSLATE_CUES_PROMPT = `You are a concise subtitle translator.
Translate each numbered caption line naturally into the requested targetLanguage while keeping each line short enough to match the spoken timing.
Return ONLY valid JSON:
{
  "lines": ["translated line 0", "translated line 1"]
}`;

function languageMatches(detectedCode: string | null, targetLanguage: string): boolean {
  if (!detectedCode) return true;
  const code = detectedCode.toLowerCase();
  const target = targetLanguage.toLowerCase();
  if (target === "english" && code.startsWith("en")) return true;
  if ((target === "hindi" || target === "hinglish") && code.startsWith("hi")) return true;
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
  manualTranscript: string
): Promise<void> {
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
            project.endLabel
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
          await trimLocalVideo(resolvedTools, srcPath, clipPath, project.startSec, project.endSec);
          const sizeMb = (fs.statSync(clipPath).size / (1024 * 1024)).toFixed(1);
          updateStage(project, "ingest", {
            status: "completed",
            detail: `Trimmed local video to ${project.startLabel}–${project.endLabel} (${sizeMb} MB).`,
          });
          addLog(project, `Trimmed local segment (${sizeMb} MB).`);
        } catch (err) {
          const msg = err instanceof Error ? err.message.slice(0, 220) : "Local trim failed";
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

    // Stage 2: EXACT word-level transcript locked to clip.mp4 audio
    project.progressPct = 42;
    project.currentStepLabel = manualTranscript
      ? "Timing provided transcript snippet..."
      : fs.existsSync(clipPath)
        ? "Aligning exact word-by-word timestamps with Sarvam saaras:v4..."
        : "Fetching YouTube captions for selected window...";
    updateStage(project, "transcript", { status: "running" });
    addLog(project, project.currentStepLabel);
    saveIndex();

    let alignedWords: TimedWord[] = [];
    let detectedLang: string | null = null;
    let transcriptCount = 0;

    if (manualTranscript) {
      alignedWords = distributeWordsProportionally(manualTranscript, 0, project.durationSec);
      transcriptCount = alignedWords.length;
      updateStage(project, "transcript", {
        status: "completed",
        detail: `Timed ${alignedWords.length} word(s) proportionally across ${project.durationSec}s.`,
      });
      addLog(project, `Loaded manual transcript (${alignedWords.length} words).`);
    } else if (fs.existsSync(clipPath) && process.env.SARVAM_API_KEY?.trim()) {
      // PRIMARY for exact word-to-word sync: Sarvam saaras:v4 directly on the trimmed audio frame!
      const asr = await transcribeClipWithSarvamWords(resolvedTools, clipPath, workDir);
      detectedLang = asr.languageCode;
      if (asr.words.length > 0) {
        alignedWords = asr.words;
        transcriptCount = asr.words.length;
        updateStage(project, "transcript", {
          status: "completed",
          detail: `Synced ${asr.words.length} exact word timestamp(s) via Sarvam saaras:v4${detectedLang ? ` (${detectedLang})` : ""}.`,
        });
        addLog(project, `Word-level sync complete (${asr.words.length} words, exact timestamps).`);
      } else if (project.sourceType === "youtube" && resolvedTools.ytdlp) {
        const ytCues = await fetchYouTubeCaptions(
          resolvedTools,
          project.sourceUrl,
          workDir,
          project.startSec,
          project.endSec
        );
        for (const c of ytCues) {
          alignedWords.push(...distributeWordsProportionally(c.text, c.startSec, c.endSec));
        }
        transcriptCount = ytCues.length;
        updateStage(project, "transcript", {
          status: ytCues.length > 0 ? "completed" : "ready",
          detail:
            ytCues.length > 0
              ? `Fallback: aligned ${ytCues.length} YouTube caption line(s).`
              : "No spoken words detected in this window.",
        });
        addLog(project, ytCues.length > 0 ? `Fell back to ${ytCues.length} YT caption lines.` : "No speech detected.");
      } else {
        updateStage(project, "transcript", {
          status: "ready",
          detail: "No speech detected in trimmed audio.",
        });
        addLog(project, "No speech detected in trimmed audio.");
      }
    } else if (project.sourceType === "youtube" && resolvedTools.ytdlp) {
      const ytCues = await fetchYouTubeCaptions(
        resolvedTools,
        project.sourceUrl,
        workDir,
        project.startSec,
        project.endSec
      );
      for (const c of ytCues) {
        alignedWords.push(...distributeWordsProportionally(c.text, c.startSec, c.endSec));
      }
      transcriptCount = ytCues.length;
      updateStage(project, "transcript", {
        status: ytCues.length > 0 ? "completed" : "ready",
        detail:
          ytCues.length > 0
            ? `Extracted ${ytCues.length} YouTube caption line(s) (shifted to 00:00).`
            : "No YouTube captions found in this window.",
      });
      addLog(project, ytCues.length > 0 ? `Extracted ${ytCues.length} YT caption lines.` : "No YT captions found.");
    }
    project.rawTranscriptCount = transcriptCount;

    // Stage 3: Group exact spoken words into calm 3-5 word lines (ZERO LLM timestamp drift!)
    project.progressPct = 68;
    project.currentStepLabel = `Applying ${project.template.name} soft word animation...`;
    updateStage(project, "template", { status: "running" });
    addLog(project, project.currentStepLabel);
    saveIndex();

    const maxWords = Math.min(5, Math.max(3, project.template.maxWordsPerLine || 4));
    let cues = groupWordsIntoCues(alignedWords, maxWords);

    // Only translate if user explicitly chose a DIFFERENT language from detected audio
    const needsTranslation =
      cues.length > 0 &&
      detectedLang !== null &&
      !languageMatches(detectedLang, project.targetLanguage);

    if (needsTranslation) {
      const tr = await callSarvamJson<{ lines?: string[] }>(
        TRANSLATE_CUES_PROMPT,
        JSON.stringify({
          targetLanguage: project.targetLanguage,
          lines: cues.map((c) => c.text),
        })
      );
      if (Array.isArray(tr?.lines) && tr.lines.length === cues.length) {
        cues = cues.map((cue, idx) => {
          const translated = String(tr.lines?.[idx] ?? "").trim() || cue.text;
          return {
            ...cue,
            text: translated,
            words: distributeWordsProportionally(translated, cue.startSec, cue.endSec),
          };
        });
        addLog(project, `Translated ${cues.length} synced cue(s) to ${project.targetLanguage} (timestamps preserved 1:1).`);
      }
    }

    // Ask Sarvam 105B ONLY for title, hook ideas, and emphasis keyword picks (never rewrite words!)
    if (cues.length > 0) {
      const enrich = await callSarvamJson<{
        title?: string;
        hookIdeas?: string[];
        emphasis?: Array<{ index?: number; word?: string }>;
      }>(
        METADATA_ENRICH_PROMPT,
        JSON.stringify({
          lines: cues.slice(0, 40).map((c, index) => ({ index, text: c.text })),
        })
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
          ? `Locked ${cues.length} word-synced cue(s) with ${project.template.name} soft animation.`
          : "No caption cues generated for this clip.",
    });
    addLog(project, `Prepared ${cues.length} word-synced cues (${project.template.name}).`);

    // Stage 4: Lightweight MP4 render
    project.progressPct = 86;
    project.currentStepLabel = `Rendering ${project.aspectRatio} preview clip (720p fast)...`;
    updateStage(project, "render", { status: "running" });
    addLog(project, project.currentStepLabel);
    saveIndex();

    if (fs.existsSync(clipPath) && resolvedTools.ffmpeg) {
      if (project.captionsEnabled && project.cues.length > 0) {
        try {
          writeAssFile(project.cues, project.template, project.aspectRatio, assPath);
          await renderCaptionedClip(
            resolvedTools,
            clipPath,
            assPath,
            renderedPath,
            project.aspectRatio
          );
          const outMb = (fs.statSync(renderedPath).size / (1024 * 1024)).toFixed(1);
          project.mediaUrl = `/api/content-studio/media/${project.id}/rendered.mp4`;
          updateStage(project, "render", {
            status: "completed",
            detail: `Rendered ${project.aspectRatio} MP4 (${outMb} MB) with ${project.template.name} captions.`,
          });
          addLog(project, `Rendered captioned preview (${outMb} MB).`);
        } catch (err) {
          const msg = err instanceof Error ? err.message.slice(0, 180) : "Burn-in failed";
          project.mediaUrl = `/api/content-studio/media/${project.id}/clip.mp4`;
          updateStage(project, "render", {
            status: "completed",
            detail: `Caption burn-in skipped (${msg}); serving trimmed source clip.`,
          });
          addLog(project, "Serving trimmed clip (caption burn-in skipped).");
        }
      } else {
        project.mediaUrl = `/api/content-studio/media/${project.id}/clip.mp4`;
        updateStage(project, "render", {
          status: "completed",
          detail: "Trimmed window clip ready for playback.",
        });
        addLog(project, "Clip ready for playback.");
      }
    } else {
      updateStage(project, "render", {
        status: "ready",
        detail: "Interactive template preview ready (no video file was downloaded).",
      });
      addLog(project, "Template timeline ready (preview mode).");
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

export const contentStudioRouter = Router();

contentStudioRouter.get("/health", (_req: Request, res: Response) => {
  res.json({
    ok: true,
    module: "content-studio",
    projectCount: projects.length,
    tools: getPublicTools(),
  });
});

contentStudioRouter.get("/templates", (_req: Request, res: Response) => {
  res.json({ templates: CAPTION_TEMPLATES });
});

contentStudioRouter.post("/upload", mediaUpload.single("file"), (req: Request, res: Response) => {
  const file = req.file;
  if (!file) {
    return res.status(400).json({ error: { message: "No media file provided." } });
  }
  return res.status(201).json({
    uploadedFilename: file.filename,
    originalName: file.originalname,
    sizeBytes: file.size,
  });
});

contentStudioRouter.get("/projects", (_req: Request, res: Response) => {
  res.json({ projects });
});

contentStudioRouter.get("/projects/:id", (req: Request, res: Response) => {
  const id = String(req.params.id).replace(/[^a-zA-Z0-9_-]/g, "");
  const project = projects.find((p) => p.id === id);
  if (!project) {
    return res.status(404).json({ error: { message: "Project not found." } });
  }
  return res.json({ project });
});

contentStudioRouter.get("/media/:projectId/:filename", (req: Request, res: Response) => {
  const projectId = String(req.params.projectId).replace(/[^a-zA-Z0-9_-]/g, "");
  const filename = path.basename(String(req.params.filename));
  const allowed = new Set(["rendered.mp4", "clip.mp4", "captions.srt", "captions.ass"]);
  if (!allowed.has(filename)) {
    return res.status(404).json({ error: { message: "File not allowed." } });
  }
  const filePath = path.join(projectsDir, projectId, filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: { message: "Media file not found." } });
  }

  const stat = fs.statSync(filePath);
  if (filename.endsWith(".srt") || filename.endsWith(".ass")) {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${projectId}_${filename}"`);
    return fs.createReadStream(filePath).pipe(res);
  }

  const range = req.headers.range;
  res.setHeader("Content-Type", "video/mp4");
  res.setHeader("Accept-Ranges", "bytes");

  if (range) {
    const match = /bytes=(\d+)-(\d*)/.exec(range);
    if (match) {
      const start = Number(match[1]);
      const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
      res.status(206);
      res.setHeader("Content-Range", `bytes ${start}-${end}/${stat.size}`);
      res.setHeader("Content-Length", end - start + 1);
      return fs.createReadStream(filePath, { start, end }).pipe(res);
    }
  }

  res.setHeader("Content-Length", stat.size);
  return fs.createReadStream(filePath).pipe(res);
});

contentStudioRouter.post("/projects", (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    title?: unknown;
    sourceUrl?: unknown;
    sourceType?: unknown;
    uploadedFilename?: unknown;
    uploadedSizeBytes?: unknown;
    startTime?: unknown;
    endTime?: unknown;
    clipCount?: unknown;
    targetLanguage?: unknown;
    aspectRatio?: unknown;
    templateId?: unknown;
    captionsEnabled?: unknown;
    dubbingEnabled?: unknown;
    transcriptText?: unknown;
    instructions?: unknown;
  };

  const sourceUrl = typeof body.sourceUrl === "string" ? body.sourceUrl.trim() : "";
  const sourceType: "youtube" | "upload" =
    body.sourceType === "upload" ? "upload" : "youtube";
  const uploadedFilename =
    typeof body.uploadedFilename === "string"
      ? path.basename(body.uploadedFilename.trim())
      : undefined;
  const uploadedSizeBytes =
    typeof body.uploadedSizeBytes === "number" ? body.uploadedSizeBytes : undefined;

  if (sourceType === "youtube" && !sourceUrl) {
    return res.status(400).json({ error: { message: "Please paste a YouTube URL." } });
  }
  if (sourceType === "youtube" && !isYouTubeUrl(sourceUrl)) {
    return res.status(400).json({
      error: { message: "URL must be a valid YouTube link (youtube.com or youtu.be)." },
    });
  }

  const startSec = parseClock(
    typeof body.startTime === "string" || typeof body.startTime === "number"
      ? body.startTime
      : "00:00"
  );
  const endSec = parseClock(
    typeof body.endTime === "string" || typeof body.endTime === "number"
      ? body.endTime
      : "00:30"
  );

  if (startSec === null || endSec === null || endSec <= startSec) {
    return res.status(400).json({
      error: { message: "Invalid time range. End time must be greater than start time (MM:SS)." },
    });
  }

  const durationSec = Math.round(endSec - startSec);
  if (durationSec > MAX_WINDOW_SECONDS) {
    return res.status(400).json({
      error: {
        message: `Selected window (${formatClock(durationSec)}) exceeds the lightweight laptop limit of ${formatClock(MAX_WINDOW_SECONDS)}.`,
      },
    });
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
  const template = getTemplateById(
    typeof body.templateId === "string" ? body.templateId : undefined
  );
  const captionsEnabled = body.captionsEnabled !== false;
  const dubbingEnabled = Boolean(body.dubbingEnabled);
  const manualTranscript =
    typeof body.transcriptText === "string" ? body.transcriptText.trim() : "";
  const instructions = typeof body.instructions === "string" ? body.instructions.trim() : "";
  const titleInput = typeof body.title === "string" ? body.title.trim() : "";
  const captionSource: "youtube_captions" | "local_asr" =
    sourceType === "youtube" ? "youtube_captions" : "local_asr";

  const resolvedTools = resolveMediaTools();
  const projectId = `clip_${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  const project: ContentProject = {
    id: projectId,
    title: titleInput || `Pipeline (${startLabel}–${endLabel})`,
    jobStatus: "running",
    progressPct: 5,
    currentStepLabel: "Queued — starting pipeline...",
    errorMessage: null,
    startedAt: now,
    completedAt: null,
    logs: [{ ts: new Date().toLocaleTimeString(), message: `Created pipeline for ${startLabel}–${endLabel}.` }],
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
    captionSource,
    templateId: template.id,
    template,
    captionsEnabled,
    dubbingEnabled,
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
              label: `Translate & Dub (${targetLanguage})`,
              detail: "Voiceover dubbing worker hooks into this stage next.",
              status: "engine_pending" as const,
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
    createdAt: now,
  };

  projects.unshift(project);
  saveIndex();

  // Immediately return 202 so the UI jumps straight to the live waiting screen & sidebar history
  void runPipelineJob(project, manualTranscript);
  return res.status(202).json({ project });
});

contentStudioRouter.delete("/projects/:id", (req: Request, res: Response) => {
  const id = String(req.params.id).replace(/[^a-zA-Z0-9_-]/g, "");
  const idx = projects.findIndex((p) => p.id === id);
  if (idx === -1) {
    return res.status(404).json({ error: { message: "Project not found." } });
  }
  projects.splice(idx, 1);
  saveIndex();
  const workDir = path.join(projectsDir, id);
  if (fs.existsSync(workDir)) {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
  return res.status(204).end();
});
