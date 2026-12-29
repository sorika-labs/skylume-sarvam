/**
 * Isolated cloud code execution via Vercel Sandbox REST API v2 (zero extra npm deps).
 * Secrets remain strictly server-side; every session is stopped immediately in `finally`
 * to protect Hobby/Free tier usage. Never falls back to raw host shell execution.
 */

export type SandboxRuntime = "node" | "python3";

export interface SandboxRunResult {
  ok: boolean;
  runtime: SandboxRuntime;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  provider: "vercel-sandbox";
  durationMs: number;
  error?: string;
}

const MAX_CODE_CHARS = 12_000;
const MAX_OUTPUT_CHARS = 16_000;
const SANDBOX_TIMEOUT_MS = 20_000;

function getVercelSandboxConfig(): {
  token: string;
  teamId: string;
  projectId: string;
} | null {
  const token = process.env["VERCEL_TOKEN"]?.trim();
  const teamId = process.env["VERCEL_TEAM_ID"]?.trim();
  const projectId = process.env["VERCEL_PROJECT_ID"]?.trim();
  if (!token || !teamId || !projectId) return null;
  return { token, teamId, projectId };
}

export function isVercelSandboxConfigured(): boolean {
  return getVercelSandboxConfig() !== null;
}

function parseLogStream(raw: string): { stdout: string; stderr: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { stdout: "", stderr: "" };
  const outLines: string[] = [];
  const errLines: string[] = [];
  let parsedAnyJson = false;

  for (const line of trimmed.split(/\r?\n/)) {
    const clean = line.trim();
    if (!clean) continue;
    try {
      const obj = JSON.parse(clean) as { stream?: string; data?: string; text?: string };
      if (typeof obj.data === "string" || typeof obj.text === "string") {
        parsedAnyJson = true;
        const text = obj.data ?? obj.text ?? "";
        if (obj.stream === "stderr") errLines.push(text);
        else outLines.push(text);
      }
    } catch {
      // plain text line fallback handled below
    }
  }

  if (parsedAnyJson) {
    return {
      stdout: outLines.join("").slice(0, MAX_OUTPUT_CHARS),
      stderr: errLines.join("").slice(0, MAX_OUTPUT_CHARS),
    };
  }
  return { stdout: trimmed.slice(0, MAX_OUTPUT_CHARS), stderr: "" };
}

