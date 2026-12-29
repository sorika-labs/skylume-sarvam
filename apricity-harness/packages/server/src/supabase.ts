/**
 * Optional zero-dependency Supabase REST helper for @apricity/server.
 * Activates automatically when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set.
 * Keys stay strictly server-side; gracefully no-ops when unconfigured so local mode always works.
 */
export interface SupabasePersonalizationRow {
  scope_key: string;
  owner_id?: string | null;
  nickname: string;
  tone: string;
  instructions: string;
}

export interface SupabaseAuthUser {
  id: string;
  email: string;
  displayName: string;
}

export interface SupabaseAuthSession {
  user: SupabaseAuthUser;
  accessToken: string;
  refreshToken: string;
  expiresIn?: number;
}

const verifiedUserCache = new Map<string, { user: SupabaseAuthUser; expiresAt: number }>();

function mapSupabaseUser(raw: {
  id?: string;
  email?: string;
  user_metadata?: { display_name?: string; full_name?: string; name?: string };
}): SupabaseAuthUser | null {
  if (!raw?.id || !raw?.email) return null;
  const displayName =
    raw.user_metadata?.display_name ||
    raw.user_metadata?.full_name ||
    raw.user_metadata?.name ||
    raw.email.split("@")[0] ||
    "User";
  return { id: raw.id, email: raw.email, displayName };
}

export async function upsertProfileToSupabase(user: SupabaseAuthUser): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg || !user?.id || !user?.email) return false;
  try {
    const resp = await fetch(`${cfg.url}/rest/v1/profiles?on_conflict=auth_user_id`, {
      method: "POST",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify({
        auth_user_id: user.id,
        email: user.email,
        display_name: user.displayName,
      }),
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => "");
      console.warn(`[supabase:profiles] upsert failed (${resp.status}): ${txt.slice(0, 180)}`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(
      "[supabase:profiles] upsert error:",
      err instanceof Error ? err.message : String(err),
    );
    return false;
  }
}

export async function supabaseSignUp(input: {
  email: string;
  password: string;
  displayName?: string;
}): Promise<{ session?: SupabaseAuthSession; error?: string; status?: number }> {
  const cfg = getSupabaseConfig();
  if (!cfg) return { error: "Supabase Auth is not configured on the server.", status: 503 };
  const email = input.email.trim().toLowerCase();
  const displayName = (input.displayName ?? "").trim().slice(0, 60) || email.split("@")[0] || "User";
  try {
    // Create confirmed user via admin API so signup is instant without email spam-folder blockers.
    const adminResp = await fetch(`${cfg.url}/auth/v1/admin/users`, {
      method: "POST",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email,
        password: input.password,
        email_confirm: true,
        user_metadata: { display_name: displayName },
      }),
    });
    if (!adminResp.ok) {
      const errBody = (await adminResp.json().catch(() => null)) as {
        msg?: string;
        message?: string;
        error_description?: string;
      } | null;
      const msg =
        errBody?.msg || errBody?.message || errBody?.error_description || "Could not create account.";
      const friendly = /already.*registered|already exists|duplicate/i.test(msg)
        ? "An account with this email already exists. Try signing in."
        : msg;
      return { error: friendly, status: adminResp.status >= 400 && adminResp.status < 500 ? 400 : 502 };
    }
    // Immediately sign in to obtain a real Supabase JWT session.
    return await supabaseSignIn({ email, password: input.password });
  } catch (err) {
    console.warn("[supabase:auth] signup error:", err);
    return { error: "Could not reach authentication service.", status: 502 };
  }
}

