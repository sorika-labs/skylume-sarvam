# Apricity

> **Status: Work in Progress (Active Development)** — Solo build for the **Sarvam AI Year-End Hackathon** (**Open Innovation** track, `#SarvamYearEndHackathon`).

Most AI tools are either one cluttered chatbot or five disconnected apps for coding, research, and video. **Apricity** brings them into one calm workspace with **3 isolated modules** powered by **Sarvam AI**.

---

## Preview (Work in Progress)

![Apricity Content Studio WIP-1 Demo](assets/wip-1-demo.gif)

*2.5× speed preview of the 64s WIP walkthrough (`WIP-1`).*

---

## Latest Progress (WIP)

- **11 Indian languages supported** in Content Studio translation, captions, and dubbing (**Hindi, Tamil, Telugu, Bengali, Marathi, Kannada, Gujarati, Malayalam, Punjabi, Odia (`od-IN`), Assamese (`as-IN`)**) — plus **English** and **Roman Hinglish** (`mode="translit"`).
- **Unified `apricity-harness/` workspace live:** Consolidated the coding IDE harness with native **Hono** Content Studio integration (`HTTP 206 Range` streaming, Linux `Noto Sans Devanagari` fallback, safe OpenCV `reframe.py` fallback, server-side `New folder` directory browser for remote/Colab hosts).
- **Built-in Sarvam 105B (zero key leak):** Pre-wired into the message composer via a server-side OpenAI-compatible SSE proxy (`/api/sarvam/v1/chat/completions`, `reasoning_effort: "none"` default). **Settings → Model Settings** stays clean for optional user-supplied custom providers (**Claude / Anthropic**, **OpenAI**, or any **OpenAI-compatible** endpoint).
- **UI/UX polish:** Full design-token parity between Content Studio and `@apricity/ui` light/dark themes, refined Apple/Sarvam/Google control sizing (`32–44px`), instant press feedback, contained overlay scrolling, and removal of leftover vendor watermarks/404s.
- **Content Studio — end-to-end live:** Local trim / partial YouTube fetch, **Sarvam `saaras:v4`** word-level sync, floating boxless caption templates (**Serif Glow** & **Editorial Kinetic** recommended), auto face-track / podcast split framing, and **Mayura + Bulbul** dubbing.
- **Speed & reliability fixes:**
  - Direct `yt-dlp.exe` binary auto-detection (`scanPythonScriptsForYtDlp()`), eliminating slow Python cold-start false `"yt-dlp missing"` errors.
  - Fast `libmp3lame` audio chunking for `saaras:v4` word-level ASR.
  - Fixed template font-bundling (`project.template.id` passed on captioned renders), raised render timeout (`180s → 420s`), and removed silent raw-clip fallback on burn-in errors (`~11s` render on a 45s clip).

---

## Workspaces

1. **Work** (`backend/modules/work/`, `frontend/src/modules/work/`)
   - Streaming conversational workspace powered by **Sarvam 105B**.
   - Structured intent router (`POST /route`) returning `{ capability, reasoning, suggested_steps }` across `video`, `translation`, `document`, and `unclear`.

2. **Coding** (`backend/modules/coding/`, `frontend/src/modules/coding/`)
   - Multi-file Web IDE prototype powered by **Sarvam 105B** (`reasoning_effort: "none"`, `max_tokens: 16384`).
   - Explorer, PrismJS syntax-highlighted editor, real LCS line-by-line diff, live preview/split iframe, checks, `.zip` export, `/` slash commands, and checkpoint undo.
   - Interactive `LayerStack` workflow overview.

3. **Content Studio** (`backend/modules/content-studio/`, `frontend/src/modules/content-studio/`)
   - Focused, no-chat video clipping and captioning pipeline designed to run smoothly on CPU laptops:
     - **Partial YouTube window download** (`yt-dlp --js-runtimes node --download-sections "*start-end" --force-keyframes-at-cuts`, capped at 720p) — never downloads the full video.
     - **Local video upload & fast trim** (`ffmpeg -preset veryfast -crf 26`).
     - **AutoClip-style `SmartRangePicker`** with dual handles, presets (`30s / 1m / 2m / 3m / 5m`), chapter quick-select, and editable `MM:SS` clocks.
     - **Smart framing (CPU OpenCV, zero GPU):** Auto-detects 2-speaker podcast **split view** (top/bottom `720×640`), single-speaker **face track**, or center crop via `reframe.py`.
     - **YouTube captions first + Sarvam `saaras:v4` word-level sync:** Uses YouTube captions when available in the selected window; falls back automatically to **Sarvam `saaras:v4`** (`timestamp_granularity="word"`) locked directly to the trimmed audio.
     - **Indic typography & Hinglish:** Auto-bundles `Nirmala UI` with `Spacing=0` and libass `:shaping=complex` for crisp Devanagari matras; supports **Roman Hinglish** via `mode="translit"`.
     - **8 floating boxless caption templates** (`BorderStyle=1`, zero background boxes):
       - **Serif Glow** *(Recommended)* — glowing warm yellow `Georgia Italic` hero line over crisp white bold sans with smooth ghost-to-bright word-by-word fade-in.
       - **Editorial Kinetic** *(Recommended)* — rotates across mixed-font stacks (`Georgia Italic` / `French Script MT` + `Segoe UI` + `Bebas Neue` punch word with stopword filtering), two-tone horizontal lines, italic single-word pops, and all-caps italic sweeps.
       - **Cinema Stack** — soft progressive white reveal with staggered glowing red/yellow hero words.
       - **Soft Glow**, **Minimal Clean**, **Warm Podcast**, **Editorial Sage**, **Soft Focus**.
     - **Dubbing pipeline (`dubbingEngine.ts`):** Translates via **Sarvam `mayura:v1`** and attempts official dubbing / voice cloning, falling back cleanly to **Bulbul TTS** (`bulbul:v3` / `bulbul:v4-flash`) replacing original speaker audio 100%.
     - **Async live progress & playback:** `202 Accepted` background jobs with `affectUI` **`NumberTicker`**, **`ShimmerLoader`**, and **`ThinkingLoader`**, persistent sidebar History, `HTTP 206 Range` MP4 streaming, clickable caption seeking, and MP4/SRT downloads.

