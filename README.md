# Apricity

**One calm AI workspace for Work, Code, and Indic Video — powered by Sarvam AI.**

> Solo build for the **Sarvam AI Year-End Hackathon** · **Open Innovation** track (`#SarvamYearEndHackathon`) · **Live Preview:** [skylume-sarvam.vercel.app](https://skylume-sarvam.vercel.app) · **API Health:** [HF Space Backend](https://caelis-1-skylume-1-backend.hf.space/api/sarvam/health)

![Apricity Live Demo — Work Mode, Vision OCR & Indic Content Studio](assets/apricity-demo-v2.gif)

*4× speed full walkthrough of Apricity live in production — Work mode (`sarvam-105b`), receipt/image analysis (`glm5.3-flash` vision + Sarvam Doc AI OCR), and Content Studio word-synced captions.*

---

## Why Apricity?

Most AI workflows force people to bounce between five noisy apps — one for chat, one for coding, one for transcription, one for translation, and another for video captions and dubbing.

**Apricity** brings all three into a single, calm, keyboard-friendly workspace built natively on **Sarvam AI**:

| Mode | Who it's for | What works today |
| --- | --- | --- |
| **Chat / Work** *(Web + Desktop)* | Research, writing, daily tasks | Clean chat workspace running **100% on Supabase Auth + Postgres** on Web (zero SQLite, zero cross-user mixing), **Supabase Auth** (`OK` / `Later` soft prompt, Google + Email), **`sarvam-105b`**, **`glm5.3-flash`** / **`glm5.3`** native vision, **Doc AI OCR fallback** for text-only models, and **ImageKit** per-user attachments. |
| **Code** *(Desktop only)* | Developers & builders | Full agent harness (`apricity-harness/`) with local project folders, file tree, terminal, git diff, reasoning-effort control (`none / low / medium / high`), and optional custom providers (**Anthropic, OpenAI, OpenAI-compatible**). |
| **Content Studio** *(Guest + Signed-in)* | Creators & educators | Upload local MP4 on Web (plus YouTube segment import on Desktop) → **`saaras:v4`** word-level sync → CPU OpenCV smart framing → **8 floating boxless caption templates** → **`mayura:v1`** translation + **Sarvam voice-cloned / Bulbul dubbing** across **11 Indian languages** → **Cloudinary** video storage + **Supabase** per-user history. |

On **Web**, Apricity runs strictly as a multi-user Supabase-backed **Chat + Content Studio** app (with guest exploration of Content Studio and zero host shell access); on **Desktop**, switch smoothly between **Work** and **Code** from the top-center pill.

---

## Sarvam AI Stack

### Live in This Repo (Verified in Code)

| Sarvam Product / API | Endpoint / Model | Role in Apricity |
| --- | --- | --- |
| **Sarvam 105B & Token Factory** | `/api/sarvam/v1/chat/completions` (`sarvam-105b`, `glm5.3-flash`, `glm5.3`, `sarvam-105b-conversations`) | Built-in server-side SSE proxy powering **Work** & **Code** chat, multi-model picker, and configurable `reasoning_effort` (`none / low / medium / high`). |
| **Dictate (Voice Input)** | `/api/sarvam/stt` → `POST /speech-to-text` (`saaras:v4`, `mode=codemix`) | Browser mic button right in the **Work | Code** composer — speak in English, Hindi, or Hinglish straight into the prompt. |
| **Document AI + Vision OCR Fallback** | `/api/sarvam/doc-ai/parse` + automatic chat proxy OCR | Parses Indic PDFs, scans, and chat-uploaded images into Markdown for text-only models (`sarvam-105b`) via Sarvam Document AI. |
| **Saaras** | `saaras:v4` | Word-level ASR timestamps (`timestamp_granularity="word"`) for frame-locked captions + Roman Hinglish transliteration (`mode="translit"`). |
| **Mayura / Translate** | `https://api.sarvam.ai/translate` (`mayura:v1`) | Translates scripts & captions across **11 scheduled Indian languages**. |
| **Dubbing API** | `https://api.sarvam.ai/dubbing/jobs` | Async video dubbing with `voice_cloning: true` preserving original speaker identity. |
| **Instant Voice Cloning** | `POST /voices/create` + `POST /voices/clone` | 12-second reference sample cloning (`language_code` synthesis) when the async dubbing job isn't used. |
| **Bulbul TTS** | `bulbul:v3` / `bulbul:v4-flash` | Clean voiceover fallback replacing original audio 100% if cloning endpoints are unavailable on a key tier. |
| **Content Studio & Work (Cowork)** | `packages/server/src/content-studio/` & `Work` mode | End-to-end Indic video pipeline + zero-setup `Quick Chats` workspace with scheduled automations and subagents (in `Code` mode). |

### Planned Roadmap *(Not Yet Built)*

- **Voice Agents** — real-time hands-free spoken task & research loop inside the workspace.
- **Sarvam Prism** — future observability & evaluation hooks for agent runs.

---

## Architecture

```mermaid
flowchart LR
  U["Vercel Web UI<br/>(packages/web + SupabaseWebApp)"] -->|"HTTPS /api/* (SSE)"| S["HF Docker Space Backend<br/>(Hono, port 7860)"]
  S -->|"SSE proxy + OCR fallback"| LLM["Sarvam Token Factory<br/>sarvam-105b / glm5.3"]
  S -->|"Auth, Chats, Messages,<br/>Personalization & Studio Jobs"| SB["Supabase (PostgreSQL + RLS)"]
  S -->|"Per-user chat attachments"| IK["ImageKit CDN"]
  S -->|"Per-user rendered MP4 & SRT"| CLD["Cloudinary"]
  S --> CS["Content Studio Pipeline<br/>FFmpeg + OpenCV reframe.py"]
  CS --> ASR["Sarvam Saaras v4<br/>Word-level ASR / Hinglish"]
  CS --> TR["Sarvam Mayura v1<br/>11-language Translate"]
  CS --> DUB["Sarvam Dubbing / Voice Clone<br/>+ Bulbul v3 / v4-flash"]
```

---

## Supported Languages in Content Studio

**11 Scheduled Indian Languages** + **English** + **Roman Hinglish** (`mode="translit"`):

| Language | Code | Language | Code | Language | Code |
| --- | --- | --- | --- | --- | --- |
| Hindi | `hi-IN` | Marathi | `mr-IN` | Malayalam | `ml-IN` |
| Tamil | `ta-IN` | Kannada | `kn-IN` | Punjabi | `pa-IN` |
| Telugu | `te-IN` | Gujarati | `gu-IN` | Odia | `od-IN` |
| Bengali | `bn-IN` | Assamese | `as-IN` | English / Hinglish | `en-IN` / `translit` |

### Caption Templates (8 Boxless Floating Styles)

- **Serif Glow** *(Recommended)* — glowing warm-yellow `Georgia Italic` hero line over crisp bold sans.
- **Editorial Kinetic** *(Recommended)* — mixed-font typography with stopword-filtered punch words.
- Plus **Cinema Stack**, **Soft Glow**, **Minimal Clean**, **Warm Podcast**, **Editorial Sage**, and **Soft Focus**.
- Auto-bundles crisp Indic fonts (`Noto Sans Devanagari` on Linux, `Nirmala UI` on Windows) with libass complex shaping.

---

## Repository Structure

```text
apricity-harness/                    # Primary live application (unified web + desktop + server)
  packages/
    web/                             # Vite web frontend entry (builds to packages/web/dist)
    ui/                              # Shared React UI: Work|Code pill, Sidebars, Settings, Content Studio
    server/
      src/entry-http.ts              # Single-port HTTP + WS server + auto Quick Chats setup
      src/http.ts                    # Hono routes & server-side /api/sarvam/v1 proxy
      src/sarvam.ts                  # Env loader & Sarvam status
      src/content-studio/            # FFmpeg pipeline, reframe.py, dubbingEngine.ts, 8 ASS templates
    services/                        # Project, session, task-group, usage-stats, and agent services
    provider/ & provider-node/       # Model registry & provider config runtime
    desktop/                         # Preserved Electron desktop shell
  apps/apricity-cli/                 # Child-process coding agent runtime (stdio protocol)

Dockerfile                           # Single-container HF Docker Space production build (port 7860)
deploy/
  supabase-schema.sql                # Paste-ready Supabase (PostgreSQL) schema with RLS
  vercel.json                        # Optional Vercel edge frontend rewrite config
  DEPLOY.md                          # Step-by-step Supabase + HF Docker Space + Vercel guide
assets/apricity-demo-v2.gif         # README live demo preview
```

---

## Quick Start (`apricity-harness`)

**Requirements:** **Node.js 24+**, **pnpm 10+**, `ffmpeg`/`ffprobe`, `python3` with `opencv-python-headless`, `fonts-noto-core` (Linux), and optionally `yt-dlp`.

```bash
# 1. Install dependencies
cd apricity-harness
pnpm install --no-frozen-lockfile

# 2. Configure credential secret + Sarvam API key (never commit keys)
mkdir -p ~/.apricity/v2
openssl rand -hex 32 > ~/.apricity/v2/credential-secret
chmod 600 ~/.apricity/v2/credential-secret
export SARVAM_API_KEY="YOUR_SARVAM_API_KEY"

# 3. Build agent CLI deps, server, and web UI
pnpm --filter "@apricity/cli^..." --workspace-concurrency=1 build
pnpm --filter @apricity/server build
pnpm --filter @apricity/web build

# 4. Run UI + API + WebSocket + Content Studio on a single port (3030)
APRICITY_WEB_STATIC_ROOT="$PWD/packages/web/dist" node packages/server/dist/entry-http.js
```

Open **`http://localhost:3030`**. Fresh Web sessions open directly into **Work** mode with **`Quick Chats`** ready; toggle **Code** at the top center or open **Content Studio** from the sidebar.

---

## Design & Security Notes

- **Security & Auth:** `SARVAM_API_KEY`, Supabase service key, ImageKit private key, and Cloudinary secrets stay strictly **server-side** inside encrypted HF Space Secrets. Real **Supabase Auth** (Google OAuth + Email/Password) isolates all 6 tables (`profiles`, `personalization`, `projects`, `conversations`, `messages`, `content_studio_jobs`) per verified `owner_id`. On public Web (`APRICITY_PUBLIC_WEB_MODE=1`), chat runs directly over `/api/web-chat/stream` + `/api/chats` (**zero `/ws`**, **zero SQLite**), and host shell/bash execution + `POST /api/fs/mkdir` are hard-disabled.
- **Storage & Persistence:** Chat conversations, messages (with attachment metadata), personalization, and Content Studio job history persist durably in **Supabase Postgres**. Chat attachments/docs upload to **ImageKit** per-user folders; rendered Content Studio videos & SRTs upload to **Cloudinary** per-user folders; temporary server processing files are deleted immediately after upload.
- **Vision & OCR Pipeline:** `glm5.3-flash` and `glm5.3` receive uploaded images natively (`supportsImage: true`, `supportsPdf: true`); text-only `sarvam-105b` automatically extracts image/PDF text via **Sarvam Document AI** inside the server proxy.
- **UI & Typography:** **Steel Slate** theme (light default + charcoal-blue dark), **Matter** / **Matter Mono** typography, animated **Apricity harness** splash reveal, matched scrollable Content Studio captions panel, fullscreen-safe `object-fit: contain` video player, unified `affectUI` shimmer skeletons, and comfortable `32–44px` hit targets (`prefers-reduced-motion` safe).
- **Attribution:** Selected MIT components adapted from [`flohoeller/affectui`](https://github.com/flohoeller/affectui) (`ShimmerLoader`, `NumberTicker`, `ThinkingLoader`, `LayerStack`) and MIT [`bot-avatars`](https://www.npmjs.com/package/bot-avatars) (animated Clover brand mark). See `apricity-harness/LICENSE` and `apricity-harness/NOTICE.md`.

## Current Limitations

- **YouTube rate limits:** Cloud/anonymous IPs can hit YouTube `429` / bot checks during `yt-dlp` fetch. Local MP4 upload works reliably without limits.
- **Voice cloning / dubbing tier:** Official `/dubbing/jobs` and `/voices/clone` endpoints depend on Sarvam API key access; `dubbingEngine.ts` automatically falls back to `bulbul` TTS when restricted.
- **Sandbox boundary:** Public web mode enforces a strict application-level path jail (`fileService` + `403` on `/api/fs/mkdir`), not full microVM isolation (like Vercel Sandbox / E2B). Untrusted code execution is planned on an isolated microVM runner.
- **Font license note:** The bundled Matter font weights are marked `Personal Use Only / TRIAL`; swap for a licensed or open-source font prior to commercial release.

## License

See [LICENSE](./LICENSE) for repository terms, and [apricity-harness/LICENSE](./apricity-harness/LICENSE) + [apricity-harness/NOTICE.md](./apricity-harness/NOTICE.md) for Apache-2.0 harness notices.