export async function supabaseSignIn(input: {
  email: string;
  password: string;
}): Promise<{ session?: SupabaseAuthSession; error?: string; status?: number }> {
  const cfg = getSupabaseConfig();
  if (!cfg) return { error: "Supabase Auth is not configured on the server.", status: 503 };
  try {
    const resp = await fetch(`${cfg.url}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: input.email.trim().toLowerCase(),
        password: input.password,
      }),
    });
    const data = (await resp.json().catch(() => null)) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      user?: { id?: string; email?: string; user_metadata?: { display_name?: string; full_name?: string; name?: string } };
      msg?: string;
      message?: string;
      error_description?: string;
    } | null;
    if (!resp.ok || !data?.access_token || !data?.user) {
      const msg =
        data?.error_description || data?.msg || data?.message || "Invalid email or password.";
      return { error: msg, status: 401 };
    }
    const user = mapSupabaseUser(data.user);
    if (!user) return { error: "Invalid user payload.", status: 502 };
    verifiedUserCache.set(data.access_token, { user, expiresAt: Date.now() + 30_000 });
    void upsertProfileToSupabase(user);
    return {
      session: {
        user,
        accessToken: data.access_token,
        refreshToken: data.refresh_token ?? "",
        expiresIn: data.expires_in,
      },
    };
  } catch (err) {
    console.warn("[supabase:auth] login error:", err);
    return { error: "Could not reach authentication service.", status: 502 };
  }
}

export async function supabaseRefreshSession(
  refreshToken: string,
): Promise<{ session?: SupabaseAuthSession; error?: string }> {
  const cfg = getSupabaseConfig();
  if (!cfg || !refreshToken) return { error: "Missing refresh token." };
  try {
    const resp = await fetch(`${cfg.url}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!resp.ok) return { error: "Session expired." };
    const data = (await resp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      user?: { id?: string; email?: string; user_metadata?: { display_name?: string; full_name?: string; name?: string } };
    };
    const user = data.user ? mapSupabaseUser(data.user) : null;
    if (!data.access_token || !user) return { error: "Invalid refresh response." };
    verifiedUserCache.set(data.access_token, { user, expiresAt: Date.now() + 30_000 });
    void upsertProfileToSupabase(user);
    return {
      session: {
        user,
        accessToken: data.access_token,
        refreshToken: data.refresh_token ?? refreshToken,
        expiresIn: data.expires_in,
      },
    };
  } catch {
    return { error: "Could not refresh session." };
  }
}

export async function supabaseVerifyUser(accessToken: string): Promise<SupabaseAuthUser | null> {
  const token = accessToken.trim();
  if (!token) return null;
  const cached = verifiedUserCache.get(token);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.user;
  }
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  try {
    const resp = await fetch(`${cfg.url}/auth/v1/user`, {
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!resp.ok) {
      verifiedUserCache.delete(token);
      return null;
    }
    const raw = (await resp.json()) as {
      id?: string;
      email?: string;
      user_metadata?: { display_name?: string; full_name?: string; name?: string };
    };
    const user = mapSupabaseUser(raw);
    if (!user) return null;
    verifiedUserCache.set(token, { user, expiresAt: Date.now() + 30_000 });
    return user;
  } catch {
    return null;
  }
}

