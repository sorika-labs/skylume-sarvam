# Apricity — Single-Container Production Dockerfile (Hugging Face Docker Space)
# Serves Frontend (packages/web/dist) + Backend API + WebSocket + Sarvam Proxy + Content Studio on PORT 7860.

FROM node:24-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive \
    NODE_ENV=production \
    PORT=7860 \
    HOST=0.0.0.0 \
    APRICITY_SERVER_HOST=0.0.0.0 \
    HOME=/home/node \
    PNPM_HOME=/pnpm \
    PATH="/pnpm:$PATH"

# System deps for native Node modules (node-pty) and Content Studio (FFmpeg + Indic fonts + OpenCV + yt-dlp)
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    ca-certificates \
    curl \
    ffmpeg \
    fonts-noto-core \
    fonts-dejavu-core \
    git \
    python3 \
    python3-pip \
    && pip3 install --no-cache-dir --break-system-packages opencv-python-headless yt-dlp \
    && rm -rf /var/lib/apt/lists/*

# Enable pnpm 10.33.2
RUN npm install -g pnpm@10.33.2

WORKDIR /app/apricity-harness

# Copy full workspace manifests + sources
COPY apricity-harness/ ./

# Install dependencies and build CLI runtime deps, server, and web frontend
RUN pnpm install --no-frozen-lockfile \
    && pnpm --filter "@apricity/cli^..." --workspace-concurrency=1 build \
    && pnpm --filter @apricity/server build \
    && pnpm --filter @apricity/web build

# Prepare writable config & upload directories for HF Space non-root/default user
RUN mkdir -p /data/.apricity/v2 /app/apricity-harness/uploads \
    && chmod -R 777 /data /app/apricity-harness/uploads

ENV APRICITY_WEB_STATIC_ROOT=/app/apricity-harness/packages/web/dist

# Ensure credential-secret exists at container boot (override via HF Secret APRICITY_CREDENTIAL_SECRET_FILE if desired)
CMD sh -c 'mkdir -p "$HOME/.apricity/v2"; if [ ! -f "$HOME/.apricity/v2/credential-secret" ]; then if [ -n "$APRICITY_CREDENTIAL_SECRET" ]; then printf "%s" "$APRICITY_CREDENTIAL_SECRET" > "$HOME/.apricity/v2/credential-secret"; else node -e "process.stdout.write(require(\"crypto\").randomBytes(32).toString(\"hex\"))" > "$HOME/.apricity/v2/credential-secret"; fi; chmod 600 "$HOME/.apricity/v2/credential-secret"; fi; exec node packages/server/dist/entry-http.js'

EXPOSE 7860