export async function runCodeInVercelSandbox(
  runtime: SandboxRuntime,
  code: string,
): Promise<SandboxRunResult> {
  const startedAt = Date.now();
  const cfg = getVercelSandboxConfig();
  if (!cfg) {
    return {
      ok: false,
      runtime,
      stdout: "",
      stderr: "",
      exitCode: null,
      provider: "vercel-sandbox",
      durationMs: Date.now() - startedAt,
      error: "Vercel Sandbox is not configured on the server.",
    };
  }

  if (typeof code !== "string" || !code.trim()) {
    return {
      ok: false,
      runtime,
      stdout: "",
      stderr: "",
      exitCode: null,
      provider: "vercel-sandbox",
      durationMs: Date.now() - startedAt,
      error: "Code must be a non-empty string.",
    };
  }

  if (code.length > MAX_CODE_CHARS) {
    return {
      ok: false,
      runtime,
      stdout: "",
      stderr: "",
      exitCode: null,
      provider: "vercel-sandbox",
      durationMs: Date.now() - startedAt,
      error: `Code exceeds ${MAX_CODE_CHARS.toLocaleString()} character limit.`,
    };
  }

  const headers = {
    Authorization: `Bearer ${cfg.token}`,
    "Content-Type": "application/json",
  };
  const qs = `teamId=${encodeURIComponent(cfg.teamId)}`;
  let sessionId = "";

  try {
    // 1. Provision minimal ephemeral microVM (60s hard idle timeout).
    const createResp = await fetch(`https://api.vercel.com/v2/sandboxes?${qs}`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        project: cfg.projectId,
        timeout: 60_000,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const createText = await createResp.text();
    if (!createResp.ok) {
      return {
        ok: false,
        runtime,
        stdout: "",
        stderr: "",
        exitCode: null,
        provider: "vercel-sandbox",
        durationMs: Date.now() - startedAt,
        error: `Sandbox provision failed (${createResp.status}): ${createText.slice(0, 220)}`,
      };
    }
    const createJson = JSON.parse(createText) as {
      id?: string;
      sessionId?: string;
      sandbox?: { id?: string; sessionId?: string };
    };
    sessionId =
      createJson.sessionId ??
      createJson.id ??
      createJson.sandbox?.sessionId ??
      createJson.sandbox?.id ??
      "";
    if (!sessionId) {
      return {
        ok: false,
        runtime,
        stdout: "",
        stderr: "",
        exitCode: null,
        provider: "vercel-sandbox",
        durationMs: Date.now() - startedAt,
        error: "Sandbox API did not return a session ID.",
      };
    }

    // 2. Execute strictly allowlisted runtime command.
    const cmd = runtime === "python3" ? "python3" : "node";
    const args = runtime === "python3" ? ["-c", code] : ["-e", code];
    const runResp = await fetch(
      `https://api.vercel.com/v2/sandboxes/sessions/${encodeURIComponent(sessionId)}/cmd?${qs}`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          command: cmd,
          args,
          cwd: "/vercel/sandbox",
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    const runText = await runResp.text();
    if (!runResp.ok) {
      return {
        ok: false,
        runtime,
        stdout: "",
        stderr: "",
        exitCode: null,
        provider: "vercel-sandbox",
        durationMs: Date.now() - startedAt,
        error: `Sandbox command failed (${runResp.status}): ${runText.slice(0, 220)}`,
      };
    }
    const runJson = JSON.parse(runText) as {
      cmdId?: string;
      id?: string;
      command?: { id?: string; cmdId?: string; exitCode?: number | null };
    };
    const cmdId =
      runJson.cmdId ?? runJson.id ?? runJson.command?.cmdId ?? runJson.command?.id ?? "";
    let exitCode: number | null =
      typeof runJson.command?.exitCode === "number" ? runJson.command.exitCode : null;

    let stdout = "";
    let stderr = "";
    if (cmdId) {
      // 3. Wait for command completion (capped to 20s).
      const waitResp = await fetch(
        `https://api.vercel.com/v2/sandboxes/sessions/${encodeURIComponent(sessionId)}/cmd/${encodeURIComponent(cmdId)}?wait=true&${qs}`,
        { headers, signal: AbortSignal.timeout(SANDBOX_TIMEOUT_MS) },
      ).catch(() => null);
      if (waitResp?.ok) {
        const waitJson = (await waitResp.json().catch(() => null)) as {
          exitCode?: number | null;
          command?: { exitCode?: number | null };
        } | null;
        const ec = waitJson?.exitCode ?? waitJson?.command?.exitCode;
        if (typeof ec === "number") exitCode = ec;
      }

      // 4. Fetch combined stdout/stderr logs.
      const logsResp = await fetch(
        `https://api.vercel.com/v2/sandboxes/sessions/${encodeURIComponent(sessionId)}/cmd/${encodeURIComponent(cmdId)}/logs?${qs}`,
        { headers, signal: AbortSignal.timeout(10_000) },
      ).catch(() => null);
      if (logsResp?.ok) {
        const parsedLogs = parseLogStream(await logsResp.text());
        stdout = parsedLogs.stdout;
        stderr = parsedLogs.stderr;
      }
    }

    return {
      ok: exitCode === 0 || (exitCode === null && !stderr),
      runtime,
      stdout,
      stderr,
      exitCode,
      provider: "vercel-sandbox",
      durationMs: Date.now() - startedAt,
    };
  } catch (err) {
    return {
      ok: false,
      runtime,
      stdout: "",
      stderr: "",
      exitCode: null,
      provider: "vercel-sandbox",
      durationMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message.slice(0, 220) : "Sandbox execution failed.",
    };
  } finally {
    // 5. ALWAYS stop immediately so no idle microVM drains Hobby quota.
    if (sessionId) {
      await fetch(
        `https://api.vercel.com/v2/sandboxes/sessions/${encodeURIComponent(sessionId)}/stop?${qs}`,
        {
          method: "POST",
          headers,
          signal: AbortSignal.timeout(6_000),
        },
      ).catch(() => {});
    }
  }
}