export async function supabaseSignOut(accessToken: string): Promise<void> {
  const token = accessToken.trim();
  if (!token) return;
  verifiedUserCache.delete(token);
  const cfg = getSupabaseConfig();
  if (!cfg) return;
  try {
    await fetch(`${cfg.url}/auth/v1/logout`, {
      method: "POST",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    // non-fatal
  }
}

export function getSupabaseGoogleOAuthUrl(redirectTo: string): string | null {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  const safeRedirect = redirectTo.trim();
  if (!/^https?:\/\//i.test(safeRedirect)) return null;
  const params = new URLSearchParams({
    provider: "google",
    redirect_to: safeRedirect,
  });
  return `${cfg.url}/auth/v1/authorize?${params.toString()}`;
}

export async function resolveUserFromAuthHeader(
  authHeader: string | undefined,
): Promise<SupabaseAuthUser | null> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  return supabaseVerifyUser(authHeader.slice(7));
}

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env["SUPABASE_URL"]?.trim().replace(/\/+$/, "");
  const key = process.env["SUPABASE_SERVICE_ROLE_KEY"]?.trim();
  if (!url || !key) return null;
  return { url, key };
}

export async function uploadFileToSupabaseStorage(
  fileBuf: Buffer,
  objectPath: string,
  contentType: string,
  bucket = "content-studio",
): Promise<string | null> {
  const cfg = getSupabaseConfig();
  if (!cfg || fileBuf.length === 0) return null;
  const cleanPath = objectPath.replace(/^\/+/, "");
  try {
    const resp = await fetch(
      `${cfg.url}/storage/v1/object/${encodeURIComponent(bucket)}/${cleanPath}`,
      {
        method: "POST",
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
          "Content-Type": contentType,
          "x-upsert": "true",
        },
        body: new Uint8Array(fileBuf),
      },
    );
    if (!resp.ok) {
      const txt = await resp.text().catch(() => "");
      console.warn(`[supabase:storage] upload failed (${resp.status}): ${txt.slice(0, 160)}`);
      return null;
    }
    return `${cfg.url}/storage/v1/object/public/${encodeURIComponent(bucket)}/${cleanPath}`;
  } catch (err) {
    console.warn("[supabase:storage] upload error:", err instanceof Error ? err.message : err);
    return null;
  }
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
  owner_id?: string | null;
  name: string;
  slug: string | null;
  root_path: string;
  mode: "office" | "coding";
  is_scratch: boolean;
  deleted: boolean;
  created_at: string;
  updated_at: string;
}

