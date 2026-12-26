import { useEffect, useState, type ReactNode } from "react";
import { Eye, EyeOff, LoaderCircle } from "lucide-react";
import { ApricityBrandMark } from "@apricity/ui";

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
    if (!session) {
      window.localStorage.removeItem(SUPABASE_AUTH_STORAGE_KEY);
    } else {
      window.localStorage.setItem(SUPABASE_AUTH_STORAGE_KEY, JSON.stringify(session));
    }
    window.dispatchEvent(new Event("apricity-auth-change"));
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

/**
 * Non-blocking soft auth flow:
 * - App opens directly into the workspace (no hard wall).
 * - Unauthenticated users see a clean prompt popup: [OK / Sign in] and [Later].
 * - Choosing Later dismisses the popup; Content Studio stays usable, while other
 *   workspace actions prompt sign-in so private data never mixes across accounts.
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
      // Handle Supabase Google OAuth implicit callback hash (#access_token=...&refresh_token=...)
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
        // Transient network error — keep cached session usable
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

  // When a guest clicks Later, allow Content Studio freely and prompt sign-in for chat/send actions.
  useEffect(() => {
    if (session || dialogView !== "closed") return;
    const isContentStudioActive = () =>
      Boolean(document.querySelector('aside button span')?.textContent?.includes("Back to"));

    const guardComposerInteraction = (e: Event) => {
      if (isContentStudioActive()) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      // Allow clicking sidebar navigation (Content Studio, Settings, Connect) and header toggles
      if (target.closest("aside") || target.closest("[data-desktop-logo-badge]")) return;
      const isComposer = Boolean(
        target.closest("textarea") ||
          target.closest("[contenteditable='true']") ||
          target.closest("form"),
      );
      if (isComposer) {
        e.preventDefault();
        e.stopPropagation();
        setDialogView("form");
      }
    };
    document.addEventListener("pointerdown", guardComposerInteraction, true);
    document.addEventListener("keydown", guardComposerInteraction, true);
    return () => {
      document.removeEventListener("pointerdown", guardComposerInteraction, true);
      document.removeEventListener("keydown", guardComposerInteraction, true);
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

  const activeIndex = mode === "signup" ? 1 : 0;

  return (
    <>
      {children}

      {!session && dialogView === "prompt" ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="apricity-auth-prompt-title"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 px-4 backdrop-blur-[3px]"
        >
          <section className="w-full max-w-[380px] rounded-2xl border border-border bg-card p-6 text-center shadow-[0_18px_50px_rgb(0_0_0/30%)]">
            <div className="mb-3 flex justify-center pointer-events-none">
              <ApricityBrandMark />
            </div>
            <h2
              id="apricity-auth-prompt-title"
              className="text-[20px] font-semibold tracking-[-0.02em] text-foreground"
            >
              Sign in to use Apricity
            </h2>
            <p className="mt-2 text-ui-sm leading-relaxed text-foreground-subtle">
              Create a free account to save chats, projects, and settings privately. You can still
              try Content Studio if you skip for now.
            </p>
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setDialogView("closed")}
                className="h-11 flex-1 cursor-pointer rounded-xl border border-border bg-background text-ui-base font-medium text-foreground transition hover:border-border-hover hover:bg-hover active:scale-[0.985]"
              >
                Later
              </button>
              <button
                type="button"
                onClick={() => setDialogView("form")}
                className="h-11 flex-1 cursor-pointer rounded-xl bg-[#2563eb] text-ui-base font-medium text-white shadow-xs transition hover:bg-[#1d4ed8] active:scale-[0.985]"
              >
                OK
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {!session && dialogView === "form" ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/55 px-4 py-8 backdrop-blur-[4px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDialogView("closed");
          }}
        >
          <section className="relative w-full max-w-[400px] rounded-2xl border border-border bg-card p-6 shadow-[0_18px_50px_rgb(0_0_0/32%)] sm:p-7">
            <div className="mb-6 flex flex-col items-center text-center">
              <div className="mb-3 pointer-events-none">
                <ApricityBrandMark />
              </div>
              <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-foreground">
                {mode === "signup" ? "Create your account" : "Welcome back"}
              </h1>
              <p className="mt-1 text-ui-sm text-foreground-subtle">
                {mode === "signup"
                  ? "Your projects, captions, and settings stay private."
                  : "Sign in to access your private workspace."}
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Authentication mode"
              className="relative mb-5 grid grid-cols-2 items-center rounded-xl border border-border bg-background p-1"
            >
              <span
                aria-hidden="true"
                style={{
                  transform: `translateX(${activeIndex * 100}%)`,
                  transitionTimingFunction: "var(--ease-out)",
                }}
                className="pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-lg bg-card shadow-xs transition-transform duration-[180ms] motion-reduce:transition-none"
              />
              <button
                type="button"
                role="tab"
                aria-selected={mode === "login"}
                onClick={() => {
                  setMode("login");
                  setError("");
                }}
                className={`relative z-10 h-9 cursor-pointer rounded-lg text-ui-base font-medium transition-colors ${
                  mode === "login"
                    ? "text-foreground"
                    : "text-foreground-subtle hover:text-foreground"
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "signup"}
                onClick={() => {
                  setMode("signup");
                  setError("");
                }}
                className={`relative z-10 h-9 cursor-pointer rounded-lg text-ui-base font-medium transition-colors ${
                  mode === "signup"
                    ? "text-foreground"
                    : "text-foreground-subtle hover:text-foreground"
                }`}
              >
                Sign up
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === "signup" ? (
                <div className="space-y-1.5">
                  <label
                    htmlFor="apricity-auth-name"
                    className="block text-ui-sm font-medium text-foreground-subtle"
                  >
                    Name
                  </label>
                  <input
                    id="apricity-auth-name"
                    type="text"
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Your name"
                    className="h-11 w-full rounded-xl border border-input-border bg-input px-3.5 text-ui-base text-foreground placeholder:text-foreground-subtlest focus:border-brand focus:outline-none"
                  />
                </div>
              ) : null}

              <div className="space-y-1.5">
                <label
                  htmlFor="apricity-auth-email"
                  className="block text-ui-sm font-medium text-foreground-subtle"
                >
                  Email
                </label>
                <input
                  id="apricity-auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="h-11 w-full rounded-xl border border-input-border bg-input px-3.5 text-ui-base text-foreground placeholder:text-foreground-subtlest focus:border-brand focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="apricity-auth-password"
                  className="block text-ui-sm font-medium text-foreground-subtle"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="apricity-auth-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === "signup" ? "At least 6 characters" : "Enter password"}
                    className="h-11 w-full rounded-xl border border-input-border bg-input pl-3.5 pr-11 text-ui-base text-foreground placeholder:text-foreground-subtlest focus:border-brand focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-foreground-subtle transition hover:bg-hover hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              {error ? (
                <div
                  role="alert"
                  className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-ui-sm text-destructive"
                >
                  {error}
                </div>
              ) : null}

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#2563eb] text-ui-base font-medium text-white shadow-xs transition-[background-color,transform] duration-100 hover:bg-[#1d4ed8] active:scale-[0.985] disabled:opacity-60"
              >
                {submitting ? <LoaderCircle className="size-4 animate-spin" /> : null}
                <span>{mode === "signup" ? "Create account" : "Sign in"}</span>
              </button>
            </form>

            <div className="my-4 flex items-center gap-3 text-ui-xs text-foreground-subtlest">
              <span className="h-px flex-1 bg-border" />
              <span>or</span>
              <span className="h-px flex-1 bg-border" />
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleGoogleAuth()}
              className="flex h-11 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-border bg-background text-ui-base font-medium text-foreground transition-[background-color,border-color,transform] duration-100 hover:border-border-hover hover:bg-hover active:scale-[0.985] disabled:opacity-60"
            >
              <svg className="size-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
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
              <span>{mode === "signup" ? "Sign up with Google" : "Sign in with Google"}</span>
            </button>

            <button
              type="button"
              onClick={() => setDialogView("closed")}
              className="mt-3 h-9 w-full cursor-pointer rounded-lg text-ui-sm text-foreground-subtle transition hover:text-foreground"
            >
              Later — browse Content Studio
            </button>
          </section>
        </div>
      ) : null}
    </>
  );
}
