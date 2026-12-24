# Universal Execution Agent

> **Status: Work in Progress (Active Development)** — Solo build for Sarvam AI's **Stop Procrastinating** hackathon. Core orchestrator, modular workspaces, and the Content Studio video pipeline are live; additional capabilities are being added incrementally.

A clean, modular AI workspace powered by **Sarvam 105B** and **Sarvam Saaras v4 (STT)** — built instead of one bloated chatbot by separating workflows into **3 isolated modules**:

1. **Coding** — Dedicated coding task planner (`backend/modules/coding/`, `frontend/src/modules/coding/`). Execution harness (edits, diffs, verification loop) is next.
2. **Work** — Streaming conversational workspace + intent router (`POST /route` classifies requests into `video`, `translation`, `document`, or `unclear`).
3. **Content Studio** — OpusClip / OpenShorts-style **no-chat video pipeline**:
   - **Partial window download only** (`yt-dlp --download-sections "*start-end" --force-keyframes-at-cuts`, capped at 720p) — never downloads the full video.
   - **Local video upload & fast CPU trim** (`ffmpeg -preset veryfast`).
   - **Word-by-word exact sync** via **Sarvam `saaras:v4`** (`timestamp_granularity="word"`), with YouTube caption fallback and zero LLM timestamp drift.
   - **5 clean floating caption templates** (no background boxes): *Minimal Clean*, *Warm Podcast*, *Soft Glow* (white halo + warm yellow active glow), *Editorial Sage*, and *Soft Focus*.
   - **Devanagari / Hindi font support** (`Nirmala UI` auto-selected for `[\u0900-\u097F]` scripts).
   - **Async live progress screen** (`202 Accepted` + real stage progress, percentage, elapsed timer, logs) + persistent sidebar History + playable `<video>` output (`HTTP 206 Range` streaming) with MP4 & SRT downloads.

## Project Structure
```text
backend/
  server.ts                  # Express API, SSE bridge, module mounts
  router.ts                  # Sarvam 105B intent router + streaming chat
  http-hardening.ts          # CORS allowlist & security headers
  modules/
    coding/routes.ts         # Coding task planner module
    work/routes.ts           # Work intent routing module
    content-studio/
      routes.ts              # Async job queue, Range streaming, uploads
      mediaEngine.ts         # Partial yt-dlp, ffmpeg, Sarvam STT, ASS render
      pipeline.ts            # Time parsing, word grouping, range specs
      templates.ts           # 5 clean floating caption templates
frontend/
  src/
    components/sider/        # Mode switcher, Back to Home, live History
    modules/
      coding/                # Coding workspace UI
      work/                  # Work chat wrapper
      content-studio/        # Source/window form, live waiting & output screens
```

## Security
- API keys (`SARVAM_API_KEY`) stay **strictly server-side** in `backend/.env` (gitignored, never exposed client-side).
- All user uploads, rendered clips, and `.env` files are excluded from version control.

## Local Setup
1. Copy `backend/.env.example` to `backend/.env` and set `SARVAM_API_KEY`.
2. Ensure `ffmpeg`/`ffprobe` and `yt-dlp` (or `python -m yt_dlp`) are available (optional `FFMPEG_PATH` / `FFPROBE_PATH` in `backend/.env`).
3. Backend: `cd backend && npm install && npm run dev` (port `4001`).
4. Frontend: `cd frontend && npm install && npm run dev` (port `8090`).

## License
**Non-Commercial Only — All Rights Reserved.** Commercial use is **strictly prohibited** without prior explicit written permission from the author. See [LICENSE](./LICENSE).
