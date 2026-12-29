import { ArrowLeft } from "lucide-react";

function ApricityLogoMark() {
  return (
    <span className="flex size-8 items-center justify-center rounded-xl bg-white shadow-[0_2px_10px_rgba(37,99,235,0.14)] ring-1 ring-[#e5e7eb]">
      <svg viewBox="0 0 32 32" className="size-5" aria-hidden="true">
        <rect x="6" y="6" width="10" height="10" rx="5" fill="#2563eb" />
        <rect x="16" y="6" width="10" height="10" rx="5" fill="#4f46e5" />
        <rect x="6" y="16" width="10" height="10" rx="5" fill="#3b82f6" />
        <rect x="16" y="16" width="10" height="10" rx="5" fill="#6366f1" />
      </svg>
    </span>
  );
}

function LegalShell({
  active,
  title,
  updated,
  children,
}: {
  active: "privacy" | "terms";
  title: string;
  updated: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[#fafafa] text-[#0f172a]">
      <header className="sticky top-0 z-10 border-b border-[#e5e7eb]/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-5 py-3.5">
          <a href="/" className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-[#0f172a] no-underline">
            <ApricityLogoMark />
            <span>Apricity</span>
          </a>
          <div className="flex items-center gap-4 text-[13px]">
            <a
              href="/privacy"
              className={`no-underline transition ${active === "privacy" ? "font-semibold text-[#2563eb]" : "text-[#64748b] hover:text-[#0f172a]"}`}
            >
              Privacy
            </a>
            <a
              href="/terms"
              className={`no-underline transition ${active === "terms" ? "font-semibold text-[#2563eb]" : "text-[#64748b] hover:text-[#0f172a]"}`}
            >
              Terms
            </a>
            <a
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2e8f0] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#0f172a] no-underline transition hover:bg-[#f8fafc]"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>Back to app</span>
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 py-12">
        <div className="rounded-2xl border border-[#e5e7eb] bg-white p-7 shadow-[0_1px_3px_rgba(15,23,42,0.04)] sm:p-10">
          <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-[#64748b]">
            Last updated: {updated}
          </p>
          <h1 className="mt-2 text-[28px] font-semibold tracking-[-0.02em] text-[#0f172a] sm:text-[32px]">
            {title}
          </h1>
          <div className="mt-7 space-y-6 text-[14.5px] leading-relaxed text-[#334155]">
            {children}
          </div>
        </div>
        <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 px-1 text-[12.5px] text-[#64748b]">
          <span>© 2026 Apricity · Built with Sarvam AI</span>
          <div className="flex items-center gap-4">
            <a href="/privacy" className="text-[#64748b] no-underline hover:text-[#0f172a]">
              Privacy Policy
            </a>
            <a href="/terms" className="text-[#64748b] no-underline hover:text-[#0f172a]">
              Terms &amp; Conditions
            </a>
            <a
              href="https://github.com/sorika-labs/skylume-sarvam"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#64748b] no-underline hover:text-[#0f172a]"
            >
              GitHub
            </a>
          </div>
        </footer>
      </main>
    </div>
  );
}

function Section({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-[#0f172a]">{heading}</h2>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

export function PrivacyPolicyPage() {
  return (
    <LegalShell active="privacy" title="Privacy Policy" updated="December 29, 2026">
      <p>
        Apricity (&quot;we&quot;, &quot;our&quot;) is an AI workspace and Content Studio built with
        Sarvam AI. This Privacy Policy explains what information we collect, how it is processed,
        and the controls you have over your data when using the Apricity web application.
      </p>

      <Section heading="1. Information We Collect">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Account details:</strong> Your email address, display name, and authentication
            identifier managed through Supabase Auth when you sign in.
          </li>
          <li>
            <strong>Conversations and workspace items:</strong> Prompts, assistant responses, task
            titles, and daily usage counters tied strictly to your user ID.
          </li>
          <li>
            <strong>Content Studio media:</strong> Video clips you upload and captions, translations,
            or dubbed outputs generated for your project.
          </li>
        </ul>
      </Section>

      <Section heading="2. How We Use Your Data">
        <p>
          We use your data solely to operate Apricity: authenticate your session, isolate your
          conversations from other users, run AI inference and web search requests, generate video
          captions/translations/dubbing, enforce daily fair-use limits, and keep your chat history
          synced across sessions. We do not sell your personal information.
        </p>
      </Section>

      <Section heading="3. Third-Party Services">
        <p>To deliver core features, requests are processed by these providers as needed:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li><strong>Sarvam AI:</strong> Chat reasoning (<code>sarvam-105b</code>), translation (<code>mayura:v1</code>), speech synthesis (<code>bulbul</code>), and dubbing APIs.</li>
          <li><strong>Supabase:</strong> Authentication and per-user Postgres storage with strict owner isolation.</li>
          <li><strong>Tavily:</strong> Live web search queries triggered during chat.</li>
          <li><strong>Vercel &amp; Hugging Face Spaces:</strong> Frontend hosting, backend compute, and isolated sandbox execution.</li>
          <li><strong>Cloudinary (and Supabase Storage fallback):</strong> Video storage and delivery for Content Studio outputs.</li>
        </ul>
      </Section>

      <Section heading="4. Security &amp; Isolation">
        <p>
          Every authenticated API call and WebSocket conversation is bound to your verified user ID.
          Other users cannot read, rename, or delete your conversations. HTML/SVG previews opened
          from chat render inside an isolated sandboxed iframe with no access to your cookies,
          local storage, or authentication tokens. API keys remain strictly server-side.
        </p>
      </Section>

      <Section heading="5. Retention &amp; Deletion">
        <p>
          You can rename or permanently delete any conversation directly from the sidebar at any
          time. Deleting a conversation removes both the active task and its mirrored record and
          messages from our database. Temporary server files and sandbox environments are ephemeral.
        </p>
      </Section>

      <Section heading="6. Contact">
        <p>
          For privacy questions or data deletion requests, open an issue on our public repository at{" "}
          <a
            href="https://github.com/sorika-labs/skylume-sarvam/issues"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[#2563eb] underline-offset-2 hover:underline"
          >
            github.com/sorika-labs/skylume-sarvam
          </a>
          .
        </p>
      </Section>
    </LegalShell>
  );
}

export function TermsPage() {
  return (
    <LegalShell active="terms" title="Terms & Conditions" updated="December 29, 2026">
      <p>
        By accessing or using Apricity, you agree to these Terms &amp; Conditions. Apricity is
        provided as a beta/hackathon release (&quot;as is&quot;) without warranties of uptime,
        uninterrupted availability, or error-free output.
      </p>

      <Section heading="1. Acceptable Use">
        <p>You agree not to use Apricity to:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Violate any applicable law or infringe on another person&apos;s intellectual property or privacy.</li>
          <li>Attempt to bypass authentication, rate limits, daily usage caps, or per-user isolation controls.</li>
          <li>Abuse the backend, run malicious payloads, or upload illegal/harmful content.</li>
        </ul>
      </Section>

      <Section heading="2. Accounts &amp; Fair Use">
        <p>
          You are responsible for keeping your account credentials secure. Hosted AI models are
          subject to daily fair-use token limits and per-minute rate limits to keep the service
          responsive for everyone. We may pause or restrict accounts that abuse the platform.
        </p>
      </Section>

      <Section heading="3. AI-Generated Output">
        <p>
          Responses, translations, dubbing, and code generated by AI models may contain inaccuracies
          or omissions. Review outputs carefully before relying on them in production, legal,
          financial, or medical decisions.
        </p>
      </Section>

      <Section heading="4. Uploaded Media &amp; Content Rights">
        <p>
          You retain ownership of the videos and content you upload to Content Studio and the
          outputs generated from them. By uploading media, you confirm that you own the rights or
          have permission to process, caption, translate, and dub that content (including any voices
          featured in it).
        </p>
      </Section>

      <Section heading="5. Third-Party Dependencies">
        <p>
          Apricity integrates with third-party services including Sarvam AI, Supabase, Tavily,
          Vercel, Hugging Face Spaces, and Cloudinary. Availability of specific features may depend
          on those providers.
        </p>
      </Section>

      <Section heading="6. Changes &amp; Deletion">
        <p>
          You may stop using Apricity and delete your conversations from the sidebar at any time.
          We may update these Terms as the product evolves; continued use after updates means you
          accept the revised Terms.
        </p>
      </Section>
    </LegalShell>
  );
}
