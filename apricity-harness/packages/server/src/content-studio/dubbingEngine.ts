import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import type { ResolvedMediaTools } from "./mediaEngine.js";
import { distributeWordsProportionally, formatClock, type TimedCue } from "./pipeline.js";

const execFileAsync = promisify(execFile);

const LANG_CODE_MAP: Record<string, string> = {
  english: "en-IN",
  hindi: "hi-IN",
  hinglish: "hi-IN",
  tamil: "ta-IN",
  telugu: "te-IN",
  bengali: "bn-IN",
  marathi: "mr-IN",
  kannada: "kn-IN",
  gujarati: "gu-IN",
  malayalam: "ml-IN",
  punjabi: "pa-IN",
  odia: "od-IN",
  assamese: "as-IN",
};

export function toSarvamLangCode(label: string): string {
  return LANG_CODE_MAP[label.trim().toLowerCase()] ?? "hi-IN";
}

function getAudioDurationSec(tools: ResolvedMediaTools, filePath: string): Promise<number> {
  if (!tools.ffprobePath) return Promise.resolve(0);
  return execFileAsync(
    tools.ffprobePath,
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      filePath,
    ],
    { timeout: 5000 }
  )
    .then(({ stdout }) => {
      const n = Number(stdout.trim());
      return Number.isFinite(n) && n > 0 ? n : 0;
    })
    .catch(() => 0);
}

/**
 * Translates text via Sarvam Mayura (mayura:v1).
 */
export async function translateTextSarvam(
  text: string,
  targetLanguageLabel: string,
  sourceLanguageCode = "auto",
): Promise<string> {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey || !text.trim()) return text;

  const targetCode = toSarvamLangCode(targetLanguageLabel);
  const srcCode =
    sourceLanguageCode && sourceLanguageCode !== targetCode ? sourceLanguageCode : "auto";
  const resp = await fetch("https://api.sarvam.ai/translate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
    },
    body: JSON.stringify({
      input: text.slice(0, 950),
      source_language_code: srcCode,
      target_language_code: targetCode,
      model: "mayura:v1",
      mode: "modern-colloquial",
    }),
  });

  if (!resp.ok) {
    // Retry once with classic formal mode if a language does not support modern-colloquial.
    const retry = await fetch("https://api.sarvam.ai/translate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({
        input: text.slice(0, 950),
        source_language_code: srcCode,
        target_language_code: targetCode,
        model: "mayura:v1",
        mode: "formal",
      }),
    }).catch(() => null);
    if (!retry?.ok) {
      const errText = await resp.text().catch(() => "");
      console.warn(`[dubbing] Sarvam translate failed (${resp.status}): ${errText}`);
      return text;
    }
    const rData = (await retry.json()) as { translated_text?: string };
    return (rData.translated_text ?? "").trim() || text;
  }

  const data = (await resp.json()) as { translated_text?: string };
  return (data.translated_text ?? "").trim() || text;
}

/**
 * PATH 1: Official Sarvam Video Dubbing API (preserves speaker voice via voice_cloning: true,
 * removes original speaker voice completely, timing-aware).
 */
