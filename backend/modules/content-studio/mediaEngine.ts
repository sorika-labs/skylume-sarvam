import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import {
  distributeWordsProportionally,
  shiftCuesToWindow,
  type TimedCue,
  type TimedWord,
} from "./pipeline.js";
import type { CaptionTemplate } from "./templates.js";

const execFileAsync = promisify(execFile);

export interface ResolvedMediaTools {
  ffmpegPath: string | null;
  ffprobePath: string | null;
  ffmpegDir: string | null;
  ytdlpMode: "binary" | "python" | null;
  ffmpeg: boolean;
  ffprobe: boolean;
  ytdlp: boolean;
}

function findBinary(bin: string, envVar: string, fallbacks: string[]): string | null {
  const fromEnv = process.env[envVar]?.trim();
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;

  for (const fb of fallbacks) {
    if (fs.existsSync(fb)) return fb;
  }

  try {
    const checker = process.platform === "win32" ? "where" : "which";
    const out = execFileSync(checker, [bin], { encoding: "utf8", timeout: 2000 }).trim();
    const first = out.split(/\r?\n/)[0]?.trim();
    if (first && fs.existsSync(first)) return first;
  } catch {
    // not found on PATH
  }
  return null;
}

function detectYtDlp(): "binary" | "python" | null {
  try {
    const checker = process.platform === "win32" ? "where" : "which";
    execFileSync(checker, ["yt-dlp"], { stdio: "ignore", timeout: 2000 });
    return "binary";
  } catch {
    // fallback to python -m yt_dlp
  }
  try {
    execFileSync("python", ["-m", "yt_dlp", "--version"], { stdio: "ignore", timeout: 5000 });
    return "python";
  } catch {
    return null;
  }
}

export function resolveMediaTools(): ResolvedMediaTools {
  const ffmpegPath = findBinary("ffmpeg", "FFMPEG_PATH", [
    "D:\\ffmpeg-8.0.1-essentials_build\\bin\\ffmpeg.exe",
  ]);
  const ffprobePath = findBinary("ffprobe", "FFPROBE_PATH", [
    "D:\\ffmpeg-8.0.1-essentials_build\\bin\\ffprobe.exe",
  ]);
  const ytdlpMode = detectYtDlp();
  return {
    ffmpegPath,
    ffprobePath,
    ffmpegDir: ffmpegPath ? path.dirname(ffmpegPath) : null,
    ytdlpMode,
    ffmpeg: Boolean(ffmpegPath),
    ffprobe: Boolean(ffprobePath),
    ytdlp: Boolean(ytdlpMode),
  };
}

function ytDlpCommand(mode: "binary" | "python", args: string[]): { cmd: string; fullArgs: string[] } {
  return mode === "binary"
    ? { cmd: "yt-dlp", fullArgs: args }
    : { cmd: "python", fullArgs: ["-m", "yt_dlp", ...args] };
}

function parseSrtTime(stamp: string): number {
  const clean = stamp.trim().replace(",", ".");
  const match = /^(\d+):(\d{2}):(\d{2})(?:\.(\d+))?$/.exec(clean);
  if (!match) return 0;
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = Number(match[3]);
  const ms = match[4] ? Number(match[4].padEnd(3, "0").slice(0, 3)) / 1000 : 0;
  return h * 3600 + m * 60 + s + ms;
}

export function parseSrtContent(raw: string): Array<{ startSec: number; endSec: number; text: string }> {
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const blocks = normalized.split(/\n\n+/);
  const cues: Array<{ startSec: number; endSec: number; text: string }> = [];

  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) continue;
    const timingLineIdx = lines.findIndex((l) => l.includes("-->"));
    if (timingLineIdx === -1) continue;
    const [rawStart, rawEnd] = lines[timingLineIdx].split("-->").map((p) => p.trim().split(/\s+/)[0]);
    const startSec = parseSrtTime(rawStart);
    const endSec = parseSrtTime(rawEnd);
    const text = lines
      .slice(timingLineIdx + 1)
      .join(" ")
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!text || endSec <= startSec) continue;
    // Deduplicate rolling YouTube auto-captions
    if (cues.length > 0 && cues[cues.length - 1].text === text) {
      cues[cues.length - 1].endSec = Math.max(cues[cues.length - 1].endSec, endSec);
    } else {
      cues.push({ startSec, endSec, text });
    }
  }
  return cues;
}

