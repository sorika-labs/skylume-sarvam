import { useEffect, useState, type ReactNode } from "react";
import { Eye, EyeOff, Globe, LoaderCircle, Lock, Mail, UserRound } from "lucide-react";

export interface StoredAuthSession {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    email: string;
    displayName: string;
  };
}

export const SUPABASE_AUTH_STORAGE_KEY = "apricity-supabase-auth";

export function readStoredAuthSession(): StoredAuthSession | null {
  try {
    const raw = window.localStorage.getItem(SUPABASE_AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAuthSession>;
    if (!parsed?.accessToken || !parsed?.user?.id || !parsed?.user?.email) return null;
    return parsed as StoredAuthSession;
  } catch {
    return null;
  }
}

export function writeStoredAuthSession(session: StoredAuthSession | null): void {
  try {
    const prevWsUserId = (
      window as unknown as { __APRICITY_WS_USER_ID__?: string | null }
    ).__APRICITY_WS_USER_ID__;
    const prevWsHasToken = (
      window as unknown as { __APRICITY_WS_HAS_TOKEN__?: boolean }
    ).__APRICITY_WS_HAS_TOKEN__;
    const nextUserId = session?.user?.id ?? null;
    const nextHasToken = Boolean(session?.accessToken);
    if (!session) {
      window.localStorage.removeItem(SUPABASE_AUTH_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SUPABASE_AUTH_STORAGE_KEY, JSON.stringify(session));
    }
    window.dispatchEvent(new Event("apricity-auth-change"));
    // Reconnect /ws under the newly verified user JWT whenever auth identity changes
    // or a previously unauthenticated/expired socket gets a fresh token.
    if (
      prevWsUserId !== undefined &&
      (prevWsUserId !== nextUserId || (prevWsHasToken === false && nextHasToken))
    ) {
      window.setTimeout(() => window.location.reload(), 60);
    }
  } catch {
    // ignore storage quota errors
  }
}

let fetchInterceptorInstalled = false;

/**
 * Automatically attaches `Authorization: Bearer <supabase-jwt>` to every `/api/*` request
 * so Cloud Projects, Personalization, and Content Studio stay strictly isolated per user.
 */
export function installApiAuthInterceptor(): void {
  if (fetchInterceptorInstalled || typeof window === "undefined") return;
  fetchInterceptorInstalled = true;
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const isApiCall =
      urlStr.startsWith("/api/") ||
      urlStr.includes(`${window.location.origin}/api/`);
    if (isApiCall && !urlStr.startsWith("/api/auth/")) {
      const session = readStoredAuthSession();
      if (session?.accessToken) {
        const headers = new Headers(
          init?.headers ?? (input instanceof Request ? input.headers : undefined),
        );
        if (!headers.has("Authorization")) {
          headers.set("Authorization", `Bearer ${session.accessToken}`);
        }
        return originalFetch(input, { ...init, headers });
      }
    }
    return originalFetch(input, init);
  };
}

