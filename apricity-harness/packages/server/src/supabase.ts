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

export interface SupabaseCloudProjectRow {
  id: string;
  name: string;
  slug: string | null;
  root_path: string;
  mode: "office" | "coding";
  is_scratch: boolean;
  deleted: boolean;
  created_at: string;
  updated_at: string;
}

export async function listCloudProjectsFromSupabase(): Promise<SupabaseCloudProjectRow[] | null> {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  try {
    const resp = await fetch(
      `${cfg.url}/rest/v1/projects?deleted=eq.false&select=id,name,slug,root_path,mode,is_scratch,deleted,created_at,updated_at&order=updated_at.desc&limit=100`,
      {
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
      },
    );
    if (!resp.ok) {
      console.warn(`[supabase] projects list failed (${resp.status})`);
      return null;
    }
    return (await resp.json()) as SupabaseCloudProjectRow[];
  } catch (err) {
    console.warn("[supabase] projects list error:", err);
    return null;
  }
}

export async function createCloudProjectInSupabase(input: {
  name: string;
  slug: string;
  mode?: "office" | "coding";
}): Promise<SupabaseCloudProjectRow | null> {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  try {
    const resp = await fetch(`${cfg.url}/rest/v1/projects`, {
      method: "POST",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        name: input.name,
        slug: input.slug,
        root_path: `cloud://${input.slug}`,
        mode: input.mode ?? "office",
        is_scratch: false,
        deleted: false,
      }),
    });
    if (!resp.ok) {
      console.warn(`[supabase] project create failed (${resp.status})`);
      return null;
    }
    const rows = (await resp.json()) as SupabaseCloudProjectRow[];
    return rows[0] ?? null;
  } catch (err) {
    console.warn("[supabase] project create error:", err);
    return null;
  }
}

export async function deleteCloudProjectInSupabase(id: string): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg) return false;
  try {
    const resp = await fetch(`${cfg.url}/rest/v1/projects?id=eq.${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ deleted: true }),
    });
    if (!resp.ok) {
      console.warn(`[supabase] project delete failed (${resp.status})`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[supabase] project delete error:", err);
    return false;
  }
}