/**
 * Fetches ONLY captions (no video!) from YouTube, trims to [startSec, endSec],
 * and shifts timestamps onto the clip's local 00:00 clock.
 */
export async function fetchYouTubeCaptions(
  tools: ResolvedMediaTools,
  sourceUrl: string,
  workDir: string,
  startSec: number,
  endSec: number
): Promise<Array<{ startSec: number; endSec: number; text: string }>> {
  if (!tools.ytdlpMode) return [];
  const subBase = path.join(workDir, "subs");
  const args = [
    "--skip-download",
    "--no-playlist",
    "--write-subs",
    "--write-auto-subs",
    "--sub-langs",
    "en.*,hi.*,en,hi",
    "--convert-subs",
    "srt",
    ...(tools.ffmpegDir ? ["--ffmpeg-location", tools.ffmpegDir] : []),
    "-o",
    `${subBase}.%(ext)s`,
    sourceUrl,
  ];
  const { cmd, fullArgs } = ytDlpCommand(tools.ytdlpMode, args);
  try {
    await execFileAsync(cmd, fullArgs, { timeout: 60_000, maxBuffer: 8 * 1024 * 1024 });
  } catch (err) {
    console.warn("[content-studio] YT caption fetch failed:", err instanceof Error ? err.message : err);
  }

  const files = fs.readdirSync(workDir).filter((f) => f.startsWith("subs") && f.endsWith(".srt"));
  // Prefer manual English/Hindi over auto if multiple exist
  const preferred =
    files.find((f) => /\.en\.srt$/i.test(f)) ??
    files.find((f) => /\.hi\.srt$/i.test(f)) ??
    files[0];
  if (!preferred) return [];

  const raw = fs.readFileSync(path.join(workDir, preferred), "utf8");
  const parsed = parseSrtContent(raw);
  return shiftCuesToWindow(parsed, startSec, endSec);
}

/**
 * Downloads ONLY the selected time window from YouTube (capped at 720p for lightweight laptop use).
 */
export async function downloadYouTubeWindow(
  tools: ResolvedMediaTools,
  sourceUrl: string,
  outputPath: string,
  startLabel: string,
  endLabel: string
): Promise<void> {
  if (!tools.ytdlpMode || !tools.ffmpegDir) {
    throw new Error("yt-dlp and ffmpeg are required for partial YouTube downloads.");
  }
  const args = [
    "--no-playlist",
    "--download-sections",
    `*${startLabel}-${endLabel}`,
    "--force-keyframes-at-cuts",
    "--ffmpeg-location",
    tools.ffmpegDir,
    "-f",
    "bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/bv*[height<=720]+ba/best[height<=720]/best",
    "--merge-output-format",
    "mp4",
    "-o",
    outputPath,
    sourceUrl,
  ];
  const { cmd, fullArgs } = ytDlpCommand(tools.ytdlpMode, args);
  await execFileAsync(cmd, fullArgs, { timeout: 180_000, maxBuffer: 12 * 1024 * 1024 });

  if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
    throw new Error("Partial YouTube download produced no output file.");
  }
}

/**
 * Fast, CPU-friendly trim of a locally uploaded video file.
 */
export async function trimLocalVideo(
  tools: ResolvedMediaTools,
  inputPath: string,
  outputPath: string,
  startSec: number,
  endSec: number
): Promise<void> {
  if (!tools.ffmpegPath) throw new Error("ffmpeg is required to trim local video.");
  const duration = Math.max(1, endSec - startSec);
  const args = [
    "-y",
    "-ss",
    String(startSec),
    "-i",
    inputPath,
    "-t",
    String(duration),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "26",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-movflags",
    "+faststart",
    outputPath,
  ];
  await execFileAsync(tools.ffmpegPath, args, { timeout: 120_000, maxBuffer: 8 * 1024 * 1024 });
}