---

## Supported Languages (11 Scheduled Indian Languages + English & Hinglish)

| Language | Code | Language | Code |
| --- | --- | --- | --- |
| **Hindi** | `hi-IN` | **Gujarati** | `gu-IN` |
| **Tamil** | `ta-IN` | **Malayalam** | `ml-IN` |
| **Telugu** | `te-IN` | **Punjabi** | `pa-IN` |
| **Bengali** | `bn-IN` | **Odia** | `od-IN` |
| **Marathi** | `mr-IN` | **Assamese** | `as-IN` |
| **Kannada** | `kn-IN` | **English / Hinglish** | `en-IN` / `translit` |

---

## Sarvam AI Stack

| Product / Model | Used For |
| --- | --- |
| **`sarvam-105b`** | Streaming Work chat, `/route` intent router, Coding task planner, Hinglish line cleanup & caption emphasis picks |
| **`saaras:v4`** | Word-level timestamped transcription (`timestamp_granularity="word"`) & Hinglish transliteration (`mode="translit"`) |
| **`mayura:v1`** | Caption & voiceover translation across Indian languages |
| **`bulbul:v3` / `v4-flash`** | Dubbed voiceover synthesis (with video dubbing / voice-cloning API paths when enabled on the key tier) |

---

## UI & Design

- Calm, utility-first layout inspired by **Sarvam AI**, **Apple**, and **Google** ergonomics: `40–44px` comfortable hit targets, plain copy, zero colored left borders, exception-only status badges, single shimmer skeleton, and `tabular-nums` anti-layout-shift counters.
- Selective MIT-licensed components adapted from [`flohoeller/affectui`](https://github.com/flohoeller/affectui) (`NumberTicker`, `ShimmerLoader`, `ThinkingLoader`, `LayerStack`) with a React 18 singleton style helper (`ensureStyle.ts`).

---

## Project Structure

```text
backend/
  server.ts                      # Express API, SSE chat bridge, module mounts
  router.ts                      # Sarvam 105B intent router & streaming client
  http-hardening.ts              # CORS allowlist & security headers
  modules/
    coding/routes.ts             # Coding task planner API
    work/routes.ts               # Work routing API
    content-studio/
      routes.ts                  # Async job runner, uploads, HTTP 206 Range streaming
      mediaEngine.ts             # yt-dlp window fetch, ffmpeg, Sarvam STT, ASS renderer
      dubbingEngine.ts           # Mayura translation & dubbing / Bulbul TTS fallback
      pipeline.ts                # Time parsing, range specs, word cue grouping
      reframe.py                 # Lightweight CPU OpenCV face-track & podcast split
      templates.ts               # 8 floating boxless caption templates
frontend/
  src/
    components/
      affectui/                  # MIT affectUI components (React 18 safe)
      sider/                     # Mode switcher, Back to Home, scoped live History
    modules/
      coding/                    # Coding planner view + LayerStack
      work/                      # Work chat wrapper
      content-studio/            # Studio composer, SmartRangePicker, Waiting & Output views
```

---

## Security

- `SARVAM_API_KEY` lives **strictly server-side** in `backend/.env` (gitignored, never exposed to the browser).
- User uploads, rendered clips, temporary fonts, `.srt`/`.ass` artifacts, and `.env` files are excluded via `.gitignore`.

---

## Local Setup

1. **Configure env:** Copy `backend/.env.example` to `backend/.env` and set `SARVAM_API_KEY`.
   - Optional on Windows if not on `PATH`: set `FFMPEG_PATH` and `FFPROBE_PATH` in `backend/.env`.
2. **Tools:** Ensure `ffmpeg`/`ffprobe`, `node` (for `yt-dlp --js-runtimes node`), `python` with `opencv-python` (for face-track/split), and an up-to-date `yt-dlp` (`python -m pip install -U yt-dlp`) are available.
3. **Run backend:** `cd backend && npm install && npm run dev` (port `4001`).
4. **Run frontend:** `cd frontend && npm install && npm run dev` (port `8090`).

## Current Limitations

- **Anonymous YouTube rate limits:** Heavy repeated requests from one IP can temporarily trigger YouTube `429 Too Many Requests` / bot checks during `yt-dlp` metadata, subtitle, or download calls. Local MP4 upload always works without rate limits.
- **Voice cloning / official dubbing endpoint:** Availability depends on the Sarvam API key tier; `dubbingEngine.ts` automatically falls back to Bulbul TTS when those endpoints aren't enabled.
- **Coding harness execution:** Task planning is live; automated repo edits, diffs, and verification hooks are next.

---

## License

**Non-Commercial Only — All Rights Reserved.** Commercial use is **strictly prohibited** without prior explicit written permission from the author. See [LICENSE](./LICENSE).
