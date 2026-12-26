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
        const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
        if (!headers.has("Authorization")) {
          headers.set("Authorization", `Bearer ${session.accessToken}`);
        }
        return originalFetch(input, { ...init, headers });
      }
    }
    return originalFetch(input, init);
  };
}

export function SupabaseAuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<StoredAuthSession | null>(() => readStoredAuthSession());
  const [checking, setChecking] = useState(true);
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    installApiAuthInterceptor();

    const signOut = () => {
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
    };
    (window as unknown as { __apricitySignOut?: () => void }).__apricitySignOut = signOut;

    let cancelled = false;
    const verify = async () => {
      const saved = readStoredAuthSession();
      if (!saved) {
        if (!cancelled) setChecking(false);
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
            setChecking(false);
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
              setChecking(false);
            }
            return;
          }
        }
      } catch {
        // Offline or transient network error — keep cached session usable
        if (!cancelled) {
          setChecking(false);
          return;
        }
      }
      writeStoredAuthSession(null);
      if (!cancelled) {
        setSession(null);
        setChecking(false);
      }
    };
    void verify();
    return () => {
      cancelled = true;
    };
  }, []);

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
        throw new Error(data?.error || (mode === "signup" ? "Could not create account." : "Invalid email or password."));
      }
      writeStoredAuthSession(data.session);
      setSession(data.session);
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="flex min-h-dvh w-full flex-col items-center justify-center bg-background text-foreground">
        <LoaderCircle className="size-5 animate-spin text-foreground-subtle" />
      </div>
    );
  }

  if (session) {
    return <>{children}</>;
  }

  const activeIndex = mode === "signup" ? 1 : 0;

  return (
    <main className="relative flex min-h-dvh w-full items-center justify-center overflow-hidden bg-background px-4 py-10 text-foreground">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(59,130,246,0.12),transparent_58%)]"
      />
      <section className="relative w-full max-w-[400px] rounded-2xl border border-border bg-card p-6 shadow-[0_12px_40px_rgb(0_0_0/18%)] sm:p-7">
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

        {/* Segmented Sign in | Sign up pill */}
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
            className={`relative z-10 h-9 rounded-lg text-ui-base font-medium transition-colors ${
              mode === "login" ? "text-foreground" : "text-foreground-subtle hover:text-foreground"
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
            className={`relative z-10 h-9 rounded-lg text-ui-base font-medium transition-colors ${
              mode === "signup" ? "text-foreground" : "text-foreground-subtle hover:text-foreground"
            }`}
          >
            Sign up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === "signup" ? (
            <div className="space-y-1.5">
              <label htmlFor="apricity-auth-name" className="block text-ui-sm font-medium text-foreground-subtle">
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
            <label htmlFor="apricity-auth-email" className="block text-ui-sm font-medium text-foreground-subtle">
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
            <label htmlFor="apricity-auth-password" className="block text-ui-sm font-medium text-foreground-subtle">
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
                className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-foreground-subtle transition hover:bg-hover hover:text-foreground"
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
            className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand text-ui-base font-medium text-white transition-[opacity,transform] duration-100 hover:opacity-95 active:scale-[0.985] disabled:opacity-60"
          >
            {submitting ? <LoaderCircle className="size-4 animate-spin" /> : null}
            <span>{mode === "signup" ? "Create account" : "Sign in"}</span>
          </button>
        </form>
      </section>
    </main>
  );
}
