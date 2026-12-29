import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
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
  ytdlpPath: string | null;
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

function scanPythonScriptsForYtDlp(): string[] {
  const candidates: string[] = [];
  if (process.platform === "win32") {
    const roots = [
      process.env.APPDATA ? path.join(process.env.APPDATA, "Python") : null,
      process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "Programs", "Python") : null,
      "C:\\Program Files",
    ].filter((r): r is string => Boolean(r));
    for (const root of roots) {
      try {
        if (!fs.existsSync(root)) continue;
        for (const entry of fs.readdirSync(root)) {
          if (!/^Python\d+/i.test(entry)) continue;
          const exe = path.join(root, entry, "Scripts", "yt-dlp.exe");
          if (fs.existsSync(exe)) candidates.push(exe);
        }
      } catch {
        // ignore unreadable directory
      }
    }
  } else {
    candidates.push(
      "/usr/local/bin/yt-dlp",
      "/usr/bin/yt-dlp",
      process.env.HOME ? path.join(process.env.HOME, ".local", "bin", "yt-dlp") : ""
    );
  }
  return candidates.filter(Boolean);
}

let cachedYtDlp: { mode: "binary" | "python"; path: string | null } | null = null;
let cachedYtDlpCheckedAt = 0;

function detectYtDlp(): { mode: "binary" | "python" | null; path: string | null } {
  if (cachedYtDlp) return cachedYtDlp;
  if (Date.now() - cachedYtDlpCheckedAt < 10_000 && cachedYtDlpCheckedAt > 0) {
    return { mode: null, path: null };
  }
  cachedYtDlpCheckedAt = Date.now();

  const binPath = findBinary("yt-dlp", "YTDLP_PATH", scanPythonScriptsForYtDlp());
  if (binPath) {
    cachedYtDlp = { mode: "binary", path: binPath };
    return cachedYtDlp;
  }

  for (const py of process.platform === "win32" ? ["python", "py"] : ["python3", "python"]) {
    try {
      execFileSync(py, ["-c", "import yt_dlp"], { stdio: "ignore", timeout: 30_000 });
      cachedYtDlp = { mode: "python", path: py };
      return cachedYtDlp;
    } catch {
      // try next interpreter
    }
  }
  return { mode: null, path: null };
}

export function resolveMediaTools(): ResolvedMediaTools {
  const ffmpegPath = findBinary("ffmpeg", "FFMPEG_PATH", [
    "D:\\ffmpeg-8.0.1-essentials_build\\bin\\ffmpeg.exe",
  ]);
  const ffprobePath = findBinary("ffprobe", "FFPROBE_PATH", [
    "D:\\ffmpeg-8.0.1-essentials_build\\bin\\ffprobe.exe",
  ]);
  const ytdlp = detectYtDlp();
  return {
    ffmpegPath,
    ffprobePath,
    ffmpegDir: ffmpegPath ? path.dirname(ffmpegPath) : null,
    ytdlpMode: ytdlp.mode,
    ytdlpPath: ytdlp.path,
    ffmpeg: Boolean(ffmpegPath),
    ffprobe: Boolean(ffprobePath),
    ytdlp: Boolean(ytdlp.mode),
  };
}