function getAudioDurationSec(tools: ResolvedMediaTools, filePath: string, fallback: number): number {
  if (!tools.ffprobePath) return fallback;
  try {
    const out = execFileSync(
      tools.ffprobePath,
      ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", filePath],
      { encoding: "utf8", timeout: 4000 }
    ).trim();
    const n = Number(out);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  } catch {
    return fallback;
  }
}

export interface SarvamWordTranscription {
  words: TimedWord[];
  cues: Array<{ startSec: number; endSec: number; text: string }>;
  languageCode: string | null;
}

/**
 * Extracts 16kHz mono MP3 in 24s chunks and transcribes with Sarvam saaras:v4
 * using exact word-level timestamps (`timestamp_granularity="word"`).
 * Zero local GPU/RAM load; strictly synced to the trimmed clip's exact audio timeline.
 */
export async function transcribeClipWithSarvamWords(
  tools: ResolvedMediaTools,
  clipPath: string,
  workDir: string
): Promise<SarvamWordTranscription> {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey || !tools.ffmpegPath) {
    return { words: [], cues: [], languageCode: null };
  }

  const chunkDir = path.join(workDir, "asr_chunks");
  fs.rmSync(chunkDir, { recursive: true, force: true });
  fs.mkdirSync(chunkDir, { recursive: true });
  const chunkPattern = path.join(chunkDir, "chunk_%03d.mp3");

  await execFileAsync(
    tools.ffmpegPath,
    [
      "-y",
      "-i",
      clipPath,
      "-vn",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-b:a",
      "64k",
      "-f",
      "segment",
      "-segment_time",
      "24",
      chunkPattern,
    ],
    { timeout: 60_000 }
  );

  const chunks = fs
    .readdirSync(chunkDir)
    .filter((f) => f.endsWith(".mp3"))
    .sort();

  const allWords: TimedWord[] = [];
  const allCues: Array<{ startSec: number; endSec: number; text: string }> = [];
  let detectedLang: string | null = null;
  let offsetSec = 0;

  for (let i = 0; i < chunks.length; i++) {
    const chunkPath = path.join(chunkDir, chunks[i]);
    const chunkDuration = getAudioDurationSec(tools, chunkPath, 24);
    const buf = fs.readFileSync(chunkPath);

    const form = new FormData();
    form.append("file", new Blob([buf], { type: "audio/mpeg" }), chunks[i]);
    form.append("model", "saaras:v4");
    form.append("mode", "transcribe");
    form.append("timestamp_granularity", "word");
    form.append("with_timestamps", "true");

    const resp = await fetch("https://api.sarvam.ai/speech-to-text", {
      method: "POST",
      headers: { "api-subscription-key": apiKey },
      body: form,
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      console.warn(`[content-studio] Sarvam STT chunk ${i} failed (${resp.status}): ${errText}`);
      offsetSec += chunkDuration;
      continue;
    }

    const json = (await resp.json()) as {
      transcript?: string;
      language_code?: string;
      words?: Array<{ text?: string; word?: string; start?: number; end?: number }>;
      timestamps?: {
        words?: string[];
        start_time_seconds?: number[];
        end_time_seconds?: number[];
      };
    };

    if (!detectedLang && typeof json.language_code === "string") {
      detectedLang = json.language_code;
    }

    const transcriptText = (json.transcript ?? "").trim();
    if (transcriptText) {
      allCues.push({
        startSec: offsetSec,
        endSec: offsetSec + chunkDuration,
        text: transcriptText,
      });
    }

    if (Array.isArray(json.words) && json.words.length > 0) {
      for (const w of json.words) {
        const text = String(w.text ?? w.word ?? "").trim();
        const start = Number(w.start);
        const end = Number(w.end);
        if (!text || !Number.isFinite(start) || !Number.isFinite(end)) continue;
        allWords.push({
          text,
          startSec: offsetSec + Math.max(0, start),
          endSec: offsetSec + Math.max(start + 0.05, end),
        });
      }
    } else if (
      json.timestamps &&
      Array.isArray(json.timestamps.words) &&
      Array.isArray(json.timestamps.start_time_seconds) &&
      Array.isArray(json.timestamps.end_time_seconds)
    ) {
      const len = json.timestamps.words.length;
      for (let j = 0; j < len; j++) {
        const text = String(json.timestamps.words[j] ?? "").trim();
        const start = Number(json.timestamps.start_time_seconds[j]);
        const end = Number(json.timestamps.end_time_seconds[j]);
        if (!text || !Number.isFinite(start) || !Number.isFinite(end)) continue;
        allWords.push({
          text,
          startSec: offsetSec + Math.max(0, start),
          endSec: offsetSec + Math.max(start + 0.05, end),
        });
      }
    } else if (transcriptText) {
      allWords.push(
        ...distributeWordsProportionally(transcriptText, offsetSec, offsetSec + chunkDuration)
      );
    }

    offsetSec += chunkDuration;
  }

  return { words: allWords, cues: allCues, languageCode: detectedLang };
}

