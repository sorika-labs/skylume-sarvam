import { execFileSync } from "node:child_process";

/**
 * Pipeline utilities modeled on D:\skylume:
 * - autoclip-main/backend/services/studio/jobs_parts/ingest.py
 *   (yt-dlp download_ranges + force_keyframes_at_cuts so ONLY the selected window downloads)
 * - supoclip-main/backend/src/youtube_source.py
 *   (parse_clock + range validation)
 */

export interface MediaToolsStatus {
  ffmpeg: boolean;
  ffprobe: boolean;
  ytdlp: boolean;
}

export interface RangeDownloadSpec {
  startSec: number;
  endSec: number;
  durationSec: number;
  startLabel: string;
  endLabel: string;
  ytDlpArgs: string[];
  commandPreview: string;
}

export interface TimedWord {
  text: string;
  startSec: number;
  endSec: number;
}

export interface TimedCue {
  id: string;
  startSec: number;
  endSec: number;
  startLabel: string;
  endLabel: string;
  text: string;
  emphasis: string;
  overlayType: "caption" | "hook" | "stat" | "callout";
  note: string;
  words?: TimedWord[];
}

/**
 * Groups word-level timestamps into calm, readable caption lines (3-5 words max),
 * breaking on natural pauses (>0.55s) or sentence punctuation.
 * Keeps EXACT spoken words and EXACT millisecond timestamps intact.
 */
export function groupWordsIntoCues(
  words: TimedWord[],
  maxWordsPerLine = 4
): TimedCue[] {
  const cleaned = words
    .map((w) => ({
      text: w.text.trim(),
      startSec: Math.max(0, w.startSec),
      endSec: Math.max(w.startSec + 0.06, w.endSec),
    }))
    .filter((w) => w.text.length > 0);

  if (cleaned.length === 0) return [];

  const groups: TimedWord[][] = [];
  let current: TimedWord[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const word = cleaned[i];
    const prev = current[current.length - 1];
    const pause = prev ? word.startSec - prev.endSec : 0;
    const endedSentence = prev ? /[.!?।,;:]$/.test(prev.text) : false;

    if (
      current.length > 0 &&
      (current.length >= maxWordsPerLine || pause > 0.55 || (endedSentence && current.length >= 2))
    ) {
      groups.push(current);
      current = [];
    }
    current.push(word);
  }
  if (current.length > 0) groups.push(current);

  return groups.map((group, idx) => {
    const startSec = group[0].startSec;
    const endSec = Math.max(startSec + 0.25, group[group.length - 1].endSec);
    return {
      id: `cue_${idx + 1}`,
      startSec,
      endSec,
      startLabel: formatClock(startSec),
      endLabel: formatClock(endSec),
      text: group.map((w) => w.text).join(" "),
      emphasis: "",
      overlayType: idx === 0 ? "hook" : "caption",
      note: "",
      words: group,
    };
  });
}

/**
 * Estimates character-proportional word timestamps inside a known SRT/segment window
 * when exact word timestamps aren't provided. Tracks speech cadence far better than equal splits.
 */
export function distributeWordsProportionally(
  text: string,
  startSec: number,
  endSec: number
): TimedWord[] {
  const tokens = text
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return [];
  const duration = Math.max(0.25, endSec - startSec);
  const weights = tokens.map((t) => Math.max(2, t.replace(/[^a-zA-Z0-9\u0900-\u097F]/g, "").length));
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  let cursor = startSec;
  return tokens.map((token, i) => {
    const slice = (weights[i] / totalWeight) * duration;
    const wordStart = cursor;
    const wordEnd = i === tokens.length - 1 ? endSec : cursor + slice;
    cursor = wordEnd;
    return { text: token, startSec: wordStart, endSec: Math.max(wordStart + 0.05, wordEnd) };
  });
}

function hasBinary(bin: string): boolean {
  try {
    const checker = process.platform === "win32" ? "where" : "which";
    execFileSync(checker, [bin], { stdio: "ignore", timeout: 2000 });
    return true;
  } catch {
    return false;
  }
}

export function detectMediaTools(): MediaToolsStatus {
  return {
    ffmpeg: hasBinary("ffmpeg"),
    ffprobe: hasBinary("ffprobe"),
    ytdlp: hasBinary("yt-dlp"),
  };
}

export function parseClock(value: string | number | undefined): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!trimmed.includes(":")) {
    const n = Number(trimmed);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  const parts = trimmed.split(":").map((p) => Number(p.trim()));
  if (parts.some((p) => !Number.isFinite(p) || p < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

export function formatClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function isYouTubeUrl(url: string): boolean {
  return /(?:youtube\.com|youtu\.be)\//i.test(url.trim());
}

/**
 * Builds exact partial-window yt-dlp args — NEVER downloads the full video.
 */
export function buildRangeDownloadSpec(
  sourceUrl: string,
  startSec: number,
  endSec: number
): RangeDownloadSpec {
  const start = Math.max(0, Math.floor(startSec));
  const end = Math.max(start + 1, Math.floor(endSec));
  const startLabel = formatClock(start);
  const endLabel = formatClock(end);
  const section = `*${startLabel}-${endLabel}`;
  const ytDlpArgs = [
    "--download-sections",
    section,
    "--force-keyframes-at-cuts",
    "--write-subs",
    "--write-auto-subs",
    "--sub-format",
    "srt/vtt",
    "-f",
    "bv*[height<=1080]+ba/b[height<=1080]/best",
    "--merge-output-format",
    "mp4",
    sourceUrl || "<youtube-url>",
  ];
  return {
    startSec: start,
    endSec: end,
    durationSec: end - start,
    startLabel,
    endLabel,
    ytDlpArgs,
    commandPreview: `yt-dlp ${ytDlpArgs.map((a) => (a.includes(" ") || a.includes("*") ? `"${a}"` : a)).join(" ")}`,
  };
}

/**
 * Shifts raw SRT/transcript timestamps onto the selected clip window's local clock (0..duration).
 */
export function shiftCuesToWindow(
  cues: Array<{ startSec: number; endSec: number; text: string }>,
  windowStartSec: number,
  windowEndSec: number
): Array<{ startSec: number; endSec: number; text: string }> {
  return cues
    .filter((c) => c.endSec > windowStartSec && c.startSec < windowEndSec)
    .map((c) => ({
      startSec: Math.max(0, c.startSec - windowStartSec),
      endSec: Math.max(0.2, Math.min(windowEndSec - windowStartSec, c.endSec - windowStartSec)),
      text: c.text.trim(),
    }))
    .filter((c) => c.text.length > 0);
}