function ytDlpCommand(
  tools: ResolvedMediaTools,
  args: string[]
): { cmd: string; fullArgs: string[] } {
  const runtimeArgs = ["--js-runtimes", "node", "--no-update", ...args];
  return tools.ytdlpMode === "binary"
    ? { cmd: tools.ytdlpPath ?? "yt-dlp", fullArgs: runtimeArgs }
    : { cmd: tools.ytdlpPath ?? "python", fullArgs: ["-m", "yt_dlp", ...runtimeArgs] };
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
  endSec: number,
  preferredLang: "en" | "hi" = "en"
): Promise<Array<{ startSec: number; endSec: number; text: string }>> {
  if (!tools.ytdlpMode) return [];
  const subBase = path.join(workDir, "subs");
  const langOrder = preferredLang === "hi" ? ["hi", "en"] : ["en", "hi"];

  // Try one clean language code at a time (avoids YouTube 429 burst triggered by en.*,hi.* wildcards)
  for (const lang of langOrder) {
    const args = [
      "--skip-download",
      "--no-playlist",
      "--write-subs",
      "--write-auto-subs",
      "--sub-langs",
      lang,
      "--sub-format",
      "srt/vtt/best",
      "--convert-subs",
      "srt",
      ...(tools.ffmpegDir ? ["--ffmpeg-location", tools.ffmpegDir] : []),
      "-o",
      `${subBase}.%(ext)s`,
      sourceUrl,
    ];
    const { cmd, fullArgs } = ytDlpCommand(tools, args);
    try {
      await execFileAsync(cmd, fullArgs, { timeout: 35_000, maxBuffer: 8 * 1024 * 1024 });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[content-studio] YT caption fetch (${lang}) failed:`, msg.slice(0, 180));
      // Stop immediately if YouTube is rate-limiting anonymous subtitle fetches from this IP
      if (/429|Too Many Requests/i.test(msg)) break;
    }

    const files = fs
      .readdirSync(workDir)
      .filter((f) => f.startsWith("subs") && (f.endsWith(".srt") || f.endsWith(".vtt")));
    const picked =
      files.find((f) => new RegExp(`\\.${lang}\\.srt$`, "i").test(f)) ??
      files.find((f) => new RegExp(`\\.${lang}\\.vtt$`, "i").test(f)) ??
      files[0];
    if (picked) {
      const raw = fs.readFileSync(path.join(workDir, picked), "utf8");
      const parsed = parseSrtContent(raw);
      const shifted = shiftCuesToWindow(parsed, startSec, endSec);
      if (shifted.length > 0) return shifted;
    }
  }
  return [];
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
  const { cmd, fullArgs } = ytDlpCommand(tools, args);
  await execFileAsync(cmd, fullArgs, { timeout: 180_000, maxBuffer: 12 * 1024 * 1024 });

  if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
    throw new Error("Partial YouTube download produced no output file.");
  }
}

/**
 * Ultra-fast trim of a locally uploaded video file:
 * tries lossless stream copy first (~0.5-1s), falls back to ultrafast re-encode only if needed.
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
  const actualDuration = getAudioDurationSec(tools, inputPath, 0);

  // Instant fast-path: if the uploaded clip already starts at 0 and fits inside the requested
  // window, copy bytes directly instead of spawning ffmpeg on CPU-basic containers.
  if (
    startSec <= 0.25 &&
    actualDuration > 0 &&
    actualDuration <= endSec + 1.5 &&
    /\.mp4$/i.test(inputPath)
  ) {
    fs.copyFileSync(inputPath, outputPath);
    if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 16_000) {
      return;
    }
  }

  const copyArgs = [
    "-nostdin",
    "-y",
    "-ss",
    String(startSec),
    "-i",
    inputPath,
    "-t",
    String(duration),
    "-c",
    "copy",
    "-avoid_negative_ts",
    "make_zero",
    "-movflags",
    "+faststart",
    outputPath,
  ];
  try {
    await execFileAsync(tools.ffmpegPath, copyArgs, {
      timeout: 20_000,
      killSignal: "SIGKILL",
      maxBuffer: 4 * 1024 * 1024,
    });
    if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 16_000) {
      return;
    }
  } catch {
    // fallback to ultrafast re-encode below
  }

  const args = [
    "-nostdin",
    "-y",
    "-ss",
    String(startSec),
    "-i",
    inputPath,
    "-t",
    String(duration),
    "-vf",
    "scale='min(1280,iw)':-2",
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-threads",
    "2",
    "-crf",
    "25",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-movflags",
    "+faststart",
    outputPath,
  ];
  await execFileAsync(tools.ffmpegPath, args, {
    timeout: 60_000,
    killSignal: "SIGKILL",
    maxBuffer: 8 * 1024 * 1024,
  });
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
  workDir: string,
  mode: "transcribe" | "translit" | "codemix" | "translate" = "transcribe"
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
      "-codec:a",
      "libmp3lame",
      "-b:a",
      "48k",
      "-compression_level",
      "9",
      "-threads",
      "2",
      "-f",
      "segment",
      "-segment_time",
      "24",
      chunkPattern,
    ],
    { timeout: 240_000, maxBuffer: 8 * 1024 * 1024 }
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
    form.append("mode", mode);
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
  const allTextSamples = cues.map((c) => c.text).join(" ");
  const hasDevanagari = /[\u0900-\u097F]/.test(allTextSamples);
  // Windows uses Nirmala UI; Linux/Colab/HF Docker Space uses Noto Sans Devanagari (fonts-noto-core)
  const devanagariFont = process.platform === "win32" ? "Nirmala UI" : "Noto Sans Devanagari";
  const sansFallback = process.platform === "win32" ? "Segoe UI" : "DejaVu Sans";
  const serifFallback = process.platform === "win32" ? "Georgia" : "DejaVu Serif";
  const fontName = hasDevanagari ? devanagariFont : sansFallback;
  const anchorX = Math.round(playResX / 2);
  const anchorY =
    template.position === "middle"
      ? Math.round(playResY * 0.52)
      : aspectRatio === "9:16"
        ? Math.round(playResY * 0.78)
        : Math.round(playResY * 0.85);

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
Style: SoftCaption,${fontName},${fontSize},${primary},${accent},&H66000000,&H88000000,0,0,0,0,100,100,0,0,1,1.6,1.8,5,44,44,24,1
Style: SoftGlowHalo,${fontName},${fontSize},${glowPrimary},${glowAccent},${glowPrimary},&HFF000000,0,0,0,0,100,100,0,0,1,2.2,0,5,44,44,24,1
Style: CinemaSmall,${fontName},${aspectRatio === "16:9" ? 30 : 34},&H00FFFFFF,&H00FFFFFF,&H55000000,&H88000000,1,0,0,0,100,100,0,0,1,1.0,1.6,5,44,44,24,1
Style: CinemaHero,${fontName},${aspectRatio === "16:9" ? 72 : 84},&H003B3BFF,&H003B3BFF,&H44000000,&H88000000,1,0,0,0,100,100,0,0,1,0.8,0,5,24,24,24,1
Style: CinemaHeroHalo,${fontName},${aspectRatio === "16:9" ? 72 : 84},&H703B3BFF,&H703B3BFF,&H703B3BFF,&HFF000000,1,0,0,0,100,100,0,0,1,2.8,0,5,24,24,24,1
Style: RajSerifTop,${hasDevanagari ? devanagariFont : serifFallback},${aspectRatio === "16:9" ? 66 : 62},&H004DE4FF,&H004DE4FF,&H55000000,&H88000000,0,-1,0,0,100,100,0,0,1,0.6,1.2,5,36,36,24,1
Style: RajSerifTopHalo,${hasDevanagari ? devanagariFont : serifFallback},${aspectRatio === "16:9" ? 66 : 62},&H684DE4FF,&H684DE4FF,&H684DE4FF,&HFF000000,0,-1,0,0,100,100,0,0,1,2.6,0,5,36,36,24,1
Style: RajSansBot,${hasDevanagari ? devanagariFont : sansFallback},${aspectRatio === "16:9" ? 28 : 26},&H00FFFFFF,&H00FFFFFF,&H55000000,&H88000000,-1,0,0,0,100,100,0,0,1,0.6,1.1,5,36,36,24,1
Style: RajSansBotHalo,${hasDevanagari ? devanagariFont : sansFallback},${aspectRatio === "16:9" ? 28 : 26},&H70FFFFFF,&H70FFFFFF,&H70FFFFFF,&HFF000000,-1,0,0,0,100,100,0,0,1,2.2,0,5,36,36,24,1
Style: EdScript,${hasDevanagari ? devanagariFont : serifFallback},${aspectRatio === "16:9" ? 42 : 40},&H001D00F2,&H001D00F2,&H55000000,&H88000000,0,-1,0,0,100,100,0,0,1,0.8,1.5,7,28,28,24,1
Style: EdSansMid,${hasDevanagari ? devanagariFont : sansFallback},${aspectRatio === "16:9" ? 38 : 36},&H00FFFFFF,&H00FFFFFF,&H55000000,&H88000000,-1,0,0,0,100,100,0,0,1,1.0,1.6,7,28,28,24,1
Style: EdCondensed,${hasDevanagari ? devanagariFont : "BebasNeue"},${aspectRatio === "16:9" ? 82 : 76},&H002A1ED9,&H002A1ED9,&H44000000,&H88000000,-1,0,0,0,100,100,0,0,1,0.9,1.8,7,28,28,24,1
Style: EdPopItalic,${hasDevanagari ? devanagariFont : sansFallback},${aspectRatio === "16:9" ? 76 : 70},&H00FFFFFF,&H0000E6FF,&H55000000,&H88000000,-1,-1,0,0,100,100,0,0,1,1.2,2.0,5,28,28,24,1
Style: EdLineBold,${hasDevanagari ? devanagariFont : sansFallback},${aspectRatio === "16:9" ? 42 : 40},&H00FFFFFF,&H0000E6FF,&H55000000,&H88000000,-1,0,0,0,100,100,0,0,1,1.2,2.0,5,40,40,24,1
Style: EdLineItalic,${hasDevanagari ? devanagariFont : sansFallback},${aspectRatio === "16:9" ? 40 : 36},&H00FFFFFF,&H0028FFF0,&H55000000,&H88000000,-1,-1,0,0,100,100,0,0,1,1.2,2.0,5,40,40,24,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const dialogueLines: string[] = [];

  // ---- CINEMA STACK TEMPLATE (inspired strictly by refrence.mp4 caption craft:
  //      NO hook line, NO boxes — progressive white word reveal + staggered giant glowing red/yellow hero words!)
  if (template.id === "cinema_stack") {
    let heroCount = 0;

    cues.forEach((cue, cueIdx) => {
      const words =
        Array.isArray(cue.words) && cue.words.length > 0
          ? cue.words
          : distributeWordsProportionally(cue.text, cue.startSec, cue.endSec);
      if (words.length === 0) return;

      // Promote a cue to a giant staggered hero stack when it has an emphasis keyword
      // and either it's a hook cue or spaced nicely (~every 2nd-3rd phrase)
      const em = cue.emphasis?.trim() ?? "";
      const emIdx = em
        ? words.findIndex((w) =>
            w.text.replace(/[.,!?;:।]+/g, "").toLowerCase() ===
            em.replace(/[.,!?;:।]+/g, "").split(/\s+/)[0]?.toLowerCase()
          )
        : -1;
      const shouldBeHero =
        emIdx !== -1 && (cueIdx === 1 || cueIdx % 3 === 1 || words.length >= 4);

      if (shouldBeHero) {
        const beforeText = words
          .slice(0, emIdx)
          .map((w) => escapeAssText(w.text))
          .join(" ");
        const heroRaw = words[emIdx].text.replace(/[.,!?;:।]+$/g, "");
        const heroDisplay = /[\u0900-\u097F]/.test(heroRaw)
          ? escapeAssText(heroRaw)
          : escapeAssText(heroRaw.toUpperCase());
        const afterText = words
          .slice(emIdx + 1)
          .map((w) => escapeAssText(w.text))
          .join(" ");

        // Alternate soft glowing red (#FF3B3B) and warm glowing yellow (#FFE066)
        const isRed = heroCount % 2 === 0;
        heroCount += 1;
        const heroColor = isRed ? "&H003B3BFF" : "&H0066E0FF";
        const heroHaloColor = isRed ? "&H663B3BFF" : "&H6666E0FF";

        const cStart = formatAssClock(cue.startSec);
        const cEnd = formatAssClock(Math.max(cue.startSec + 0.35, cue.endSec));
        const heroY = anchorY;
        const topY = heroY - (aspectRatio === "16:9" ? 50 : 58);
        const botY = heroY + (aspectRatio === "16:9" ? 48 : 54);
        const topX = Math.max(120, anchorX - (aspectRatio === "16:9" ? 130 : 105));
        const botX = Math.min(playResX - 120, anchorX + (aspectRatio === "16:9" ? 120 : 90));

        // Top small white lead-in
        if (beforeText) {
          dialogueLines.push(
            `Dialogue: 2,${cStart},${cEnd},CinemaSmall,,0,0,0,,{\\an5\\move(${topX},${topY + 10},${topX},${topY},0,180)\\fad(130,140)}${beforeText}`
          );
        }

        // Giant hero keyword soft ambient halo (Layer 0)
        dialogueLines.push(
          `Dialogue: 0,${cStart},${cEnd},CinemaHeroHalo,,0,0,0,,{\\an5\\pos(${anchorX},${heroY})\\c${heroHaloColor}\\3c${heroHaloColor}\\blur8\\t(0,95,\\fscx108\\fscy108)\\t(95,210,\\fscx100\\fscy100)\\fad(100,150)}${heroDisplay}`
        );

        // Giant hero keyword crisp core (Layer 1)
        dialogueLines.push(
          `Dialogue: 1,${cStart},${cEnd},CinemaHero,,0,0,0,,{\\an5\\pos(${anchorX},${heroY})\\c${heroColor}\\t(0,95,\\fscx108\\fscy108)\\t(95,210,\\fscx100\\fscy100)\\fad(100,150)}${heroDisplay}`
        );

        // Bottom small white follow-up
        if (afterText) {
          const afterStart = formatAssClock(
            Math.max(cue.startSec, Math.min(cue.endSec - 0.25, words[emIdx].startSec + 0.08))
          );
          dialogueLines.push(
            `Dialogue: 2,${afterStart},${cEnd},CinemaSmall,,0,0,0,,{\\an5\\move(${botX},${botY + 10},${botX},${botY},0,180)\\fad(140,140)}${afterText}`
          );
        }
        return;
      }

      // Normal phrases: soft progressive word-by-word WHITE reveal (matches refrence.mp4: "Jab" -> "sahi aap" -> full line!)
      for (let wi = 0; wi < words.length; wi++) {
        const wStart = words[wi].startSec;
        const wEnd =
          wi < words.length - 1
            ? Math.max(wStart + 0.06, words[wi + 1].startSec)
            : Math.max(wStart + 0.14, cue.endSec);
        const isFirst = wi === 0;
        const isLast = wi === words.length - 1;
        const visibleText = words
          .slice(0, wi + 1)
          .map((t) => escapeAssText(t.text))
          .join(" ");
        const motion = isFirst
          ? `\\an5\\move(${anchorX},${anchorY + 8},${anchorX},${anchorY},0,160)\\fad(110,0)`
          : `\\an5\\pos(${anchorX},${anchorY})${isLast ? "\\fad(0,140)" : ""}`;

        // Gentle white ambient glow halo behind crisp white text
        dialogueLines.push(
          `Dialogue: 0,${formatAssClock(wStart)},${formatAssClock(wEnd)},CinemaSmall,,0,0,0,,{${motion}\\c&H99FFFFFF&\\3c&H99FFFFFF&\\blur4\\bord1.8\\shad0}${visibleText}`
        );
        dialogueLines.push(
          `Dialogue: 1,${formatAssClock(wStart)},${formatAssClock(wEnd)},CinemaSmall,,0,0,0,,{${motion}}${visibleText}`
        );
      }
    });

    fs.writeFileSync(outPath, header + dialogueLines.join("\n") + "\n", "utf8");
    return;
  }

  // ---- RAJ SERIF GLOW (Video 2: glowing yellow italic serif Line 1 + crisp glowing white sans Line 2,
  //      smooth ghost -> bright word-by-word alpha fade-in, zero boxes)
  if (template.id === "raj_serif_glow") {
    const centerY = aspectRatio === "16:9" ? Math.round(playResY * 0.72) : Math.round(playResY * 0.62);
    const lineGap = aspectRatio === "16:9" ? 40 : 38;
    const topY = centerY - Math.round(lineGap * 0.45);
    const botY = centerY + Math.round(lineGap * 0.55);

    const buildFadedWords = (
      slice: TimedWord[],
      cueStartSec: number,
      ghostAlpha: string,
      targetAlpha: string,
      isHalo: boolean
    ) => {
      return slice
        .map((w, idx) => {
          const safe = escapeAssText(w.text);
          const relStart = Math.max(0, Math.round((w.startSec - cueStartSec) * 1000));
          const fadeMs = 175;
          const relEnd = relStart + fadeMs;
          // Word 0 starts softly fading right at cue start; later words wait at ghost opacity until spoken
          const startAt = idx === 0 ? 0 : relStart;
          const endAt = idx === 0 ? Math.min(fadeMs, Math.max(80, relEnd)) : relEnd;
          const blurTag = isHalo ? "\\blur8" : "";
          return `{\\alpha${ghostAlpha}${blurTag}\\t(${startAt},${endAt},\\alpha${targetAlpha})}${safe}`;
        })
        .join(" ");
    };

    for (const cue of cues) {
      const words =
        Array.isArray(cue.words) && cue.words.length > 0
          ? cue.words
          : distributeWordsProportionally(cue.text, cue.startSec, cue.endSec);
      if (words.length === 0) continue;

      // Split into graceful 2-line lockup (<=3 words and <=17 chars on Line 1, matching Video 2)
      let splitIdx = 1;
      if (words.length >= 2) {
        let charCount = words[0].text.length;
        const maxTopWords = Math.min(3, words.length - 1);
        for (let k = 1; k < maxTopWords; k++) {
          if (charCount + 1 + words[k].text.length <= 16) {
            charCount += 1 + words[k].text.length;
            splitIdx = k + 1;
          } else {
            break;
          }
        }
      }
      if (words.length === 1) {
        splitIdx = 1;
      }

      const topWords = words.slice(0, splitIdx);
      const botWords = words.slice(splitIdx);
      const cStart = formatAssClock(cue.startSec);
      const cEnd = formatAssClock(Math.max(cue.startSec + 0.35, cue.endSec));

      // Line 1: big glowing yellow italic serif
      const topPosY = botWords.length > 0 ? topY : centerY;
      const topHaloTxt = buildFadedWords(topWords, cue.startSec, "&HFF&", "&H70&", true);
      const topCoreTxt = buildFadedWords(topWords, cue.startSec, "&HCF&", "&H00&", false);
      dialogueLines.push(
        `Dialogue: 0,${cStart},${cEnd},RajSerifTopHalo,,0,0,0,,{\\an5\\pos(${anchorX},${topPosY})\\fad(0,130)}${topHaloTxt}`
      );
      dialogueLines.push(
        `Dialogue: 1,${cStart},${cEnd},RajSerifTop,,0,0,0,,{\\an5\\pos(${anchorX},${topPosY})\\fad(0,130)}${topCoreTxt}`
      );

      // Line 2: compact glowing white bold sans tucked right below Line 1
      if (botWords.length > 0) {
        const botHaloTxt = buildFadedWords(botWords, cue.startSec, "&HFF&", "&H7A&", true);
        const botCoreTxt = buildFadedWords(botWords, cue.startSec, "&HD4&", "&H00&", false);
        dialogueLines.push(
          `Dialogue: 0,${cStart},${cEnd},RajSansBotHalo,,0,0,0,,{\\an5\\pos(${anchorX},${botY})\\fad(0,130)}${botHaloTxt}`
        );
        dialogueLines.push(
          `Dialogue: 1,${cStart},${cEnd},RajSansBot,,0,0,0,,{\\an5\\pos(${anchorX},${botY})\\fad(0,130)}${botCoreTxt}`
        );
      }
    }

    fs.writeFileSync(outPath, header + dialogueLines.join("\n") + "\n", "utf8");
    return;
  }

  // ---- EDITORIAL KINETIC (Video 1: rotates across 4 handcrafted lockups —
  //      balanced mixed-font stack, horizontal two-tone line, big italic single-word pop, all-caps italic line)
  if (template.id === "editorial_kinetic") {
    const isDevanagariAll = /[\u0900-\u097F]/.test(allTextSamples);
    const centerY = aspectRatio === "16:9" ? Math.round(playResY * 0.56) : Math.round(playResY * 0.62);
    // Keep mixed-font stack comfortably inside the video frame — centered for 9:16/1:1, balanced left-third for 16:9
    const stackCenterX = aspectRatio === "16:9" ? Math.round(playResX * 0.25) : anchorX;
    const stackTopY = aspectRatio === "16:9" ? Math.round(playResY * 0.36) : Math.round(playResY * 0.56);
    const stackAlign = aspectRatio === "16:9" ? 4 : 5;
    const STOPWORDS = new Set([
      "a", "an", "the", "on", "in", "at", "to", "of", "for", "and", "or", "but",
      "is", "am", "are", "was", "were", "be", "my", "your", "our", "his", "her",
      "it", "its", "this", "that", "with", "as", "by", "from", "so", "if",
      "ki", "ke", "ka", "ko", "se", "me", "mein", "hai", "hain", "tha", "the", "ho", "toh", "bhi", "pe", "par",
    ]);

    cues.forEach((cue, cueIdx) => {
      const words =
        Array.isArray(cue.words) && cue.words.length > 0
          ? cue.words
          : distributeWordsProportionally(cue.text, cue.startSec, cue.endSec);
      if (words.length === 0) return;

      const cStart = formatAssClock(cue.startSec);
      const cEnd = formatAssClock(Math.max(cue.startSec + 0.35, cue.endSec));
      const mode = cueIdx % 4;
      const em = cue.emphasis?.trim().toLowerCase() ?? "";
      const emFirstWord = em.split(/\s+/)[0]?.replace(/[.,!?;:।]+/g, "") ?? "";

      // Mode 0: Balanced Mixed-Font Editorial Stack (script/italic accent + bold sans + Bebas Neue punch word)
      if (mode === 0 && words.length >= 2) {
        // Pick the strongest meaningful punch word (emphasis if present, else longest non-stopword)
        let punchIdx = words.length - 1;
        const emIdx = emFirstWord
          ? words.findIndex(
              (w) => w.text.replace(/[.,!?;:।]+/g, "").toLowerCase() === emFirstWord
            )
          : -1;
        if (emIdx >= 1) {
          punchIdx = emIdx;
        } else {
          let bestScore = -1;
          for (let i = 1; i < words.length; i++) {
            const clean = words[i].text.replace(/[.,!?;:।]+/g, "").toLowerCase();
            if (!clean || STOPWORDS.has(clean)) continue;
            const score = clean.length + (i === words.length - 1 ? 0.5 : 0);
            if (score >= bestScore) {
              bestScore = score;
              punchIdx = i;
            }
          }
        }

        const line1 = words[0];
        const punchWord = words[punchIdx];
        const midWords = words.slice(1, punchIdx);
        const tailWords = words.slice(punchIdx + 1);

        const accentRed = cueIdx % 8 === 0;
        const l1Color = accentRed ? "&H001D00F2" : "&H003CE8F0"; // crimson or lemon-yellow
        const punchColor = accentRed ? "&H0037AFD4" : "&H002A1ED9"; // warm gold or crimson
        const l1Font = isDevanagariAll ? devanagariFont : accentRed ? serifFallback : process.platform === "win32" ? "French Script MT" : serifFallback;
        const l1Size = isDevanagariAll ? 38 : accentRed ? 40 : 54;

        const baseAnchorX = stackCenterX;
        const lineStep1 = aspectRatio === "16:9" ? 44 : 40;
        const lineStep2 = aspectRatio === "16:9" ? 48 : 44;

        // Line 1 (script / italic accent)
        dialogueLines.push(
          `Dialogue: 2,${cStart},${cEnd},EdScript,,0,0,0,,{\\an${stackAlign}\\fn${l1Font}\\fs${l1Size}\\c${l1Color}\\move(${baseAnchorX},${stackTopY + 10},${baseAnchorX},${stackTopY},0,180)\\fad(120,140)}${escapeAssText(line1.text)}`
        );

        // Line 2 (middle connecting words)
        let punchY = stackTopY + lineStep1;
        if (midWords.length > 0) {
          const midStart = formatAssClock(Math.max(cue.startSec, midWords[0].startSec));
          const midText = midWords.map((w) => escapeAssText(w.text)).join(" ");
          dialogueLines.push(
            `Dialogue: 2,${midStart},${cEnd},EdSansMid,,0,0,0,,{\\an${stackAlign}\\c&H00D6E4FC&\\move(${baseAnchorX},${punchY + 8},${baseAnchorX},${punchY},0,160)\\fad(100,140)}${midText}`
          );
          punchY += lineStep2;
        }

        // Line 3 (tall condensed Bebas Neue uppercase punch word)
        const pStart = formatAssClock(Math.max(cue.startSec, Math.min(cue.endSec - 0.35, punchWord.startSec)));
        const pRaw = punchWord.text.replace(/[.,!?;:।]+$/g, "");
        const pDisplay = /[\u0900-\u097F]/.test(pRaw)
          ? escapeAssText(pRaw)
          : escapeAssText(pRaw.toUpperCase());
        dialogueLines.push(
          `Dialogue: 3,${pStart},${cEnd},EdCondensed,,0,0,0,,{\\an${stackAlign}\\c${punchColor}\\move(${baseAnchorX},${punchY + 12},${baseAnchorX},${punchY},0,160)\\t(0,90,\\fscx106\\fscy106)\\t(90,190,\\fscx100\\fscy100)\\fad(90,140)}${pDisplay}`
        );
        if (tailWords.length > 0) {
          const tailStart = formatAssClock(Math.max(cue.startSec, Math.min(cue.endSec - 0.25, tailWords[0].startSec)));
          const tailY = punchY + (aspectRatio === "16:9" ? 50 : 48);
          const tailText = tailWords.map((w) => escapeAssText(w.text)).join(" ");
          dialogueLines.push(
            `Dialogue: 2,${tailStart},${cEnd},EdSansMid,,0,0,0,,{\\an${stackAlign}\\c&H00D6E4FC&\\move(${baseAnchorX},${tailY + 8},${baseAnchorX},${tailY},0,150)\\fad(100,140)}${tailText}`
          );
        }
        return;
      }

      // Mode 1: Clean Horizontal Bold Two-Tone Line ("one real day every day")
      if (mode === 1) {
        const splitAt = Math.max(1, Math.ceil(words.length / 2));
        const lineText = words
          .map((w, idx) => {
            const safe = escapeAssText(w.text);
            const relStart = Math.max(0, Math.round((w.startSec - cue.startSec) * 1000));
            const endAt = relStart + 110;
            const col = idx >= splitAt ? "&H0000E6FF" : "&H00FFFFFF";
            return idx === 0
              ? `{\\c${col}}${safe}`
              : `{\\alpha&HC0&\\c${col}\\t(${relStart},${endAt},\\alpha&H00&)}${safe}`;
          })
          .join(" ");
        dialogueLines.push(
          `Dialogue: 2,${cStart},${cEnd},EdLineBold,,0,0,0,,{\\an5\\pos(${anchorX},${centerY})\\fad(90,130)}${lineText}`
        );
        return;
      }

      // Mode 2: Big Italic Single-Word Center Pop ("PHILOSOPHY", "MAKE", "REAL")
      if (mode === 2) {
        const midWordIdx = Math.floor(words.length / 2);
        words.forEach((w, idx) => {
          const wStart = formatAssClock(w.startSec);
          const wEnd = formatAssClock(
            idx < words.length - 1
              ? Math.max(w.startSec + 0.08, words[idx + 1].startSec)
              : Math.max(w.startSec + 0.18, cue.endSec)
          );
          const raw = w.text.replace(/[.,!?;:।]+$/g, "");
          const display = /[\u0900-\u097F]/.test(raw)
            ? escapeAssText(raw)
            : escapeAssText(raw.toUpperCase());
          const isPunch =
            (emFirstWord && raw.toLowerCase() === emFirstWord) ||
            (!emFirstWord && idx === midWordIdx);
          const col = isPunch ? "&H0000E6FF" : "&H00EFEFEF";
          dialogueLines.push(
            `Dialogue: 2,${wStart},${wEnd},EdPopItalic,,0,0,0,,{\\an5\\pos(${anchorX},${centerY})\\c${col}\\t(0,75,\\fscx105\\fscy105)\\t(75,160,\\fscx100\\fscy100)\\fad(60,55)}${display}`
          );
        });
        return;
      }

      // Mode 3: All-Caps Italic Line with lime-yellow highlight sweep ("KOI KUCH BHI BOL RAHA HAIN")
      const hiStart = Math.max(0, Math.floor(words.length * 0.2));
      const hiEnd = Math.min(words.length - 1, Math.ceil(words.length * 0.65));
      for (let wi = 0; wi < words.length; wi++) {
        const wStart = formatAssClock(words[wi].startSec);
        const wEnd = formatAssClock(
          wi < words.length - 1
            ? Math.max(words[wi].startSec + 0.06, words[wi + 1].startSec)
            : Math.max(words[wi].startSec + 0.14, cue.endSec)
        );
        const rendered = words
          .map((token, idx) => {
            const raw = token.text;
            const txt = /[\u0900-\u097F]/.test(raw)
              ? escapeAssText(raw)
              : escapeAssText(raw.toUpperCase());
            const isActiveBand = idx === wi || (idx >= hiStart && idx <= hiEnd && idx <= wi);
            const col = isActiveBand ? "&H0028FFF0" : idx < wi ? "&H00FFFFFF" : "&H00B5BBC4";
            return `{\\c${col}}${txt}`;
          })
          .join(" ");
        const fade = wi === 0 ? "\\fad(100,0)" : wi === words.length - 1 ? "\\fad(0,130)" : "";
        dialogueLines.push(
          `Dialogue: 2,${wStart},${wEnd},EdLineItalic,,0,0,0,,{\\an5\\pos(${anchorX},${centerY})${fade}}${rendered}`
        );
      }
    });

    fs.writeFileSync(outPath, header + dialogueLines.join("\n") + "\n", "utf8");
    return;
  }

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

export type FramingMode = "auto" | "track" | "split" | "center";

export interface FramingPlan {
  resolvedMode: "track" | "split" | "center";
  frameWidth: number;
  frameHeight: number;
  faceCount: number;
  trackCenterX: number;
  splitCentersX: [number, number] | null;
}

export interface InspectedVideoMeta {
  title: string;
  durationSec: number | null;
  thumbnailUrl: string | null;
  uploader: string | null;
  chapters: Array<{ title: string; startSec: number; endSec: number }>;
}

/**
 * Fast metadata inspection for YouTube links (NO video download!).
 */
export async function inspectYouTubeUrl(
  tools: ResolvedMediaTools,
  sourceUrl: string
): Promise<InspectedVideoMeta> {
  if (!tools.ytdlpMode) {
    throw new Error("yt-dlp is required to inspect YouTube URLs.");
  }
  const args = [
    "--dump-single-json",
    "--no-download",
    "--no-playlist",
    sourceUrl,
  ];
  const { cmd, fullArgs } = ytDlpCommand(tools, args);
  const { stdout } = await execFileAsync(cmd, fullArgs, {
    timeout: 25_000,
    maxBuffer: 10 * 1024 * 1024,
  });
  const info = JSON.parse(stdout) as {
    title?: string;
    duration?: number;
    thumbnail?: string;
    uploader?: string;
    chapters?: Array<{ title?: string; start_time?: number; end_time?: number }>;
  };
  const durationSec =
    typeof info.duration === "number" && Number.isFinite(info.duration) && info.duration > 0
      ? Math.round(info.duration)
      : null;
  const chapters = Array.isArray(info.chapters)
    ? info.chapters
        .filter((c) => typeof c.start_time === "number" && typeof c.end_time === "number")
        .slice(0, 16)
        .map((c) => ({
          title: String(c.title ?? "Chapter").slice(0, 48),
          startSec: Math.max(0, Math.round(c.start_time ?? 0)),
          endSec: Math.max(1, Math.round(c.end_time ?? durationSec ?? 60)),
        }))
    : [];

  return {
    title: String(info.title ?? "YouTube Video").slice(0, 120),
    durationSec,
    thumbnailUrl: typeof info.thumbnail === "string" ? info.thumbnail : null,
    uploader: typeof info.uploader === "string" ? info.uploader : null,
    chapters,
  };
}

/**
 * Lightweight CPU OpenCV face detection for single-speaker follow or 2-speaker podcast split.
 */
export async function analyzeFraming(
  clipPath: string,
  requestedMode: FramingMode
): Promise<FramingPlan> {
  const fallback: FramingPlan = {
    resolvedMode: requestedMode === "split" ? "split" : "center",
    frameWidth: 1280,
    frameHeight: 720,
    faceCount: 0,
    trackCenterX: 0.5,
    splitCentersX: requestedMode === "split" ? [0.28, 0.72] : null,
  };
  if (requestedMode === "center" || !fs.existsSync(clipPath)) {
    return fallback;
  }
  const hereDir = path.dirname(fileURLToPath(import.meta.url));
  const scriptCandidates = [
    path.resolve(hereDir, "reframe.py"),
    path.resolve(hereDir, "../src/content-studio/reframe.py"),
    path.resolve(process.cwd(), "packages/server/src/content-studio/reframe.py"),
    path.resolve(process.cwd(), "src/content-studio/reframe.py"),
  ];
  const scriptPath = scriptCandidates.find((p) => fs.existsSync(p));
  if (!scriptPath) {
    return fallback;
  }
  const pyBin = process.platform === "win32" ? "python" : "python3";
  try {
    const { stdout } = await execFileAsync(pyBin, [scriptPath, clipPath, requestedMode], {
      timeout: 25_000,
      maxBuffer: 2 * 1024 * 1024,
    });
    const parsed = JSON.parse(stdout.trim()) as FramingPlan;
    if (parsed && (parsed.resolvedMode === "track" || parsed.resolvedMode === "split" || parsed.resolvedMode === "center")) {
      return parsed;
    }
  } catch (err) {
    console.warn("[content-studio] reframe.py failed:", err instanceof Error ? err.message : err);
  }
  return fallback;
}

/**
 * Renders lightweight 720p MP4 with smart framing (center / face-track / podcast split)
 * and soft burned-in captions using -preset veryfast (laptop-friendly).
 */
export async function renderCaptionedClip(
  tools: ResolvedMediaTools,
  inputClipPath: string,
  assPath: string,
  outputPath: string,
  aspectRatio: "9:16" | "16:9" | "1:1",
  framing?: FramingPlan,
  templateId?: string
): Promise<void> {
  if (!tools.ffmpegPath) throw new Error("ffmpeg is required to render captions.");
  const targetW = aspectRatio === "16:9" ? 1280 : 720;
  const targetH = aspectRatio === "9:16" ? 1280 : 720;
  const escapedAss = escapeFfmpegFilterPath(assPath);
  let fontsOpt = "";
  if (process.platform === "win32" && fs.existsSync(assPath)) {
    const assText = fs.readFileSync(assPath, "utf8");
    const neededFonts = new Set<string>();
    if (/[\u0900-\u097F]/.test(assText)) {
      neededFonts.add("NIRMALA.TTF");
      neededFonts.add("NIRMALAB.TTF");
    }
    if (templateId === "raj_serif_glow") {
      neededFonts.add("georgia.ttf");
      neededFonts.add("georgiai.ttf");
      neededFonts.add("georgiaz.ttf");
      neededFonts.add("segoeuib.ttf");
    }
    if (templateId === "editorial_kinetic") {
      neededFonts.add("BebasNeue Bold.otf");
      neededFonts.add("BebasNeue-Regular.ttf");
      neededFonts.add("FRSCRIPT.TTF");
      neededFonts.add("georgiai.ttf");
      neededFonts.add("segoeuib.ttf");
      neededFonts.add("segoeuiz.ttf");
    }
    if (neededFonts.size > 0) {
      const tinyFontDir = path.join(path.dirname(assPath), "_fonts");
      fs.mkdirSync(tinyFontDir, { recursive: true });
      for (const name of neededFonts) {
        const src = path.join("C:\\Windows\\Fonts", name);
        const dst = path.join(tinyFontDir, name);
        if (fs.existsSync(src) && !fs.existsSync(dst)) {
          fs.copyFileSync(src, dst);
        }
      }
      fontsOpt = `:fontsdir='${escapeFfmpegFilterPath(tinyFontDir)}'`;
    }
  } else if (fs.existsSync(assPath)) {
    // Linux / Google Colab / Hugging Face Docker Space Devanagari font fallback
    const assText = fs.readFileSync(assPath, "utf8");
    if (/[\u0900-\u097F]/.test(assText)) {
      const linuxFontCandidates = [
        "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf",
        "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Bold.ttf",
        "/usr/share/fonts/opentype/noto/NotoSansDevanagari-Regular.otf",
        "/usr/share/fonts/opentype/noto/NotoSansDevanagari-Bold.otf",
      ];
      const available = linuxFontCandidates.filter((p) => fs.existsSync(p));
      if (available.length > 0) {
        const tinyFontDir = path.join(path.dirname(assPath), "_fonts");
        fs.mkdirSync(tinyFontDir, { recursive: true });
        for (const src of available) {
          const dst = path.join(tinyFontDir, path.basename(src));
          if (!fs.existsSync(dst)) fs.copyFileSync(src, dst);
        }
        fontsOpt = `:fontsdir='${escapeFfmpegFilterPath(tinyFontDir)}'`;
      }
    }
  }

  // Always use :shaping=complex when libass renders Indic/Devanagari matras cleanly
  const assFilter = fs.existsSync(assPath) ? `,ass='${escapedAss}'${fontsOpt}:shaping=complex` : "";

  let args: string[];

  if (aspectRatio === "9:16" && framing?.resolvedMode === "split" && framing.splitCentersX) {
    // 2-speaker Podcast Split View: stack left speaker (top 720x640) + right speaker (bottom 720x640)
    const halfH = Math.floor(targetH / 2);
    const [leftCx, rightCx] = framing.splitCentersX;
    const srcW = framing.frameWidth || 1280;
    const srcH = framing.frameHeight || 720;
    const tileScale = Math.max(targetW / srcW, halfH / srcH);
    const scaledW = Math.max(targetW, Math.round(srcW * tileScale / 2) * 2);
    const scaledH = Math.max(halfH, Math.round(srcH * tileScale / 2) * 2);
    const maxCropX = Math.max(0, scaledW - targetW);
    const topX = Math.round(Math.max(0, Math.min(maxCropX, leftCx * scaledW - targetW / 2)));
    const botX = Math.round(Math.max(0, Math.min(maxCropX, rightCx * scaledW - targetW / 2)));
    const cropY = Math.round(Math.max(0, (scaledH - halfH) / 2));

    const filterComplex =
      `[0:v]scale=${scaledW}:${scaledH},split=2[vtop][vbot];` +
      `[vtop]crop=${targetW}:${halfH}:${topX}:${cropY}[top];` +
      `[vbot]crop=${targetW}:${halfH}:${botX}:${cropY}[bot];` +
      `[top][bot]vstack=inputs=2${assFilter}[vout]`;

    args = [
      "-y",
      "-i",
      inputClipPath,
      "-filter_complex",
      filterComplex,
      "-map",
      "[vout]",
      "-map",
      "0:a?",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-crf",
      "24",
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
  } else {
    let vf: string;
    if (aspectRatio === "9:16" && framing?.resolvedMode === "track") {
      const srcW = framing.frameWidth || 1280;
      const srcH = framing.frameHeight || 720;
      const scaleFactor = Math.max(targetW / srcW, targetH / srcH);
      const scaledW = Math.max(targetW, Math.round(srcW * scaleFactor / 2) * 2);
      const scaledH = Math.max(targetH, Math.round(srcH * scaleFactor / 2) * 2);
      const maxX = Math.max(0, scaledW - targetW);
      const cropX = Math.round(Math.max(0, Math.min(maxX, framing.trackCenterX * scaledW - targetW / 2)));
      const cropY = Math.round(Math.max(0, (scaledH - targetH) / 2));
      vf = `scale=${scaledW}:${scaledH},crop=${targetW}:${targetH}:${cropX}:${cropY}${assFilter}`;
    } else {
      vf = `scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH}${assFilter}`;
    }

    args = [
      "-nostdin",
      "-y",
      "-i",
      inputClipPath,
      "-vf",
      vf,
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-crf",
      "24",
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
  }

  await execFileAsync(tools.ffmpegPath, args, {
    timeout: 420_000,
    killSignal: "SIGKILL",
    maxBuffer: 12 * 1024 * 1024,
  });
  if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
    throw new Error("Rendered video file is empty.");
  }
}