export async function transcribeLocalVideoSarvam(
  tools: ResolvedMediaTools,
  clipPath: string,
  workDir: string
): Promise<Array<{ startSec: number; endSec: number; text: string }>> {
  const res = await transcribeClipWithSarvamWords(tools, clipPath, workDir);
  return res.cues;
}

function formatSrtClock(sec: number): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(h)}:${p(m)}:${p(s)},${p(ms, 3)}`;
}

function formatAssClock(sec: number): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const cs = Math.round((safe - Math.floor(safe)) * 100);
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${h}:${p(m)}:${p(s)}.${p(cs)}`;
}

function hexToAssColor(hex: string, alphaByte = "00"): string {
  const clean = hex.replace("#", "").trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = clean.slice(0, 2);
    const g = clean.slice(2, 4);
    const b = clean.slice(4, 6);
    return `&H${alphaByte}${b}${g}${r}`.toUpperCase();
  }
  return `&H${alphaByte}FFFFFF`;
}

function parseRgbaToAssBack(bg: string): string {
  const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i.exec(bg);
  if (!m) return "&H66141418";
  const r = Number(m[1]).toString(16).padStart(2, "0");
  const g = Number(m[2]).toString(16).padStart(2, "0");
  const b = Number(m[3]).toString(16).padStart(2, "0");
  const opacity = m[4] !== undefined ? Number(m[4]) : 0.7;
  // ASS alpha is inverted: 00 = opaque, FF = transparent
  const alpha = Math.round((1 - Math.min(1, Math.max(0, opacity))) * 255)
    .toString(16)
    .padStart(2, "0");
  return `&H${alpha}${b}${g}${r}`.toUpperCase();
}

export function writeSrtFile(cues: TimedCue[], outPath: string): void {
  const content = cues
    .map(
      (c, i) =>
        `${i + 1}\n${formatSrtClock(c.startSec)} --> ${formatSrtClock(c.endSec)}\n${c.text}\n`
    )
    .join("\n");
  fs.writeFileSync(outPath, content, "utf8");
}

function escapeAssText(s: string): string {
  return s.replace(/\r?\n/g, " ").replace(/\{/g, "(").replace(/\}/g, ")");
}

function hasDevanagari(cues: TimedCue[]): boolean {
  return cues.some((c) => /[\u0900-\u097F]/.test(c.text));
}

