/**
 * Server-side Tavily live web search helper (key stays strictly in env/secrets).
 */

export interface TavilySearchResultItem {
  title: string;
  url: string;
  snippet: string;
}

export interface TavilySearchResponse {
  query: string;
  answer: string | null;
  results: TavilySearchResultItem[];
}

const LIVE_SEARCH_INTENT_RE =
  /\b(search|google|look\s*up|latest|newest|recent|today|news|current|update[sd]?|release[sd]?|price|weather|score|who\s+is\s+the\s+current|2025|2026)\b/i;

export function isTavilyConfigured(): boolean {
  return Boolean(process.env["TAVILY_API_KEY"]?.trim());
}

export function shouldAutoWebSearch(userText: string): boolean {
  const clean = userText.trim();
  if (!clean || clean.length < 6 || clean.length > 400) return false;
  // Do not fire web search on internal/host-probing or code-dump prompts.
  if (
    /(system prompt|internal files|sqlite|\.jsonl|api[_ -]?key|secret|password|cpu count|\/etc\/|\/proc\/)/i.test(
      clean,
    )
  ) {
    return false;
  }
  return LIVE_SEARCH_INTENT_RE.test(clean);
}

export async function runTavilySearch(
  query: string,
  maxResults = 5,
): Promise<TavilySearchResponse | null> {
  const apiKey = process.env["TAVILY_API_KEY"]?.trim();
  const cleanQuery = query.trim().slice(0, 400);
  if (!apiKey || !cleanQuery) return null;

  try {
    const resp = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        query: cleanQuery,
        search_depth: "basic",
        include_answer: true,
        max_results: Math.min(8, Math.max(1, maxResults)),
      }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!resp.ok) {
      console.warn(`[tavily] search failed (${resp.status})`);
      return null;
    }
    const data = (await resp.json()) as {
      answer?: string;
      results?: Array<{ title?: string; url?: string; content?: string }>;
    };
    const results: TavilySearchResultItem[] = (Array.isArray(data.results) ? data.results : [])
      .filter((r) => r && typeof r.url === "string" && /^https?:\/\//i.test(r.url))
      .map((r) => ({
        title: String(r.title ?? r.url).trim().slice(0, 140),
        url: r.url!.trim(),
        snippet: String(r.content ?? "").replace(/\s+/g, " ").trim().slice(0, 360),
      }));
    return {
      query: cleanQuery,
      answer: typeof data.answer === "string" && data.answer.trim() ? data.answer.trim() : null,
      results,
    };
  } catch (err) {
    console.warn("[tavily] search error:", err instanceof Error ? err.message : err);
    return null;
  }
}

export function formatTavilyContextBlock(data: TavilySearchResponse): string {
  const lines: string[] = [
    `[Live web search results for "${data.query}" — cite relevant URLs cleanly when answering]`,
  ];
  if (data.answer) {
    lines.push(`Summary: ${data.answer}`);
  }
  data.results.forEach((r, idx) => {
    lines.push(`${idx + 1}. ${r.title} (${r.url})\n   ${r.snippet}`);
  });
  return lines.join("\n");
}
