import type { NextFunction, Request, RequestHandler, Response } from "express";

/**
 * HTTP-layer hardening: security headers, an explicit CORS allowlist, and
 * in-memory burst rate limiting. Transport-level limits apply to every route;
 * identity-aware limits are layered in server.ts after auth middleware runs.
 */

const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:8090",
  "http://127.0.0.1:8090",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

export const ALLOWED_CORS_HEADERS =
  "Origin, X-Requested-With, Content-Type, Accept, Authorization, x-api-key, anthropic-version, anthropic-beta, x-guest-device-id, x-chat-id";

/**
 * Number of reverse-proxy hops Express should trust when deriving `req.ip`.
 * Defaults to 1 on Vercel (the edge proxy appends the real client address as
 * the right-most X-Forwarded-For entry) and 0 for direct server deployments,
 * so a client-supplied X-Forwarded-For header cannot spoof its IP.
 */
export function resolveTrustProxyHops(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.TRUST_PROXY_HOPS;
  if (typeof raw === "string" && raw.trim() !== "") {
    const hops = Number(raw);
    if (Number.isInteger(hops) && hops >= 0 && hops <= 10) {
      return hops;
    }
  }
  return env.VERCEL ? 1 : 0;
}

export function resolveCorsOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const raw = env.CORS_ALLOWED_ORIGINS;
  if (typeof raw !== "string" || raw.trim() === "") {
    return [...DEFAULT_ALLOWED_ORIGINS];
  }
  return raw
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-site");

  // req.secure honors X-Forwarded-Proto only when Express trusts the proxy hop.
  // Never parse forwarding headers manually here.
  if (req.secure) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }

  if (
    req.path === "/route" ||
    req.path === "/api" ||
    req.path.startsWith("/api/") ||
    req.path.startsWith("/anthropic/") ||
    req.path.startsWith("/v1/") ||
    req.path === "/models"
  ) {
    res.setHeader("Cache-Control", "no-store");
  }
  next();
}

/**
 * CORS with an explicit origin allowlist. Requests without an Origin header
 * (server-to-server, curl) pass through. Browser origins not on the allowlist
 * receive no Access-Control-Allow-Origin header and are blocked by the browser.
 * Credentials are never enabled because authentication uses Bearer headers.
 */
export function createCorsMiddleware(allowedOrigins: string[] = resolveCorsOrigins()): RequestHandler {
  const allowed = new Set(allowedOrigins.map((origin) => origin.replace(/\/+$/, "")));

  return (req: Request, res: Response, next: NextFunction): void => {
    res.vary("Origin");
    const origin = req.headers.origin;
    const originAllowed = typeof origin === "string" && allowed.has(origin.replace(/\/+$/, ""));

    if (originAllowed) {
      res.setHeader("Access-Control-Allow-Origin", origin);
    }

    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
      if (originAllowed) {
        res.setHeader("Access-Control-Allow-Headers", ALLOWED_CORS_HEADERS);
        res.setHeader("Access-Control-Max-Age", "600");
      }
      res.status(204).end();
      return;
    }

    next();
  };
}

export interface RateLimitOptions {
  name: string;
  windowMs: number;
  /** Fixed maximum, or a per-request maximum (e.g. stricter for guests). */
  max: number | ((req: Request) => number);
  key: (req: Request) => string;
  message?: string;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateBucket>();
let requestCounter = 0;
const MAX_TRACKED_KEYS = 50_000;

function sweepExpired(now: number): void {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

function evictOne(): void {
  const oldestKey = buckets.keys().next().value;
  if (oldestKey !== undefined) buckets.delete(oldestKey);
}

/**
 * Fixed-window per-key burst limiter. In-memory per server instance; combine
 * with the database-backed lifetime/daily quotas in rate-limiter.ts.
 */
export function createRateLimit(options: RateLimitOptions): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    requestCounter += 1;
    if (requestCounter % 500 === 0) sweepExpired(now);

    const max = typeof options.max === "function" ? options.max(req) : options.max;
    const key = `${options.name}:${options.key(req)}`;
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      if (!bucket && buckets.size >= MAX_TRACKED_KEYS) {
        sweepExpired(now);
      }
      if (!bucket && buckets.size >= MAX_TRACKED_KEYS) {
        evictOne();
      }
      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    const resetSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    const remaining = Math.max(0, max - bucket.count);
    res.setHeader("RateLimit-Limit", String(max));
    res.setHeader("RateLimit-Remaining", String(remaining));
    res.setHeader("RateLimit-Reset", String(resetSeconds));

    if (bucket.count > max) {
      res.setHeader("Retry-After", String(resetSeconds));
      res.status(429).json({
        error: {
          type: "rate_limit_error",
          code: "RATE_LIMITED",
          message: options.message || "Too many requests. Please wait and try again.",
        },
      });
      return;
    }

    next();
  };
}

/** Test helper: clears all in-memory rate limit buckets. */
export function resetHttpRateLimits(): void {
  buckets.clear();
  requestCounter = 0;
}