export function writeAssFile(
  cues: TimedCue[],
  template: CaptionTemplate,
  aspectRatio: "9:16" | "16:9" | "1:1",
  outPath: string
): void {
  const playResX = aspectRatio === "16:9" ? 1280 : 720;
  const playResY = aspectRatio === "9:16" ? 1280 : 720;
  const fontSize = aspectRatio === "16:9" ? 36 : 42;
  // Auto-select Nirmala UI for Hindi/Devanagari so libass renders crisp glyphs instead of tofu boxes
  const fontName = hasDevanagari(cues) ? "Nirmala UI" : "Segoe UI";
  const anchorX = Math.round(playResX / 2);
  const anchorY =
    template.position === "middle"
      ? Math.round(playResY * 0.52)
      : aspectRatio === "9:16"
        ? Math.round(playResY * 0.80)
        : Math.round(playResY * 0.86);

  const primary = hexToAssColor(template.textColor, "00");
  const accent = hexToAssColor(template.accentColor, "00");
  const muted =
    template.id === "soft_glow"
      ? "&H00CFD4DC"
      : template.id === "warm_podcast"
        ? "&H00B2B6BE"
        : template.id === "editorial_highlight"
          ? "&H00C0B8AA"
          : template.id === "soft_focus"
            ? "&H00C2B5A8"
            : "&H00BEC2C8";
  const isBoldTemplate =
    template.id === "editorial_highlight" ||
    template.id === "warm_podcast" ||
    template.id === "soft_glow";
  const useGlow = Boolean(template.glow || template.animation === "glow");

  // BorderStyle=1 => pure floating text with NO background box!
  // Crisp thin dark outline + soft shadow gives premium readability on any video frame.
  const glowPrimary = "&H88FFFFFF";
  const glowAccent = hexToAssColor(template.accentColor, "58");

  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: ${playResX}
PlayResY: ${playResY}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: SoftCaption,${fontName},${fontSize},${primary},${accent},&H66000000,&H88000000,0,0,0,0,100,100,0.4,0,1,1.6,1.8,5,44,44,24,1
Style: SoftGlowHalo,${fontName},${fontSize},${glowPrimary},${glowAccent},${glowPrimary},&HFF000000,0,0,0,0,100,100,0.4,0,1,2.2,0,5,44,44,24,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const dialogueLines: string[] = [];

  for (const cue of cues) {
    const words =
      Array.isArray(cue.words) && cue.words.length > 0
        ? cue.words
        : distributeWordsProportionally(cue.text, cue.startSec, cue.endSec);

    if (words.length === 0) continue;

    for (let wi = 0; wi < words.length; wi++) {
      const wStart = words[wi].startSec;
      const wEnd =
        wi < words.length - 1
          ? Math.max(wStart + 0.06, words[wi + 1].startSec)
          : Math.max(wStart + 0.12, cue.endSec);

      const isFirst = wi === 0;
      const isLast = wi === words.length - 1;

      const motionTags =
        template.animation === "lift"
          ? isFirst
            ? `\\an5\\move(${anchorX},${anchorY + 12},${anchorX},${anchorY},0,180)\\fad(140,0)`
            : `\\an5\\pos(${anchorX},${anchorY})${isLast ? "\\fad(0,140)" : ""}`
          : template.animation === "fade"
            ? `\\an5\\pos(${anchorX},${anchorY})${isFirst ? "\\fad(160,0)" : ""}${isLast ? "\\fad(0,160)" : ""}`
            : isFirst
              ? `\\an5\\move(${anchorX},${anchorY + 8},${anchorX},${anchorY},0,150)\\fad(110,0)`
              : `\\an5\\pos(${anchorX},${anchorY})${isLast ? "\\fad(0,120)" : ""}`;

      // Optional soft ambient halo layer for Soft Glow (Layer 0 behind crisp Layer 1 text)
      if (useGlow) {
        const haloWords = words
          .map((token, idx) => {
            const safe = escapeAssText(token.text);
            if (idx === wi) {
              return `{\\b1\\c${glowAccent}\\3c${glowAccent}\\blur7\\t(0,75,\\fscx106\\fscy106)\\t(75,180,\\fscx100\\fscy100)}${safe}{\\b0\\fscx100\\fscy100}`;
            }
            if (idx < wi) {
              return `{\\c${glowPrimary}\\3c${glowPrimary}\\blur4}${safe}`;
            }
            return `{\\alpha&HC8&\\c&HFFFFFF&\\3c&HFFFFFF&\\blur2}${safe}{\\alpha&H00&}`;
          })
          .join(" ");

        dialogueLines.push(
          `Dialogue: 0,${formatAssClock(wStart)},${formatAssClock(wEnd)},SoftGlowHalo,,0,0,0,,{${motionTags}}${haloWords}`
        );
      }

      const renderedWords = words
        .map((token, idx) => {
          const safe = escapeAssText(token.text);
          if (idx === wi) {
            const scaleAmt = template.id === "soft_glow" ? 106 : template.id === "minimal_glass" ? 102 : 105;
            const boldOpen = isBoldTemplate ? "\\b1" : "";
            const boldClose = isBoldTemplate ? "\\b0" : "";
            return `{${boldOpen}\\c${accent}\\t(0,70,\\fscx${scaleAmt}\\fscy${scaleAmt})\\t(70,175,\\fscx100\\fscy100)}${safe}{${boldClose}\\fscx100\\fscy100\\c${primary}}`;
          }
          if (idx < wi) {
            return `{\\c${primary}}${safe}`;
          }
          return `{\\c${muted}}${safe}`;
        })
        .join(" ");

      dialogueLines.push(
        `Dialogue: 1,${formatAssClock(wStart)},${formatAssClock(wEnd)},SoftCaption,,0,0,0,,{${motionTags}}${renderedWords}`
      );
    }
  }

  fs.writeFileSync(outPath, header + dialogueLines.join("\n") + "\n", "utf8");
}