export async function listCloudProjectsFromSupabase(
  ownerId?: string | null,
): Promise<SupabaseCloudProjectRow[] | null> {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  try {
    const ownerFilter = ownerId
      ? `&owner_id=eq.${encodeURIComponent(ownerId)}`
      : "&owner_id=is.null";
    const resp = await fetch(
      `${cfg.url}/rest/v1/projects?deleted=eq.false${ownerFilter}&select=id,owner_id,name,slug,root_path,mode,is_scratch,deleted,created_at,updated_at&order=updated_at.desc&limit=100`,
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
  ownerId?: string | null;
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
        owner_id: input.ownerId ?? null,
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

export async function deleteCloudProjectInSupabase(
  id: string,
  ownerId?: string | null,
): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg) return false;
  try {
    const ownerFilter = ownerId ? `&owner_id=eq.${encodeURIComponent(ownerId)}` : "";
    const resp = await fetch(
      `${cfg.url}/rest/v1/projects?id=eq.${encodeURIComponent(id)}${ownerFilter}`,
      {
        method: "PATCH",
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ deleted: true }),
      },
    );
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

export interface SupabaseStudioJobRow {
  id: string;
  owner_id?: string | null;
  title: string;
  source_kind: "upload" | "youtube";
  source_url: string | null;
  start_label: string;
  end_label: string;
  template_id: string;
  caption_language: string;
  dub_enabled: boolean;
  dub_language: string | null;
  dub_method: string | null;
  status: "queued" | "running" | "completed" | "failed";
  progress_pct: number;
  video_url: string | null;
  srt_url: string | null;
  error_message: string | null;
  cues: unknown[];
  created_at?: string;
}

export async function listStudioJobsFromSupabase(
  ownerId?: string | null,
): Promise<SupabaseStudioJobRow[] | null> {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  try {
    const ownerFilter = ownerId
      ? `&owner_id=eq.${encodeURIComponent(ownerId)}`
      : "&owner_id=is.null";
    const resp = await fetch(
      `${cfg.url}/rest/v1/content_studio_jobs?select=id,owner_id,title,source_kind,source_url,start_label,end_label,template_id,caption_language,dub_enabled,dub_language,dub_method,status,progress_pct,video_url,srt_url,error_message,cues,created_at${ownerFilter}&order=created_at.desc&limit=50`,
      {
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
      },
    );
    if (!resp.ok) {
      console.warn(`[supabase] content_studio_jobs list failed (${resp.status})`);
      return null;
    }
    return (await resp.json()) as SupabaseStudioJobRow[];
  } catch (err) {
    console.warn("[supabase] content_studio_jobs list error:", err);
    return null;
  }
}

export async function upsertStudioJobToSupabase(row: SupabaseStudioJobRow): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg) return false;
  try {
    const resp = await fetch(`${cfg.url}/rest/v1/content_studio_jobs`, {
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
      console.warn(`[supabase] content_studio_jobs upsert failed (${resp.status})`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[supabase] content_studio_jobs upsert error:", err);
    return false;
  }
}

export async function deleteStudioJobFromSupabase(
  id: string,
  ownerId?: string | null,
): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg) return false;
  try {
    const ownerFilter = ownerId ? `&owner_id=eq.${encodeURIComponent(ownerId)}` : "";
    const resp = await fetch(
      `${cfg.url}/rest/v1/content_studio_jobs?id=eq.${encodeURIComponent(id)}${ownerFilter}`,
      {
        method: "DELETE",
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
      },
    );
    if (!resp.ok) {
      console.warn(`[supabase] content_studio_jobs delete failed (${resp.status})`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[supabase] content_studio_jobs delete error:", err);
    return false;
  }
}

export interface SupabaseConversationRow {
  id: string;
  owner_id?: string | null;
  title: string;
  model: string;
  reasoning_effort: "none" | "low" | "medium" | "high";
  created_at?: string;
  updated_at?: string;
}

export interface SupabaseMessageRow {
  conversation_id: string;
  owner_id?: string | null;
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  metadata?: Record<string, unknown>;
}

export async function upsertConversationToSupabase(
  row: SupabaseConversationRow,
): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg) return false;
  try {
    const resp = await fetch(`${cfg.url}/rest/v1/conversations`, {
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
      const txt = await resp.text().catch(() => "");
      console.warn(`[supabase] conversation upsert failed (${resp.status}): ${txt.slice(0, 120)}`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[supabase] conversation upsert error:", err);
    return false;
  }
}

export async function insertMessageToSupabase(row: SupabaseMessageRow): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg) return false;
  try {
    const resp = await fetch(`${cfg.url}/rest/v1/messages`, {
      method: "POST",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        conversation_id: row.conversation_id,
        owner_id: row.owner_id ?? null,
        role: row.role,
        content: row.content,
        metadata: row.metadata ?? {},
      }),
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => "");
      console.warn(`[supabase] message insert failed (${resp.status}): ${txt.slice(0, 120)}`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[supabase] message insert error:", err);
    return false;
  }
}

export async function listConversationsFromSupabase(
  ownerId?: string | null,
): Promise<SupabaseConversationRow[] | null> {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  try {
    const ownerFilter = ownerId
      ? `&owner_id=eq.${encodeURIComponent(ownerId)}`
      : "&owner_id=is.null";
    const resp = await fetch(
      `${cfg.url}/rest/v1/conversations?archived=eq.false&model=neq.ws-acl${ownerFilter}&select=id,owner_id,title,model,reasoning_effort,created_at,updated_at&order=updated_at.desc&limit=50`,
      {
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
      },
    );
    if (!resp.ok) return null;
    return (await resp.json()) as SupabaseConversationRow[];
  } catch {
    return null;
  }
}

export async function listWsSessionOwnersFromSupabase(): Promise<
  Array<{ sessionId: string; ownerId: string }> | null
> {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  try {
    const resp = await fetch(
      `${cfg.url}/rest/v1/conversations?model=eq.ws-acl&select=title,owner_id&limit=10000`,
      {
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
      },
    );
    if (!resp.ok) return null;
    const rows = (await resp.json()) as Array<{ title?: string; owner_id?: string | null }>;
    const out: Array<{ sessionId: string; ownerId: string }> = [];
    for (const row of rows) {
      if (
        typeof row.title === "string" &&
        row.title.startsWith("ws:") &&
        typeof row.owner_id === "string" &&
        row.owner_id.trim()
      ) {
        out.push({ sessionId: row.title.slice(3), ownerId: row.owner_id.trim() });
      }
    }
    return out;
  } catch {
    return null;
  }
}

export async function getConversationOwnerFromSupabase(
  conversationId: string,
): Promise<{ exists: boolean; ownerId: string | null } | null> {
  const cfg = getSupabaseConfig();
  if (!cfg || !conversationId) return null;
  try {
    const resp = await fetch(
      `${cfg.url}/rest/v1/conversations?id=eq.${encodeURIComponent(conversationId)}&select=owner_id&limit=1`,
      {
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
      },
    );
    if (!resp.ok) return null;
    const rows = (await resp.json()) as Array<{ owner_id?: string | null }>;
    if (!Array.isArray(rows) || rows.length === 0) return { exists: false, ownerId: null };
    return { exists: true, ownerId: rows[0]?.owner_id ?? null };
  } catch {
    return null;
  }
}

export async function patchMessageMetadataInSupabase(
  messageId: string,
  ownerId: string,
  patch: Record<string, unknown>,
): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg || !messageId || !ownerId) return false;
  try {
    const getResp = await fetch(
      `${cfg.url}/rest/v1/messages?id=eq.${encodeURIComponent(messageId)}&owner_id=eq.${encodeURIComponent(ownerId)}&select=metadata&limit=1`,
      {
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
      },
    );
    if (!getResp.ok) return false;
    const rows = (await getResp.json()) as Array<{ metadata?: Record<string, unknown> }>;
    if (!Array.isArray(rows) || rows.length === 0) return false;
    const nextMeta = { ...(rows[0]?.metadata ?? {}), ...patch };
    const patchResp = await fetch(
      `${cfg.url}/rest/v1/messages?id=eq.${encodeURIComponent(messageId)}&owner_id=eq.${encodeURIComponent(ownerId)}`,
      {
        method: "PATCH",
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ metadata: nextMeta }),
      },
    );
    return patchResp.ok;
  } catch {
    return false;
  }
}