function GoogleMark() {
  return (
    <svg className="size-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

function ApricityShowcaseVisual() {
  return (
    <div
      className="relative hidden overflow-hidden rounded-[22px] p-9 text-white lg:flex lg:flex-col lg:justify-between"
      style={{
        background:
          "radial-gradient(120% 90% at 86% 84%, rgba(79, 108, 255, 0.55) 0%, rgba(45, 56, 152, 0.85) 45%, #232864 100%)",
      }}
    >
      {/* Subtle soft ambient glow & translucent geometric fan petals */}
      <svg
        aria-hidden="true"
        viewBox="0 0 600 600"
        className="pointer-events-none absolute -bottom-24 -right-24 h-[560px] w-[560px]"
      >
        <defs>
          <linearGradient id="ap-petal-1" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(130, 165, 255, 0.92)" />
            <stop offset="55%" stopColor="rgba(56, 86, 255, 0.72)" />
            <stop offset="100%" stopColor="rgba(18, 24, 72, 0.4)" />
          </linearGradient>
          <linearGradient id="ap-petal-2" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(185, 210, 255, 0.9)" />
            <stop offset="45%" stopColor="rgba(79, 114, 255, 0.65)" />
            <stop offset="100%" stopColor="rgba(30, 38, 105, 0.25)" />
          </linearGradient>
          <radialGradient id="ap-core-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(14, 18, 52, 0.95)" />
            <stop offset="70%" stopColor="rgba(26, 33, 88, 0.55)" />
            <stop offset="100%" stopColor="rgba(45, 56, 152, 0)" />
          </radialGradient>
        </defs>
        <g transform="translate(360,360)">
          <rect
            x="-64"
            y="-280"
            width="128"
            height="220"
            rx="16"
            transform="rotate(-78)"
            fill="url(#ap-petal-2)"
            stroke="rgba(255,255,255,0.45)"
            strokeWidth="1.5"
          />
          <rect
            x="-68"
            y="-295"
            width="136"
            height="235"
            rx="16"
            transform="rotate(-44)"
            fill="url(#ap-petal-1)"
            stroke="rgba(255,255,255,0.55)"
            strokeWidth="1.5"
          />
          <rect
            x="-70"
            y="-300"
            width="140"
            height="240"
            rx="16"
            transform="rotate(-8)"
            fill="url(#ap-petal-2)"
            stroke="rgba(255,255,255,0.6)"
            strokeWidth="1.5"
          />
          <rect
            x="-66"
            y="-280"
            width="132"
            height="225"
            rx="16"
            transform="rotate(28)"
            fill="url(#ap-petal-1)"
            stroke="rgba(255,255,255,0.4)"
            strokeWidth="1.5"
          />
          <circle cx="0" cy="0" r="108" fill="url(#ap-core-glow)" />
        </g>
      </svg>

      {/* Top brand block */}
      <div className="relative z-10">
        <div className="mb-5 flex size-12 items-center justify-center rounded-2xl bg-white shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
          <svg viewBox="0 0 32 32" className="size-7" aria-hidden="true">
            <rect x="6" y="6" width="10" height="10" rx="5" fill="#2563eb" />
            <rect x="16" y="6" width="10" height="10" rx="5" fill="#4f46e5" />
            <rect x="6" y="16" width="10" height="10" rx="5" fill="#3b82f6" />
            <rect x="16" y="16" width="10" height="10" rx="5" fill="#6366f1" />
          </svg>
        </div>
        <div className="text-[19px] font-bold tracking-[0.04em] text-white">APRICITY</div>
        <p className="mt-1.5 max-w-[300px] text-[15px] leading-relaxed text-white/75">
          All-in-one workspace has never been simpler.
        </p>
      </div>

      {/* Bottom 2-column subtle info */}
      <div className="relative z-10 grid grid-cols-2 gap-6 border-t border-white/15 pt-6">
        <div>
          <div className="text-[13.5px] font-semibold text-white">Work &amp; Content</div>
          <p className="mt-1 text-[12.5px] leading-relaxed text-white/70">
            Sarvam 105B, Dictate &amp; word-synced Indic captions in one space.
          </p>
        </div>
        <div>
          <div className="text-[13.5px] font-semibold text-white">Private by default</div>
          <p className="mt-1 text-[12.5px] leading-relaxed text-white/70">
            Your projects, clips, and settings stay isolated via Supabase Auth.
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Non-blocking soft auth flow:
 * - App opens directly into the workspace (no hard wall).
 * - Unauthenticated users see a clean light popup: [OK] and [Later].
 * - Clicking OK (or sidebar Connect) opens the forced-LIGHT split-screen Login / Register view.
 * - Choosing Later keeps Content Studio usable; private workspace actions prompt sign-in.
 */
export function SupabaseAuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<StoredAuthSession | null>(() => readStoredAuthSession());
  const [dialogView, setDialogView] = useState<"closed" | "prompt" | "form">(() =>
    readStoredAuthSession() ? "closed" : "prompt",
  );
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [keepLoggedIn, setKeepLoggedIn] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    installApiAuthInterceptor();

    const w = window as unknown as {
      __apricitySignOut?: () => void;
      __apricityOpenAuth?: () => void;
    };

    w.__apricitySignOut = () => {
      const current = readStoredAuthSession();
      if (current?.accessToken) {
        void fetch("/api/auth/logout", {
          method: "POST",
          headers: { Authorization: `Bearer ${current.accessToken}` },
        }).catch(() => {});
      }
      writeStoredAuthSession(null);
      setSession(null);
      setPassword("");
      setDialogView("prompt");
    };

    w.__apricityOpenAuth = () => {
      setError("");
      setDialogView("form");
    };

    let cancelled = false;
    const verify = async () => {
      if (window.location.hash && window.location.hash.includes("access_token=")) {
        const hashParams = new URLSearchParams(window.location.hash.slice(1));
        const accessToken = hashParams.get("access_token")?.trim() || "";
        const refreshToken = hashParams.get("refresh_token")?.trim() || "";
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
        if (accessToken) {
          try {
            const meResp = await fetch("/api/auth/me", {
              headers: { Authorization: `Bearer ${accessToken}` },
            });
            if (meResp.ok) {
              const data = (await meResp.json()) as { user: StoredAuthSession["user"] };
              const oauthSession: StoredAuthSession = {
                accessToken,
                refreshToken,
                user: data.user,
              };
              writeStoredAuthSession(oauthSession);
              if (!cancelled) {
                setSession(oauthSession);
                setDialogView("closed");
              }
              return;
            }
          } catch {
            // fall through to normal session check
          }
        }
      }

      const saved = readStoredAuthSession();
      if (!saved) {
        if (!cancelled) setDialogView("prompt");
        return;
      }
      try {
        const meResp = await fetch("/api/auth/me", {
          headers: { Authorization: `Bearer ${saved.accessToken}` },
        });
        if (meResp.ok) {
          const data = (await meResp.json()) as { user: StoredAuthSession["user"] };
          const updated: StoredAuthSession = { ...saved, user: data.user };
          writeStoredAuthSession(updated);
          if (!cancelled) {
            setSession(updated);
            setDialogView("closed");
          }
          return;
        }
        if (saved.refreshToken) {
          const refResp = await fetch("/api/auth/refresh", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ refreshToken: saved.refreshToken }),
          });
          if (refResp.ok) {
            const refData = (await refResp.json()) as { session: StoredAuthSession };
            writeStoredAuthSession(refData.session);
            if (!cancelled) {
              setSession(refData.session);
              setDialogView("closed");
            }
            return;
          }
        }
      } catch {
        return;
      }
      writeStoredAuthSession(null);
      if (!cancelled) {
        setSession(null);
        setDialogView("prompt");
      }
    };
    void verify();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (session || dialogView !== "closed") return;
    const isContentStudioActive = () =>
      Boolean(document.querySelector('[data-content-studio-active="true"]'));

    const guardComposerInteraction = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      // Never block anything inside Content Studio!
      if (isContentStudioActive() || target.closest('[data-content-studio-active="true"]')) {
        return;
      }
      // Never block sidebar navigation, theme/language menus, settings, or auth dialogs
      if (
        target.closest("aside") ||
        target.closest('[role="dialog"]') ||
        target.closest('[role="menu"]') ||
        target.closest("[data-desktop-logo-badge]")
      ) {
        return;
      }
      const isComposer = Boolean(
        target.closest("textarea") || target.closest("[contenteditable='true']"),
      );
      if (isComposer) {
        e.preventDefault();
        e.stopPropagation();
        setDialogView("form");
      }
    };
    document.addEventListener("pointerdown", guardComposerInteraction, true);
    return () => {
      document.removeEventListener("pointerdown", guardComposerInteraction, true);
    };
  }, [session, dialogView]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Please fill in your email and password.");
      return;
    }
    if (mode === "signup" && password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    setSubmitting(true);
    try {
      const endpoint = mode === "signup" ? "/api/auth/signup" : "/api/auth/login";
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: trimmedEmail,
          password,
          ...(mode === "signup" ? { displayName: displayName.trim() } : {}),
        }),
      });
      const data = (await resp.json().catch(() => null)) as {
        session?: StoredAuthSession;
        error?: string;
      } | null;
      if (!resp.ok || !data?.session) {
        throw new Error(
          data?.error ||
            (mode === "signup" ? "Could not create account." : "Invalid email or password."),
        );
      }
      writeStoredAuthSession(data.session);
      setSession(data.session);
      setDialogView("closed");
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleAuth = async () => {
    setError("");
    setSubmitting(true);
    try {
      const redirectTo = `${window.location.origin}/`;
      const resp = await fetch(
        `/api/auth/oauth/google?redirectTo=${encodeURIComponent(redirectTo)}`,
      );
      const data = (await resp.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!resp.ok || !data?.url) {
        throw new Error(data?.error || "Could not start Google sign-in.");
      }
      window.location.href = data.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start Google sign-in.");
      setSubmitting(false);
    }
  };

  return (
    <>
      {children}

      {/* Soft welcome prompt (forced light theme regardless of system/app dark mode) */}
      {!session && dialogView === "prompt" ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="apricity-auth-prompt-title"
          style={{ colorScheme: "light" }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/35 px-4 backdrop-blur-[3px]"
        >
          <section className="w-full max-w-[390px] rounded-2xl border border-[#e5e7eb] bg-white p-6 text-center text-[#0f172a] shadow-[0_24px_60px_rgba(15,23,42,0.18)]">
            <div className="mb-3 flex justify-center pointer-events-none">
              <div className="flex size-12 items-center justify-center rounded-full border border-[#e5e7eb] bg-[#f8fafc]">
                <UserRound className="size-5 text-[#334155]" />
              </div>
            </div>
            <h2
              id="apricity-auth-prompt-title"
              className="text-[20px] font-semibold tracking-[-0.02em] text-[#0f172a]"
            >
              Sign in to use Apricity
            </h2>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#64748b]">
              Save your chats, projects, and settings privately. Skip for now to explore Content
              Studio.
            </p>
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setDialogView("closed")}
                className="h-11 flex-1 cursor-pointer rounded-xl border border-[#e2e8f0] bg-white text-[14px] font-medium text-[#334155] transition hover:bg-[#f8fafc] active:scale-[0.985]"
              >
                Later
              </button>
              <button
                type="button"
                onClick={() => setDialogView("form")}
                style={{
                  background: "linear-gradient(180deg, #4b55b8 0%, #37408f 100%)",
                }}
                className="h-11 flex-1 cursor-pointer rounded-xl text-[14px] font-medium text-white shadow-[0_4px_12px_rgba(55,64,143,0.28)] transition hover:opacity-95 active:scale-[0.985]"
              >
                OK
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {/* Full-screen Split Auth View (strictly LIGHT theme regardless of system/app dark mode) */}
      {!session && dialogView === "form" ? (
        <div
          role="dialog"
          aria-modal="true"
          style={{ colorScheme: "light" }}
          className="fixed inset-0 z-[100] grid min-h-dvh w-full grid-cols-1 overflow-y-auto bg-white p-3 text-[#0f172a] lg:grid-cols-2 lg:gap-3"
        >
          {/* Left Form Panel */}
          <div className="flex min-h-[calc(100dvh-1.5rem)] flex-col justify-between px-4 py-4 sm:px-8 sm:py-5">
            {/* Top Bar */}
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setDialogView("closed")}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg text-[#0f172a]"
              >
                <div className="flex size-8 items-center justify-center rounded-full bg-[#37408f]">
                  <span className="size-3 rounded-full bg-white/90" />
                </div>
                <span className="text-[15px] font-semibold tracking-[-0.01em] text-[#0f172a]">
                  Apricity
                </span>
              </button>

              <div className="flex items-center gap-2.5 text-[13px] text-[#64748b]">
                <span className="hidden sm:inline">
                  {mode === "login" ? "Don't have an account?" : "Already have an account?"}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMode((m) => (m === "login" ? "signup" : "login"));
                    setError("");
                  }}
                  className="h-9 cursor-pointer rounded-lg border border-[#e2e8f0] bg-white px-3.5 text-[13px] font-medium text-[#0f172a] transition hover:bg-[#f8fafc] active:scale-[0.98]"
                >
                  {mode === "login" ? "Register" : "Login"}
                </button>
              </div>
            </div>

            {/* Centered Auth Form */}
            <div className="mx-auto my-8 w-full max-w-[360px]">
              <div className="mb-6 flex flex-col items-center text-center">
                <div className="mb-4 flex size-14 items-center justify-center rounded-full border border-[#eef2f6] bg-[#f8fafc] shadow-xs">
                  <UserRound className="size-6 text-[#475569]" strokeWidth={1.75} />
                </div>
                <h1 className="text-[24px] font-semibold tracking-[-0.025em] text-[#0f172a]">
                  {mode === "login" ? "Login to your account" : "Create your account"}
                </h1>
                <p className="mt-1 text-[13.5px] text-[#64748b]">
                  {mode === "login"
                    ? "Enter your details to login."
                    : "Start using Apricity in seconds."}
                </p>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleGoogleAuth()}
                className="flex h-11 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-[#e2e8f0] bg-white text-[14px] font-medium text-[#0f172a] shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:bg-[#f8fafc] active:scale-[0.985] disabled:opacity-60"
              >
                <GoogleMark />
                <span>{mode === "login" ? "Continue with Google" : "Sign up with Google"}</span>
              </button>

              <div className="my-5 flex items-center gap-3 text-[11.5px] font-medium uppercase tracking-[0.06em] text-[#94a3b8]">
                <span className="h-px flex-1 bg-[#e2e8f0]" />
                <span>or</span>
                <span className="h-px flex-1 bg-[#e2e8f0]" />
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === "signup" ? (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="apricity-auth-name"
                      className="block text-[13px] font-medium text-[#1e293b]"
                    >
                      Full Name<span className="text-[#4f46e5]">*</span>
                    </label>
                    <div className="relative">
                      <UserRound className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#94a3b8]" />
                      <input
                        id="apricity-auth-name"
                        type="text"
                        autoComplete="name"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Your name"
                        className="h-11 w-full rounded-xl border border-[#e2e8f0] bg-white pl-10 pr-3.5 text-[14px] text-[#0f172a] placeholder:text-[#94a3b8] transition focus:border-[#4b55b8] focus:outline-none focus:ring-2 focus:ring-[#4b55b8]/15"
                      />
                    </div>
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <label
                    htmlFor="apricity-auth-email"
                    className="block text-[13px] font-medium text-[#1e293b]"
                  >
                    Email Address<span className="text-[#4f46e5]">*</span>
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#94a3b8]" />
                    <input
                      id="apricity-auth-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="hello@example.com"
                      className="h-11 w-full rounded-xl border border-[#e2e8f0] bg-white pl-10 pr-3.5 text-[14px] text-[#0f172a] placeholder:text-[#94a3b8] transition focus:border-[#4b55b8] focus:outline-none focus:ring-2 focus:ring-[#4b55b8]/15"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="apricity-auth-password"
                    className="block text-[13px] font-medium text-[#1e293b]"
                  >
                    Password<span className="text-[#4f46e5]">*</span>
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#94a3b8]" />
                    <input
                      id="apricity-auth-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete={mode === "signup" ? "new-password" : "current-password"}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === "signup" ? "At least 6 characters" : "••••••••••••"}
                      className="h-11 w-full rounded-xl border border-[#e2e8f0] bg-white pl-10 pr-11 text-[14px] text-[#0f172a] placeholder:text-[#94a3b8] transition focus:border-[#4b55b8] focus:outline-none focus:ring-2 focus:ring-[#4b55b8]/15"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-[#94a3b8] transition hover:bg-[#f1f5f9] hover:text-[#334155]"
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5 text-[13px]">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-[#475569]">
                    <input
                      type="checkbox"
                      checked={keepLoggedIn}
                      onChange={(e) => setKeepLoggedIn(e.target.checked)}
                      className="size-4 rounded border-[#cbd5e1] accent-[#37408f]"
                    />
                    <span>Keep me logged in</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setDialogView("closed")}
                    className="cursor-pointer font-medium text-[#37408f] underline-offset-4 hover:underline"
                  >
                    Use Studio only
                  </button>
                </div>

                {error ? (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700"
                  >
                    {error}
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    background: "linear-gradient(180deg, #4b55b8 0%, #37408f 100%)",
                  }}
                  className="mt-1 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[14px] font-medium text-white shadow-[0_6px_18px_rgba(55,64,143,0.28)] transition hover:opacity-95 active:scale-[0.985] disabled:opacity-60"
                >
                  {submitting ? <LoaderCircle className="size-4 animate-spin" /> : null}
                  <span>{mode === "login" ? "Login" : "Create account"}</span>
                </button>
              </form>
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[#94a3b8]">
              <div className="flex items-center gap-2.5">
                <span>© 2026 Apricity</span>
                <span aria-hidden="true">·</span>
                <a href="/privacy" className="text-[#64748b] no-underline hover:text-[#0f172a]">
                  Privacy
                </a>
                <a href="/terms" className="text-[#64748b] no-underline hover:text-[#0f172a]">
                  Terms
                </a>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[#64748b]">
                <Globe className="size-3.5" />
                <span>ENG</span>
              </span>
            </div>
          </div>

          {/* Right Sapphire Showcase Panel */}
          <ApricityShowcaseVisual />
        </div>
      ) : null}
    </>
  );
}
