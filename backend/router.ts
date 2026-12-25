/**
 * Day 0 Intent Router — classifies natural language requests into one of:
 *   "video" | "translation" | "document" | "unclear"
 *
 * Calls Sarvam 105B when SARVAM_API_KEY is set in backend/.env.
 * Falls back to a clear placeholder response when no key is configured yet.
 *
 * Future capability hooks (NOT implemented on Day 0):
 * - TODO (Day 1): video / caption generation
 * - TODO (Day 2): translation / dubbing
 * - TODO (Day 3): document / research
 * - TODO (Day 4): verification layer
 */

export type RouteCapability = "video" | "translation" | "document" | "unclear";

export interface RouteResponse {
  capability: RouteCapability;
  reasoning: string;
  suggested_steps: string[];
}

const VALID_CAPABILITIES = new Set<RouteCapability>([
  "video",
  "translation",
  "document",
  "unclear",
]);

const SYSTEM_PROMPT = `You are the intent router for the Universal Execution Agent.
Classify the user's request into EXACTLY ONE capability:
- "translation": translating or dubbing content into another language (including dubbing a video into Hindi or another language)
- "video": video editing, generation, captions, or subtitles (when no translation/dubbing is requested)
- "document": summarizing, analyzing, extracting from, or researching documents/papers
- "unclear": anything outside those three capabilities (e.g., general chat, day planning, unrelated tasks)

Respond ONLY with valid JSON matching this exact shape (no markdown fences, no extra text):
{
  "capability": "video" | "translation" | "document" | "unclear",
  "reasoning": "one concise sentence explaining the classification",
  "suggested_steps": ["step 1", "step 2"]
}`;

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
  options?: { temperature?: number; maxTokens?: number; reasoningEffort?: "none" | "low" | "medium" | "high" }
): Promise<string> {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  const baseUrl = (process.env.SARVAM_BASE_URL || "https://api.sarvam.ai/v2").replace(/\/+$/, "");
  const model = process.env.SARVAM_MODEL || "sarvam-105b";

  if (!apiKey) {
    throw new Error("SARVAM_API_KEY is not configured in backend/.env.");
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
    choices?: Array<{ finish_reason?: string; message?: { content?: string; reasoning_content?: string } }>;
    usage?: { completion_tokens_details?: { reasoning_tokens?: number } };
  };
  const ch = data.choices?.[0];
  const content = (ch?.message?.content ?? "").trim();
  if (!content) {
    const rt = data.usage?.completion_tokens_details?.reasoning_tokens ?? 0;
    const reason = ch?.finish_reason ?? "empty";
    throw new Error(`Model returned empty content (finish_reason=${reason}, reasoning_tokens=${rt}).`);
  }
  return content;
}

export async function callSarvamJson<T>(systemPrompt: string, userText: string): Promise<T | null> {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  const baseUrl = (process.env.SARVAM_BASE_URL || "https://api.sarvam.ai/v2").replace(/\/+$/, "");
  const model = process.env.SARVAM_MODEL || "sarvam-105b";

  if (!apiKey) {
    return null;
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
      temperature: 0.2,
      reasoning_effort: "none",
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
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content ?? "";
  try {
    return JSON.parse(stripJsonFences(content)) as T;
  } catch {
    return null;
  }
}

function parseRouteJson(raw: string): RouteResponse | null {
  const cleaned = stripJsonFences(raw);

  try {
    const parsed = JSON.parse(cleaned) as Partial<RouteResponse>;
    if (
      typeof parsed.capability === "string" &&
      VALID_CAPABILITIES.has(parsed.capability as RouteCapability) &&
      typeof parsed.reasoning === "string" &&
      Array.isArray(parsed.suggested_steps) &&
      parsed.suggested_steps.every((s) => typeof s === "string")
    ) {
      return {
        capability: parsed.capability as RouteCapability,
        reasoning: parsed.reasoning,
        suggested_steps: parsed.suggested_steps,
      };
    }
  } catch {
    // Fall through to error handling
  }
  return null;
}

export async function routeIntent(text: string): Promise<RouteResponse> {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  const baseUrl = (process.env.SARVAM_BASE_URL || "https://api.sarvam.ai/v2").replace(/\/+$/, "");
  const model = process.env.SARVAM_MODEL || "sarvam-105b";

  if (!apiKey) {
    return {
      capability: "unclear",
      reasoning:
        "Placeholder response: SARVAM_API_KEY is not configured in backend/.env yet.",
      suggested_steps: [
        "Copy backend/.env.example to backend/.env",
        "Set SARVAM_API_KEY and restart the backend server",
      ],
    };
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
      temperature: 0,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: text },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Sarvam API error (${response.status}): ${errText || response.statusText}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content ?? "";
  const parsed = parseRouteJson(content);
  if (!parsed) {
    return {
      capability: "unclear",
      reasoning: `Model output could not be parsed as strict routing JSON: ${content.slice(0, 200)}`,
      suggested_steps: ["Inspect raw model output and tighten classification prompt"],
    };
  }
  return parsed;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

const CHAT_SYSTEM_PROMPT = `You are the Universal Execution Agent, powered by Sarvam 105B.
You are currently on Day 0 (orchestrator skeleton): you chat naturally, understand what the user wants, and identify which workspace/capability it belongs to:
- "Coding" (upcoming coding harness)
- "Content Studio" — Video / Captions (Day 1) or Translation / Dubbing (Day 2)
- "Work" — Documents / Research (Day 3)

Rules:
1. For greetings or general questions (like "who are you?"), respond naturally, warmly, and concisely in plain English (or match the user's language/Hinglish). Do NOT output raw JSON.
2. For task requests (e.g., dubbing a video, captioning a lecture, summarizing a paper), clearly state which capability it routes to and list 2-3 brief planned steps in clean Markdown — and be honest that execution tools aren't connected yet on Day 0.
3. Never pretend you already executed a video, translation, or document tool.`;

export async function streamSarvamChat(
  messages: ChatTurn[],
  onDelta: (text: string) => void
): Promise<void> {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  const baseUrl = (process.env.SARVAM_BASE_URL || "https://api.sarvam.ai/v2").replace(/\/+$/, "");
  const model = process.env.SARVAM_MODEL || "sarvam-105b";

  if (!apiKey) {
    onDelta(
      "SARVAM_API_KEY is not configured in `backend/.env` yet. Add your key and restart the backend to chat with Sarvam 105B."
    );
    return;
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
      temperature: 0.5,
      stream: true,
      messages: [{ role: "system", content: CHAT_SYSTEM_PROMPT }, ...messages],
    }),
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Sarvam API error (${response.status}): ${errText || response.statusText}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const chunk = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const delta = chunk.choices?.[0]?.delta?.content;
        if (typeof delta === "string" && delta.length > 0) {
          onDelta(delta);
        }
      } catch {
        // Ignore malformed SSE chunks
      }
    }
  }
}