function escapeFfmpegFilterPath(filePath: string): string {
  return filePath
    .replace(/\\/g, "/")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'");
}

/**
 * Renders lightweight 720p MP4 with soft burned-in captions using -preset veryfast (laptop-friendly).
 */
export async function renderCaptionedClip(
  tools: ResolvedMediaTools,
  inputClipPath: string,
  assPath: string,
  outputPath: string,
  aspectRatio: "9:16" | "16:9" | "1:1"
): Promise<void> {
  if (!tools.ffmpegPath) throw new Error("ffmpeg is required to render captions.");
  const targetW = aspectRatio === "16:9" ? 1280 : 720;
  const targetH = aspectRatio === "9:16" ? 1280 : 720;
  const escapedAss = escapeFfmpegFilterPath(assPath);
  let fontsOpt = "";
  if (process.platform === "win32") {
    const assText = fs.readFileSync(assPath, "utf8");
    if (/[\u0900-\u097F]/.test(assText)) {
      // Copy ONLY Nirmala TTF into a tiny gitignored cache dir so libass scans in <0.1s
      // instead of scanning all 300+ fonts in C:\Windows\Fonts.
      const tinyFontDir = path.join(path.dirname(assPath), "_fonts");
      fs.mkdirSync(tinyFontDir, { recursive: true });
      for (const name of ["NIRMALA.TTF", "NIRMALAB.TTF"]) {
        const src = path.join("C:\\Windows\\Fonts", name);
        const dst = path.join(tinyFontDir, name);
        if (fs.existsSync(src) && !fs.existsSync(dst)) {
          fs.copyFileSync(src, dst);
        }
      }
      fontsOpt = `:fontsdir='${escapeFfmpegFilterPath(tinyFontDir)}'`;
    }
  }

  // Soft scale + center crop + burned ASS captions (fast & crisp; tiny fontsdir fixes Hindi instantly)
  const vf = `scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH},ass='${escapedAss}'${fontsOpt}`;

  const args = [
    "-y",
    "-i",
    inputClipPath,
    "-vf",
    vf,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "26",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-movflags",
    "+faststart",
    outputPath,
  ];

  await execFileAsync(tools.ffmpegPath, args, { timeout: 180_000, maxBuffer: 12 * 1024 * 1024 });
  if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
    throw new Error("Rendered video file is empty.");
  }
}