async function tryOfficialSarvamDubJob(
  apiKey: string,
  inputVideoPath: string,
  sourceLangCode: string,
  targetLangCode: string,
  outputVideoPath: string
): Promise<{ ok: boolean; reason?: string }> {
  try {
    // Sarvam Dubbing API does not support same-language dubbing.
    const srcLang = sourceLangCode === targetLangCode ? "auto" : sourceLangCode;
    const createResp = await fetch("https://api.sarvam.ai/dubbing/jobs", {
      method: "POST",
      headers: {
        "api-subscription-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        src_lang: srcLang,
        target_langs: [targetLangCode],
        export_options: ["video", "srt"],
        voice_cloning: true,
        num_speakers: 1,
      }),
    });

    if (!createResp.ok) {
      const errText = await createResp.text().catch(() => "");
      return { ok: false, reason: `dubbing/jobs create ${createResp.status}: ${errText.slice(0, 120)}` };
    }

    const rawCreated = (await createResp.json()) as {
      job_id?: string;
      upload_url?: string;
      data?: { job_id?: string; upload_url?: string };
    };
    const jobId = rawCreated.job_id ?? rawCreated.data?.job_id;
    const uploadUrl = rawCreated.upload_url ?? rawCreated.data?.upload_url;
    if (!jobId || !uploadUrl) {
      return { ok: false, reason: "dubbing/jobs create missing job_id or upload_url" };
    }

    const videoBuf = fs.readFileSync(inputVideoPath);
    const putResp = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "video/mp4" },
      body: videoBuf,
    });
    if (!putResp.ok) {
      return { ok: false, reason: `upload PUT failed (${putResp.status})` };
    }

    const startResp = await fetch(`https://api.sarvam.ai/dubbing/jobs/${jobId}/start`, {
      method: "POST",
      headers: { "api-subscription-key": apiKey },
    });
    if (!startResp.ok) {
      return { ok: false, reason: `job start failed (${startResp.status})` };
    }

    // Poll up to ~2.5 minutes for short clips
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 5000));
      const statusResp = await fetch(
        `https://api.sarvam.ai/dubbing/jobs/${jobId}/live-status`,
        { headers: { "api-subscription-key": apiKey } }
      );
      if (!statusResp.ok) continue;
      const st = (await statusResp.json()) as {
        status?: string;
        state?: string;
        data?: { status?: string; state?: string };
      };
      const state = String(
        st.status ?? st.state ?? st.data?.status ?? st.data?.state ?? ""
      ).toLowerCase();
      if (state.includes("fail") || state.includes("error")) {
        return { ok: false, reason: `dubbing job failed (${state})` };
      }
      if (state.includes("complete") || state.includes("done") || state.includes("success")) {
        const expResp = await fetch(
          `https://api.sarvam.ai/dubbing/jobs/${jobId}/export-status`,
          { headers: { "api-subscription-key": apiKey } }
        );
        if (!expResp.ok) return { ok: false, reason: `export-status ${expResp.status}` };
        const expJson = (await expResp.json()) as Record<string, unknown>;
        const rawStr = JSON.stringify(expJson);
        console.info(`[dubbing] export-status response: ${rawStr.slice(0, 600)}`);
        // Match signed video URL even if the URL carries query params or omits literal ".mp4" before "?".
        const findVideoUrl = (node: unknown): string | null => {
          if (!node) return null;
          if (typeof node === "string") {
            return /^https:\/\//i.test(node) && (/\.mp4(\?|$)/i.test(node) || /video/i.test(node))
              ? node
              : null;
          }
          if (Array.isArray(node)) {
            for (const item of node) {
              const found = findVideoUrl(item);
              if (found) return found;
            }
            return null;
          }
          if (typeof node === "object") {
            const rec = node as Record<string, unknown>;
            for (const key of ["video", "video_url", "download_url", "url"]) {
              const val = rec[key];
              if (typeof val === "string" && /^https:\/\//i.test(val)) return val;
            }
            for (const val of Object.values(rec)) {
              const found = findVideoUrl(val);
              if (found) return found;
            }
          }
          return null;
        };
        const videoUrl =
          /https:\/\/[^"\\]+\.mp4[^"\\]*/i.exec(rawStr)?.[0] ?? findVideoUrl(expJson);
        if (!videoUrl) return { ok: false, reason: "no dubbed MP4 URL in export" };
        const dl = await fetch(videoUrl);
        if (!dl.ok) return { ok: false, reason: `download failed (${dl.status})` };
        const arr = Buffer.from(await dl.arrayBuffer());
        fs.writeFileSync(outputVideoPath, arr);
        return { ok: arr.length > 0 };
      }
    }
    return { ok: false, reason: "dubbing job timed out" };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : "dub job error" };
  }
}