export async function listMessagesFromSupabase(
  conversationId: string,
  ownerId?: string | null,
): Promise<
  Array<{
    id: string;
    role: string;
    content: string;
    metadata?: Record<string, unknown>;
    created_at: string;
  }> | null
> {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  try {
    const ownerFilter = ownerId ? `&owner_id=eq.${encodeURIComponent(ownerId)}` : "";
    const resp = await fetch(
      `${cfg.url}/rest/v1/messages?conversation_id=eq.${encodeURIComponent(conversationId)}${ownerFilter}&select=id,role,content,metadata,created_at&order=created_at.asc&limit=200`,
      {
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
      },
    );
    if (!resp.ok) return null;
    return (await resp.json()) as Array<{
      id: string;
      role: string;
      content: string;
      metadata?: Record<string, unknown>;
      created_at: string;
    }>;
  } catch {
    return null;
  }
}

export interface SupabaseDailyUsageRow {
  owner_id: string;
  day: string;
  tokens_used: number;
  weighted_tokens: number;
  request_count: number;
  by_model?: Record<string, number>;
}

export async function fetchDailyUsageFromSupabase(
  ownerId: string,
  day: string,
): Promise<SupabaseDailyUsageRow | null> {
  const cfg = getSupabaseConfig();
  if (!cfg || !ownerId || !day) return null;
  try {
    const resp = await fetch(
      `${cfg.url}/rest/v1/daily_usage?owner_id=eq.${encodeURIComponent(ownerId)}&day=eq.${encodeURIComponent(day)}&select=owner_id,day,tokens_used,weighted_tokens,request_count,by_model&limit=1`,
      {
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
      },
    );
    if (!resp.ok) return null;
    const rows = (await resp.json()) as SupabaseDailyUsageRow[];
    return Array.isArray(rows) && rows.length > 0 ? rows[0]! : null;
  } catch {
    return null;
  }
}

