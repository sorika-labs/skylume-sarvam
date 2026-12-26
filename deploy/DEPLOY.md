# Apricity Deployment Guide

## Architecture (Clean Separation — Zero Monorepo Breakage)

- **Frontend:** `apricity-harness/packages/web` + `apricity-harness/packages/ui` (builds to `packages/web/dist`)
- **Backend + Content Studio Worker:** `apricity-harness/packages/server` + `apps/apricity-cli` (runs FFmpeg, OpenCV, Sarvam proxy, Dictate STT, Document AI, and Dubbing)
- **Database:** **Supabase (PostgreSQL)** via `deploy/supabase-schema.sql` (plus local `node:sqlite` + JSON fallback when Supabase env vars aren't set)

---

## Step 1 — Supabase Database (2 min)

1. Create a free project on [supabase.com](https://supabase.com).
2. Open **SQL Editor → New Query**.
3. Copy-paste all of [`deploy/supabase-schema.sql`](./supabase-schema.sql) and click **Run**.
4. Copy these two values from **Project Settings → API**:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY` *(server-only secret — NEVER put in frontend or GitHub!)*

---

## Step 2 — Deploy Backend + App on Hugging Face Docker Space (FREE 16 GB RAM!)

1. Create a new Space on [huggingface.co/new-space](https://huggingface.co/new-space):
   - **SDK:** `Docker` (Blank)
   - **Hardware:** `CPU Basic (16 GB RAM, 2 vCPU)` — Free
2. Push this repo (root contains `Dockerfile`) or connect via GitHub.
3. Add **Space Secrets** (**Settings → Variables and secrets**):
   - `SARVAM_API_KEY` *(required)*
   - `APRICITY_CREDENTIAL_SECRET` *(any 64-char hex string from `openssl rand -hex 32`)*
   - `SUPABASE_URL` *(optional — enables cloud sync)*
   - `SUPABASE_SERVICE_ROLE_KEY` *(optional — enables cloud sync)*
   - `IMAGEKIT_PRIVATE_KEY` *(optional — saves rendered videos & images to ImageKit CDN)*
   - `IMAGEKIT_URL_ENDPOINT` *(optional — e.g. `https://ik.imagekit.io/your_id`)*
4. Once built, your single live HTTPS URL is ready:
   `https://<your-username>-<space-name>.hf.space`

---

## Step 3 — Optional Vercel Frontend Domain

If you also want a `*.vercel.app` URL:
1. Replace `YOUR_HF_SPACE.hf.space` in [`deploy/vercel.json`](./vercel.json) with your real HF Space domain and copy it to `apricity-harness/packages/web/vercel.json`.
2. In Vercel, import the repo with:
   - **Root Directory:** `apricity-harness/packages/web`
   - **Build Command:** `cd ../.. && pnpm --filter @apricity/web build`
   - **Output Directory:** `dist`
