/**
 * Optional zero-dependency Supabase REST helper for @apricity/server.
 * Activates automatically when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set.
 * Keys stay strictly server-side; gracefully no-ops when unconfigured so local mode always works.
 */
export interface SupabasePersonalizationRow {
  scope_key: string;
  nickname: string;
  tone: string;
  instructions: string;
}

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env["SUPABASE_URL"]?.trim().replace(/\/+$/, "");
  const key = process.env["SUPABASE_SERVICE_ROLE_KEY"]?.trim();
  if (!url || !key) return null;
  return { url, key };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export async function fetchPersonalizationFromSupabase(
  scopeKey = "default",
): Promise<SupabasePersonalizationRow | null> {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  try {
    const resp = await fetch(
      `${cfg.url}/rest/v1/personalization?scope_key=eq.${encodeURIComponent(scopeKey)}&select=scope_key,nickname,tone,instructions&limit=1`,
      {
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
      },
    );
    if (!resp.ok) return null;
    const rows = (await resp.json()) as SupabasePersonalizationRow[];
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

export async function upsertPersonalizationToSupabase(
  row: SupabasePersonalizationRow,
): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg) return false;
  try {
    const resp = await fetch(`${cfg.url}/rest/v1/personalization`, {
      method: "POST",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify(row),
    });
    if (!resp.ok) {
      console.warn(`[supabase] personalization upsert failed (${resp.status})`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[supabase] personalization upsert error:", err);
    return false;
  }
}