export async function upsertDailyUsageToSupabase(
  row: SupabaseDailyUsageRow,
): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg || !row.owner_id || !row.day) return false;
  try {
    const resp = await fetch(`${cfg.url}/rest/v1/daily_usage?on_conflict=owner_id,day`, {
      method: "POST",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify({
        owner_id: row.owner_id,
        day: row.day,
        tokens_used: row.tokens_used,
        weighted_tokens: row.weighted_tokens,
        request_count: row.request_count,
        by_model: row.by_model ?? {},
      }),
    });
    if (!resp.ok) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function uploadLocalFileToSupabaseStorage(
  filePath: string,
  storagePath: string,
  contentType = "video/mp4",
  bucket = "content-studio",
): Promise<string | null> {
  const cfg = getSupabaseConfig();
  if (!cfg || !filePath || !storagePath) return null;
  try {
    const { readFile } = await import("node:fs/promises");
    const buf = await readFile(filePath);
    const cleanPath = storagePath.replace(/^\/+/, "").replace(/\.\./g, "");
    const uploadUrl = `${cfg.url}/storage/v1/object/${encodeURIComponent(bucket)}/${cleanPath}`;
    let resp = await fetch(uploadUrl, {
      method: "POST",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        "Content-Type": contentType,
        "x-upsert": "true",
      },
      body: new Uint8Array(buf),
    });
    if (resp.status === 404 || resp.status === 400) {
      // Attempt one-time public bucket creation when service role allows it.
      await fetch(`${cfg.url}/storage/v1/bucket`, {
        method: "POST",
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ id: bucket, name: bucket, public: true }),
      }).catch(() => {});
      resp = await fetch(uploadUrl, {
        method: "POST",
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
          "Content-Type": contentType,
          "x-upsert": "true",
        },
        body: new Uint8Array(buf),
      });
    }
    if (!resp.ok) {
      const txt = await resp.text().catch(() => "");
      console.warn(`[supabase:storage] upload failed (${resp.status}): ${txt.slice(0, 140)}`);
      return null;
    }
    return `${cfg.url}/storage/v1/object/public/${encodeURIComponent(bucket)}/${cleanPath}`;
  } catch (err) {
    console.warn("[supabase:storage] upload error:", err instanceof Error ? err.message : err);
    return null;
  }
}

export async function deleteConversationFromSupabase(
  conversationId: string,
  ownerId: string,
): Promise<boolean> {
  const cfg = getSupabaseConfig();
  if (!cfg || !conversationId || !ownerId) return false;
  try {
    // Delete messages scoped to owner first, then mark conversation archived/deleted
    await fetch(
      `${cfg.url}/rest/v1/messages?conversation_id=eq.${encodeURIComponent(conversationId)}&owner_id=eq.${encodeURIComponent(ownerId)}`,
      {
        method: "DELETE",
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
      },
    ).catch(() => {});

    const resp = await fetch(
      `${cfg.url}/rest/v1/conversations?id=eq.${encodeURIComponent(conversationId)}&owner_id=eq.${encodeURIComponent(ownerId)}`,
      {
        method: "DELETE",
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
      },
    );
    return resp.ok;
  } catch {
    return false;
  }
}

export async function renameConversationInSupabase(
  conversationId: string,
  ownerId: string,
  title: string,
): Promise<boolean> {
  const cfg = getSupabaseConfig();
  const cleanTitle = title.trim().slice(0, 120);
  if (!cfg || !conversationId || !ownerId || !cleanTitle) return false;
  try {
    const resp = await fetch(
      `${cfg.url}/rest/v1/conversations?id=eq.${encodeURIComponent(conversationId)}&owner_id=eq.${encodeURIComponent(ownerId)}`,
      {
        method: "PATCH",
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        },
        body: JSON.stringify({
          title: cleanTitle,
          updated_at: new Date().toISOString(),
        }),
      },
    );
    return resp.ok;
  } catch {
    return false;
  }
}