async function extractSpeakerSampleWav(
  tools: ResolvedMediaTools,
  inputVideoPath: string,
  workDir: string
): Promise<string | null> {
  if (!tools.ffmpegPath) return null;
  const sampleWav = path.join(workDir, "speaker_sample.wav");
  try {
    await execFileAsync(
      tools.ffmpegPath,
      [
        "-y",
        "-i",
        inputVideoPath,
        "-t",
        "15",
        "-vn",
        "-ac",
        "1",
        "-ar",
        "22050",
        sampleWav,
      ],
      { timeout: 30_000 }
    );
    if (!fs.existsSync(sampleWav) || fs.statSync(sampleWav).size < 1000) return null;
    return sampleWav;
  } catch (err) {
    console.warn("[dubbing] sample extract error:", err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * PATH 2: Try creating an instant voice clone from up to 15s of the original speaker's clip.
 */
async function tryCreateInstantVoiceClone(
  sampleWav: string,
  apiKey: string,
  sourceLangCode: string
): Promise<{ voiceId: string | null; reason?: string }> {
  try {
    const form = new FormData();
    form.append("file", new Blob([fs.readFileSync(sampleWav)], { type: "audio/wav" }), "sample.wav");
    form.append("name", `clip_speaker_${Date.now()}`);
    form.append("language", sourceLangCode);

    const resp = await fetch("https://api.sarvam.ai/voices/create", {
      method: "POST",
      headers: { "api-subscription-key": apiKey },
      body: form,
    });
    const txt = await resp.text().catch(() => "");
    if (!resp.ok) {
      console.warn(`[dubbing] voices/create failed (${resp.status}): ${txt.slice(0, 240)}`);
      return { voiceId: null, reason: `voices/create ${resp.status}` };
    }
    const data = JSON.parse(txt) as {
      voice_id?: string;
      id?: string;
      data?: { voice_id?: string; id?: string };
    };
    const voiceId = data.voice_id ?? data.id ?? data.data?.voice_id ?? data.data?.id ?? null;
    if (!voiceId) {
      console.warn(`[dubbing] voices/create missing voice_id: ${txt.slice(0, 240)}`);
      return { voiceId: null, reason: "voices/create missing voice_id" };
    }
    console.info(`[dubbing] Created cloned speaker voice: ${voiceId}`);
    return { voiceId };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn("[dubbing] voices/create error:", msg);
    return { voiceId: null, reason: msg };
  }
}

async function synthesizeWithClonedVoice(
  apiKey: string,
  voiceId: string,
  text: string,
  targetLangCode: string,
  outWavPath: string
): Promise<boolean> {
  try {
    // Sarvam /voices/clone expects multipart/form-data (JSON causes "text: Field required").
    const form = new FormData();
    form.append("voice_id", voiceId);
    form.append("text", text.slice(0, 950));
    form.append("language_code", targetLangCode);
    const resp = await fetch("https://api.sarvam.ai/voices/clone", {
      method: "POST",
      headers: {
        "api-subscription-key": apiKey,
      },
      body: form,
    });
    const raw = await resp.text().catch(() => "");
    if (!resp.ok) {
      console.warn(`[dubbing] voices/clone(voice_id) failed (${resp.status}): ${raw.slice(0, 200)}`);
      return false;
    }
    const data = JSON.parse(raw) as { audios?: string[]; audio?: string; data?: { audio?: string } };
    const b64 = data.audios?.[0] ?? data.audio ?? data.data?.audio;
    if (b64) {
      fs.writeFileSync(outWavPath, Buffer.from(b64, "base64"));
      return true;
    }
  } catch (err) {
    console.warn("[dubbing] voices/clone(voice_id) error:", err instanceof Error ? err.message : err);
  }
  return false;
}

/**
 * PATH 3: One-shot inline ref_audio voice cloning (no saved voice_id quota needed!).
 */
async function synthesizeWithInlineRefAudio(
  apiKey: string,
  sampleWavBuffer: Buffer,
  text: string,
  targetLangCode: string,
  outWavPath: string
): Promise<{ ok: boolean; reason?: string }> {
  try {
    const form = new FormData();
    form.append("ref_audio", new Blob([new Uint8Array(sampleWavBuffer)], { type: "audio/wav" }), "reference.wav");
    form.append("text", text.slice(0, 950));
    form.append("language_code", targetLangCode);

    const resp = await fetch("https://api.sarvam.ai/voices/clone", {
      method: "POST",
      headers: { "api-subscription-key": apiKey },
      body: form,
    });
    const raw = await resp.text().catch(() => "");
    if (!resp.ok) {
      console.warn(`[dubbing] voices/clone(ref_audio) failed (${resp.status}): ${raw.slice(0, 200)}`);
      return { ok: false, reason: `voices/clone ${resp.status}` };
    }
    const data = JSON.parse(raw) as { audios?: string[]; audio?: string; data?: { audio?: string } };
    const b64 = data.audios?.[0] ?? data.audio ?? data.data?.audio;
    if (b64) {
      fs.writeFileSync(outWavPath, Buffer.from(b64, "base64"));
      return { ok: true };
    }
    return { ok: false, reason: "voices/clone empty audio" };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn("[dubbing] voices/clone(ref_audio) error:", msg);
    return { ok: false, reason: msg };
  }
}

export type SpeakerGender = "auto" | "male" | "female";

async function synthesizeSegmentBulbul(
  apiKey: string,
  text: string,
  targetLangCode: string,
  outWavPath: string,
  speakerGender: SpeakerGender = "auto",
): Promise<boolean> {
  const attempts =
    speakerGender === "female"
      ? [
          { model: "bulbul:v3", speaker: "ritu" },
          { model: "bulbul:v4-flash", speaker: "ishita_enhi_ads" },
          { model: "bulbul:v3", speaker: "priya" },
          { model: "bulbul:v3", speaker: "shubh" },
        ]
      : [
          { model: "bulbul:v3", speaker: "shubh" },
          { model: "bulbul:v4-flash", speaker: "shubh_enhi_ads" },
        ];
  for (const attempt of attempts) {
    try {
      const resp = await fetch("https://api.sarvam.ai/text-to-speech", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": apiKey,
        },
        body: JSON.stringify({
          text: text.slice(0, 500),
          target_language_code: targetLangCode,
          model: attempt.model,
          speaker: attempt.speaker,
          pace: 1.05,
          speech_sample_rate: 22050,
        }),
      });
      if (!resp.ok) continue;
      const data = (await resp.json()) as { audios?: string[] };
      const b64 = data.audios?.[0];
      if (b64) {
        fs.writeFileSync(outWavPath, Buffer.from(b64, "base64"));
        return true;
      }
    } catch {
      // try next
    }
  }
  return false;
}

/**
 * Full Dubbing Pipeline (original speaker's voice is COMPLETELY REMOVED in every path!):
 * 1. Official Sarvam Dubbing API (/jobs with voice_cloning: true)
 * 2. Instant Voice Cloning (/voices/create + /voices/clone) keeping speaker identity
 * 3. Clean Bulbul TTS voiceover replacing the original audio track 100% (NO original voice bleed!)
 */
export async function dubVideoWithSarvam(
  tools: ResolvedMediaTools,
  inputVideoPath: string,
  cues: TimedCue[],
  targetLanguageLabel: string,
  workDir: string,
  outputVideoPath: string,
  sourceLanguageCode = "en-IN",
  maxWordsPerCue = 4,
  speakerGender: SpeakerGender = "auto",
): Promise<{
  ok: boolean;
  segmentsDubbed: number;
  method: "sarvam_dub_job" | "instant_voice_clone" | "bulbul_replace" | "none";
  note?: string;
  syncedCues?: TimedCue[];
}> {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey || !tools.ffmpegPath || !fs.existsSync(inputVideoPath)) {
    return { ok: false, segmentsDubbed: 0, method: "none" };
  }

  const targetLangCode = toSarvamLangCode(targetLanguageLabel);

  // 1. Try Official Sarvam Video Dubbing API (best: preserves speaker voice + lip/timing aware!)
  const official = await tryOfficialSarvamDubJob(
    apiKey,
    inputVideoPath,
    sourceLanguageCode,
    targetLangCode,
    outputVideoPath
  );
  if (official.ok) {
    return {
      ok: true,
      segmentsDubbed: cues.length || 1,
      method: "sarvam_dub_job",
      note: "Sarvam Dubbing API (speaker voice preserved, original replaced).",
    };
  }
  console.info("[dubbing] Official /jobs unavailable, using clean Bulbul TTS:", official.reason);

  if (cues.length === 0) {
    return { ok: false, segmentsDubbed: 0, method: "none", note: official.reason };
  }

  const dubDir = path.join(workDir, "dub_segments");
  fs.rmSync(dubDir, { recursive: true, force: true });
  fs.mkdirSync(dubDir, { recursive: true });

  // Merge tiny 3-5 word caption cues into natural complete sentences so Bulbul sounds fluent.
  const mergedCues: Array<{ text: string; startSec: number; endSec: number }> = [];
  for (const cue of cues) {
    const cleanText = cue.text.trim();
    if (!cleanText) continue;
    const prev = mergedCues[mergedCues.length - 1];
    const gap = prev ? cue.startSec - prev.endSec : 0;
    const prevWords = prev ? prev.text.split(/\s+/).filter(Boolean).length : 0;
    const curWords = cleanText.split(/\s+/).filter(Boolean).length;
    const prevEndsSentence = prev ? /[.?!।]$/.test(prev.text) : true;
    const mergedDur = prev ? cue.endSec - prev.startSec : 0;
    if (
      prev &&
      !prevEndsSentence &&
      gap < 0.7 &&
      prevWords + curWords <= 18 &&
      mergedDur <= 8.0 &&
      prev.text.length + cleanText.length <= 280
    ) {
      prev.text = `${prev.text} ${cleanText}`.replace(/\s+/g, " ").trim();
      prev.endSec = Math.max(prev.endSec, cue.endSec);
    } else {
      mergedCues.push({ text: cleanText, startSec: cue.startSec, endSec: cue.endSec });
    }
  }

  const videoDuration = (await getAudioDurationSec(tools, inputVideoPath)) || 30;
  const placed: Array<{ wavPath: string; startMs: number; atempo: number }> = [];
  const syncedCues: TimedCue[] = [];
  let cueSeq = 1;
  // Strictly non-overlapping playback cursor prevents double-audio & locks captions 1:1 to TTS.
  let cursorMs = 0;
  const isHinglishTarget = targetLanguageLabel.trim().toLowerCase() === "hinglish";

  for (let i = 0; i < mergedCues.length; i++) {
    const cue = mergedCues[i];
    const rawWavPath = path.join(dubDir, `seg_${String(i).padStart(3, "0")}_raw.wav`);
    const wavPath = path.join(dubDir, `seg_${String(i).padStart(3, "0")}.wav`);

    // For Roman Hinglish captions, synthesize Hindi in Devanagari so Bulbul pronounces naturally.
    let spokenText = cue.text;
    if (isHinglishTarget && !/[\u0900-\u097F]/.test(cue.text)) {
      spokenText = await translateTextSarvam(cue.text, "Hindi", "en-IN");
    }

    const ok = await synthesizeSegmentBulbul(
      apiKey,
      spokenText,
      targetLangCode,
      rawWavPath,
      speakerGender,
    );
    if (!ok || !fs.existsSync(rawWavPath)) continue;

    // Trim leading/trailing silence generated by TTS so pacing stays tight and crisp.
    try {
      await execFileAsync(
        tools.ffmpegPath,
        [
          "-y",
          "-i",
          rawWavPath,
          "-af",
          "silenceremove=start_periods=1:start_silence=0.04:start_threshold=-40dB,areverse,silenceremove=start_periods=1:start_silence=0.06:start_threshold=-40dB,areverse",
          "-ar",
          "22050",
          "-ac",
          "1",
          wavPath,
        ],
        { timeout: 15_000 }
      );
      if (!fs.existsSync(wavPath) || fs.statSync(wavPath).size < 400) {
        fs.copyFileSync(rawWavPath, wavPath);
      }
    } catch {
      fs.copyFileSync(rawWavPath, wavPath);
    }

    const segDur = await getAudioDurationSec(tools, wavPath);
    if (segDur <= 0.05) continue;

    const desiredStartMs = Math.max(0, Math.round(cue.startSec * 1000));
    const startMs = Math.max(desiredStartMs, cursorMs > 0 ? cursorMs + 50 : 0);
    const nextDesiredMs = mergedCues[i + 1]
      ? Math.round(mergedCues[i + 1].startSec * 1000)
      : Math.round(videoDuration * 1000);
    const slotDur = Math.max(0.5, (nextDesiredMs - startMs) / 1000);
    let atempo = 1.0;
    if (segDur > slotDur) {
      atempo = Math.min(1.32, Math.max(1.0, segDur / slotDur));
    }
    const finalDurMs = Math.round((segDur / atempo) * 1000);
    const actualStartSec = startMs / 1000;
    const actualEndSec = (startMs + finalDurMs) / 1000;
    cursorMs = startMs + finalDurMs;

    placed.push({ wavPath, startMs, atempo });

    // Re-time caption words 1:1 to the EXACT dubbed audio start/end window!
    const allWords = cue.text.split(/\s+/).filter(Boolean);
    const chunkSize = Math.min(5, Math.max(3, maxWordsPerCue));
    const totalWords = allWords.length;
    if (totalWords > 0) {
      const segSpan = Math.max(0.25, actualEndSec - actualStartSec);
      for (let wIdx = 0; wIdx < totalWords; wIdx += chunkSize) {
        const chunkWords = allWords.slice(wIdx, wIdx + chunkSize);
        const cStart = actualStartSec + (wIdx / totalWords) * segSpan;
        const cEnd = actualStartSec + (Math.min(totalWords, wIdx + chunkSize) / totalWords) * segSpan;
        const chunkText = chunkWords.join(" ");
        syncedCues.push({
          id: `cue_${cueSeq++}`,
          startSec: Number(cStart.toFixed(2)),
          endSec: Number(cEnd.toFixed(2)),
          startLabel: formatClock(cStart),
          endLabel: formatClock(cEnd),
          text: chunkText,
          emphasis: "",
          overlayType: "caption",
          note: "Synced to dubbed voiceover",
          words: distributeWordsProportionally(chunkText, cStart, cEnd),
        });
      }
    }
  }

  if (placed.length === 0) {
    return { ok: false, segmentsDubbed: 0, method: "none", note: official.reason };
  }

  // IMPORTANT: Completely REMOVE original speaker audio — generate pure dubbed track matching video duration!
  const inputArgs: string[] = [
    "-y",
    "-i",
    inputVideoPath,
    "-f",
    "lavfi",
    "-t",
    String(Math.max(1, videoDuration).toFixed(2)),
    "-i",
    "anullsrc=channel_layout=mono:sample_rate=22050",
  ];
  const filterParts: string[] = [];
  const mixInputs = ["[1:a]"];

  placed.forEach((seg, idx) => {
    inputArgs.push("-i", seg.wavPath);
    const streamIdx = idx + 2; // 0=video, 1=silent base track
    const tempoFilter = seg.atempo > 1.02 ? `atempo=${seg.atempo.toFixed(2)},` : "";
    filterParts.push(
      `[${streamIdx}:a]${tempoFilter}adelay=${seg.startMs}|${seg.startMs},volume=1.0[d${idx}]`
    );
    mixInputs.push(`[d${idx}]`);
  });

  filterParts.push(
    `${mixInputs.join("")}amix=inputs=${mixInputs.length}:duration=first:dropout_transition=0:normalize=0[aout]`
  );

  const args = [
    "-nostdin",
    ...inputArgs,
    "-filter_complex",
    filterParts.join(";"),
    "-map",
    "0:v:0",
    "-map",
    "[aout]",
    "-c:v",
    "copy",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-shortest",
    "-movflags",
    "+faststart",
    outputVideoPath,
  ];

  await execFileAsync(tools.ffmpegPath, args, {
    timeout: 120_000,
    killSignal: "SIGKILL",
    maxBuffer: 12 * 1024 * 1024,
  });
  const success = fs.existsSync(outputVideoPath) && fs.statSync(outputVideoPath).size > 0;
  return {
    ok: success,
    segmentsDubbed: placed.length,
    method: "bulbul_replace",
    note: `Dubbed ${placed.length} sentence(s) cleanly with Sarvam Bulbul (1:1 caption synced, original audio replaced).`,
    syncedCues: syncedCues.length > 0 ? syncedCues : undefined,
  };
}
