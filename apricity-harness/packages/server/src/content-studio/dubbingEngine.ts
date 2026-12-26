import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import type { ResolvedMediaTools } from "./mediaEngine.js";
import type { TimedCue } from "./pipeline.js";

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
  targetLanguageLabel: string
): Promise<string> {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey || !text.trim()) return text;

  const targetCode = toSarvamLangCode(targetLanguageLabel);
  const resp = await fetch("https://api.sarvam.ai/translate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
    },
    body: JSON.stringify({
      input: text.slice(0, 950),
      source_language_code: "auto",
      target_language_code: targetCode,
      model: "mayura:v1",
      mode: "formal",
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    console.warn(`[dubbing] Sarvam translate failed (${resp.status}): ${errText}`);
    return text;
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
        source_language_code: srcLang,
        target_language_codes: [targetLangCode],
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
        const mp4Match = /https:\/\/[^"\\]+\.mp4[^"\\]*/i.exec(rawStr);
        if (!mp4Match) return { ok: false, reason: "no dubbed MP4 URL in export" };
        const dl = await fetch(mp4Match[0]);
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

/**
 * PATH 2: Try creating an instant voice clone from 12s of the original speaker's clip.
 */
async function tryCreateInstantVoiceClone(
  tools: ResolvedMediaTools,
  apiKey: string,
  inputVideoPath: string,
  workDir: string,
  sourceLangCode: string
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
        "12",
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

    const form = new FormData();
    form.append("file", new Blob([fs.readFileSync(sampleWav)], { type: "audio/wav" }), "sample.wav");
    form.append("name", `clip_speaker_${Date.now()}`);
    form.append("language", sourceLangCode);
    form.append("remove_background_noise", "true");

    const resp = await fetch("https://api.sarvam.ai/voices/create", {
      method: "POST",
      headers: { "api-subscription-key": apiKey },
      body: form,
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => "");
      console.warn(`[dubbing] voice clone create failed (${resp.status}): ${txt.slice(0, 140)}`);
      return null;
    }
    const data = (await resp.json()) as { voice_id?: string; id?: string };
    return data.voice_id ?? data.id ?? null;
  } catch (err) {
    console.warn("[dubbing] voice clone error:", err instanceof Error ? err.message : err);
    return null;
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
    const resp = await fetch("https://api.sarvam.ai/voices/clone", {
      method: "POST",
      headers: {
        "api-subscription-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        voice_id: voiceId,
        text: text.slice(0, 950),
        language_code: targetLangCode,
      }),
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      console.warn(`[dubbing] voice clone convert failed (${resp.status}): ${errText.slice(0, 140)}`);
      return false;
    }
    const data = (await resp.json()) as { audios?: string[]; audio?: string };
    const b64 = data.audios?.[0] ?? data.audio;
    if (b64) {
      fs.writeFileSync(outWavPath, Buffer.from(b64, "base64"));
      return true;
    }
  } catch {
    // fallback handled by caller
  }
  return false;
}

async function synthesizeSegmentBulbul(
  apiKey: string,
  text: string,
  targetLangCode: string,
  outWavPath: string
): Promise<boolean> {
  const attempts = [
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
  sourceLanguageCode = "en-IN"
): Promise<{
  ok: boolean;
  segmentsDubbed: number;
  method: "sarvam_dub_job" | "instant_voice_clone" | "bulbul_replace" | "none";
  note?: string;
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
  console.info("[dubbing] Official /jobs unavailable, trying Instant Voice Clone:", official.reason);

  if (cues.length === 0) {
    return { ok: false, segmentsDubbed: 0, method: "none", note: official.reason };
  }

  // 2. Try Instant Voice Cloning from speaker's own 12s sample (preserves speaker identity!)
  const clonedVoiceId = await tryCreateInstantVoiceClone(
    tools,
    apiKey,
    inputVideoPath,
    workDir,
    sourceLanguageCode
  );

  const dubDir = path.join(workDir, "dub_segments");
  fs.rmSync(dubDir, { recursive: true, force: true });
  fs.mkdirSync(dubDir, { recursive: true });

  const videoDuration = (await getAudioDurationSec(tools, inputVideoPath)) || 30;
  const placed: Array<{ wavPath: string; startMs: number; atempo: number }> = [];
  let usedClone = false;

  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    const wavPath = path.join(dubDir, `seg_${String(i).padStart(3, "0")}.wav`);
    let ok = false;
    if (clonedVoiceId) {
      ok = await synthesizeWithClonedVoice(apiKey, clonedVoiceId, cue.text, targetLangCode, wavPath);
      if (ok) usedClone = true;
    }
    if (!ok) {
      ok = await synthesizeSegmentBulbul(apiKey, cue.text, targetLangCode, wavPath);
    }
    if (!ok || !fs.existsSync(wavPath)) continue;

    const segDur = await getAudioDurationSec(tools, wavPath);
    const slotDur = Math.max(0.5, (cues[i + 1]?.startSec ?? videoDuration) - cue.startSec);
    let atempo = 1.0;
    if (segDur > slotDur && slotDur > 0.4) {
      atempo = Math.min(1.45, Math.max(1.0, segDur / slotDur));
    }

    placed.push({
      wavPath,
      startMs: Math.max(0, Math.round(cue.startSec * 1000)),
      atempo,
    });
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

  await execFileAsync(tools.ffmpegPath, args, { timeout: 120_000, maxBuffer: 12 * 1024 * 1024 });
  const success = fs.existsSync(outputVideoPath) && fs.statSync(outputVideoPath).size > 0;
  return {
    ok: success,
    segmentsDubbed: placed.length,
    method: usedClone ? "instant_voice_clone" : "bulbul_replace",
    note: usedClone
      ? "Cloned speaker voice replacing original audio."
      : "Dubbed with Sarvam Bulbul voiceover (original audio replaced).",
  };
}
