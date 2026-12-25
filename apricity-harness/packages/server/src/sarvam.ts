import fs from "node:fs";
import path from "node:path";

export type RouteCapability = "video" | "translation" | "document" | "coding" | "unclear";

export interface RouteResponse {
  capability: RouteCapability;
  reasoning: string;
  suggested_steps: string[];
}

const VALID_CAPABILITIES = new Set<RouteCapability>([
  "video",
  "translation",
  "document",
  "coding",
  "unclear",
]);

const ROUTER_SYSTEM_PROMPT = `You are the intent router for Apricity (Universal Execution Agent).
Classify the user's request into EXACTLY ONE capability:
- "coding": writing, editing, debugging, reviewing, or explaining code / web apps / scripts
- "translation": translating or dubbing content into another language
- "video": video editing, clipping, captions, subtitles, or Content Studio tasks (when no translation/dubbing is requested)
- "document": summarizing, analyzing, extracting from, or researching documents/papers
- "unclear": anything outside those capabilities (e.g. general greeting, day planning, unrelated chat)

Respond ONLY with valid JSON matching this exact shape (no markdown fences, no extra prose):
{
  "capability": "coding" | "video" | "translation" | "document" | "unclear",
  "reasoning": "one concise sentence explaining the classification",
  "suggested_steps": ["step 1", "step 2"]
}`;

let envLoaded = false;

/**
 * Minimal zero-dependency .env loader for @apricity/server.
 * Never overwrites variables already present in process.env.
 */
export function loadServerEnvFiles(extraRoots: string[] = []): void {
  if (envLoaded) return;
  envLoaded = true;
  const cwd = process.cwd();
  const candidates = [
    path.resolve(cwd, ".env"),
    path.resolve(cwd, ".env.local"),
    path.resolve(cwd, "../.env"),
    path.resolve(cwd, "../../.env"),
    path.resolve(cwd, "../../.env.local"),
    ...extraRoots.flatMap((r) => [path.resolve(r, ".env"), path.resolve(r, ".env.local")]),
  ];

  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    try {
      const content = fs.readFileSync(file, "utf8");
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const eqIdx = line.indexOf("=");
        if (eqIdx <= 0) continue;
        const key = line.slice(0, eqIdx).trim();
        let val = line.slice(eqIdx + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (key && process.env[key] === undefined) {
          process.env[key] = val;
        }
      }
    } catch {
      // ignore unreadable env file
    }
  }
}

export function getSarvamStatus(): {
  configured: boolean;
  model: string;
  baseUrl: string;
} {
  loadServerEnvFiles();
  return {
    configured: Boolean(process.env["SARVAM_API_KEY"]?.trim()),
    model: process.env["SARVAM_MODEL"]?.trim() || "sarvam-105b",
    baseUrl: (process.env["SARVAM_BASE_URL"]?.trim() || "https://api.sarvam.ai/v2").replace(
      /\/+$/,
      "",
    ),
  };
}

function stripJsonFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

export async function callSarvamText(
  systemPrompt: string,
  userText: string,
  options?: {
    temperature?: number;
    maxTokens?: number;
    reasoningEffort?: "none" | "low" | "medium" | "high";
  },
): Promise<string> {
  loadServerEnvFiles();
  const apiKey = process.env["SARVAM_API_KEY"]?.trim();
  const baseUrl = (process.env["SARVAM_BASE_URL"]?.trim() || "https://api.sarvam.ai/v2").replace(
    /\/+$/,
    "",
  );
  const model = process.env["SARVAM_MODEL"]?.trim() || "sarvam-105b";

  if (!apiKey) {
    throw new Error("SARVAM_API_KEY is not configured in server .env.");
  }

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: options?.temperature ?? 0.45,
      max_tokens: options?.maxTokens ?? 16384,
      // Default to "none" so sarvam-105b never burns 16k tokens inside hidden reasoning loops
      reasoning_effort: options?.reasoningEffort ?? "none",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userText },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Sarvam API error (${response.status}): ${errText || response.statusText}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ finish_reason?: string; message?: { content?: string } }>;
    usage?: { completion_tokens_details?: { reasoning_tokens?: number } };
  };
  const ch = data.choices?.[0];
  const content = (ch?.message?.content ?? "").trim();
  if (!content) {
    const rt = data.usage?.completion_tokens_details?.reasoning_tokens ?? 0;
    const reason = ch?.finish_reason ?? "empty";
    throw new Error(
      `Model returned empty content (finish_reason=${reason}, reasoning_tokens=${rt}).`,
    );
  }
  return content;
}

export async function callSarvamJson<T>(
  systemPrompt: string,
  userText: string,
  options?: { temperature?: number; maxTokens?: number },
): Promise<T> {
  const raw = await callSarvamText(systemPrompt, userText, {
    temperature: options?.temperature ?? 0.15,
    maxTokens: options?.maxTokens ?? 4096,
    reasoningEffort: "none",
  });
  const cleaned = stripJsonFences(raw);
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error("Sarvam returned invalid JSON payload.");
  }
}

export async function routeIntent(userText: string): Promise<RouteResponse> {
  const status = getSarvamStatus();
  if (!status.configured) {
    return {
      capability: "unclear",
      reasoning: "SARVAM_API_KEY is not configured yet on @apricity/server.",
      suggested_steps: ["Set SARVAM_API_KEY in .env and restart the server."],
    };
  }
  const parsed = await callSarvamJson<Partial<RouteResponse>>(ROUTER_SYSTEM_PROMPT, userText, {
    temperature: 0.1,
    maxTokens: 1024,
  });
  const capability: RouteCapability =
    parsed.capability && VALID_CAPABILITIES.has(parsed.capability) ? parsed.capability : "unclear";
  return {
    capability,
    reasoning: String(parsed.reasoning ?? "Classified by Sarvam 105B."),
    suggested_steps: Array.isArray(parsed.suggested_steps)
      ? parsed.suggested_steps.map(String).slice(0, 5)
      : [],
  };
}
