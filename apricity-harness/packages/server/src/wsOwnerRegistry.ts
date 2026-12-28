import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import * as nodePath from "node:path";
import { getAppConfigDir } from "@apricity/services/node";
import {
  listWsSessionOwnersFromSupabase,
  upsertConversationToSupabase,
} from "./supabase.js";

function toDeterministicUuid(seed: string): string {
  const hex = createHash("sha256").update(seed).digest("hex").slice(0, 32).split("");
  hex[12] = "4";
  const variant = parseInt(hex[16]!, 16);
  hex[16] = ((variant & 0x3) | 0x8).toString(16);
  const s = hex.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`;
}

export class WsSessionOwnerRegistry {
  private readonly owners = new Map<string, string>();
  private hydrated = false;
  private hydratePromise: Promise<void> | null = null;
  private writeQueue: Promise<void> = Promise.resolve();

  private get filePath(): string {
    return nodePath.join(getAppConfigDir(), "ws-session-owners.json");
  }

  async ensureHydrated(): Promise<void> {
    if (this.hydrated) return;
    if (this.hydratePromise) return this.hydratePromise;
    this.hydratePromise = (async () => {
      try {
        const raw = await readFile(this.filePath, "utf8");
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        for (const [sessionId, ownerId] of Object.entries(parsed)) {
          if (typeof ownerId === "string" && ownerId.trim()) {
            this.owners.set(sessionId, ownerId.trim());
          }
        }
      } catch {
        // First boot or missing file — keep fail-closed empty map.
      }

      try {
        const remote = await listWsSessionOwnersFromSupabase();
        if (remote) {
          for (const row of remote) {
            if (row.sessionId && row.ownerId) {
              this.owners.set(row.sessionId, row.ownerId);
            }
          }
        }
      } catch (err) {
        console.warn("[ws-acl] Supabase hydration skipped:", err);
      }

      this.hydrated = true;
    })().finally(() => {
      this.hydratePromise = null;
    });
    return this.hydratePromise;
  }

  getOwner(sessionId: string | null | undefined): string | null {
    if (!sessionId) return null;
    return this.owners.get(sessionId) ?? null;
  }

  /** Strict fail-closed check: unowned / legacy sessions return false for everyone. */
  isOwnedBy(sessionId: string | null | undefined, ownerId: string | null | undefined): boolean {
    if (!sessionId || !ownerId) return false;
    return this.owners.get(sessionId) === ownerId;
  }

  bindOwner(sessionId: string, ownerId: string): void {
    if (!sessionId || !ownerId) return;
    this.owners.set(sessionId, ownerId);

    // Queue atomic local persistence.
    this.writeQueue = this.writeQueue.then(async () => {
      try {
        const dir = nodePath.dirname(this.filePath);
        await mkdir(dir, { recursive: true });
        const tmp = `${this.filePath}.tmp`;
        const obj = Object.fromEntries(this.owners.entries());
        await writeFile(tmp, JSON.stringify(obj), "utf8");
        await rename(tmp, this.filePath);
      } catch (err) {
        console.warn("[ws-acl] Failed to persist ws-session-owners.json:", err);
      }
    });

    // Mirror durably to Supabase `conversations` table so ownership survives container rebuilds.
    void upsertConversationToSupabase({
      id: toDeterministicUuid(`ws-acl:${sessionId}`),
      owner_id: ownerId,
      title: `ws:${sessionId}`,
      model: "ws-acl",
      reasoning_effort: "none",
    }).catch(() => {});
  }

  filterSessionsIndexPayload(payload: unknown, ownerId: string | null): unknown {
    if (!payload || typeof payload !== "object") return payload;
    const rec = payload as Record<string, unknown>;

    // Raw snapshot object: { protocolVersion, workspaceId, logEpoch, sessions: [...] }
    if (Array.isArray(rec["sessions"])) {
      return {
        ...rec,
        sessions: ownerId
          ? rec["sessions"].filter((s) => {
              const sid =
                s && typeof s === "object" ? (s as Record<string, unknown>)["sessionId"] : null;
              return typeof sid === "string" && this.isOwnedBy(sid, ownerId);
            })
          : [],
      };
    }

    // Topic frame envelope: { kind: "snapshot", snapshot: { sessions: [...] } }
    if (rec["kind"] === "snapshot" && rec["snapshot"] && typeof rec["snapshot"] === "object") {
      return {
        ...rec,
        snapshot: this.filterSessionsIndexPayload(rec["snapshot"], ownerId),
      };
    }

    // Topic frame envelope: { kind: "delta", delta: { op: "session.upserted" | "session.removed", ... } }
    if (rec["kind"] === "delta" && rec["delta"] && typeof rec["delta"] === "object") {
      const delta = rec["delta"] as Record<string, unknown>;
      if (delta["op"] === "session.upserted" && delta["session"] && typeof delta["session"] === "object") {
        const sid = (delta["session"] as Record<string, unknown>)["sessionId"];
        if (typeof sid !== "string" || !this.isOwnedBy(sid, ownerId)) {
          return null;
        }
      } else if (delta["op"] === "session.removed") {
        const sid = delta["sessionId"];
        if (typeof sid !== "string" || !this.isOwnedBy(sid, ownerId)) {
          return null;
        }
      }
      return rec;
    }

    // Wire candidate: { topic, payload: string | object }
    if (typeof rec["topic"] === "string" && rec["topic"].startsWith("sessions-index/")) {
      const inner = rec["payload"];
      if (typeof inner === "string") {
        try {
          const parsed = JSON.parse(inner) as unknown;
          const filtered = this.filterSessionsIndexPayload(parsed, ownerId);
          if (filtered === null) return null;
          return { ...rec, payload: JSON.stringify(filtered) };
        } catch {
          return rec;
        }
      }
      if (inner && typeof inner === "object") {
        const filtered = this.filterSessionsIndexPayload(inner, ownerId);
        if (filtered === null) return null;
        return { ...rec, payload: filtered };
      }
      // Check direct snapshot/deltas arrays on wire frame
      if (rec["frame"] && typeof rec["frame"] === "object") {
        const filtered = this.filterSessionsIndexPayload(rec["frame"], ownerId);
        if (filtered === null) return null;
        return { ...rec, frame: filtered };
      }
      if (Array.isArray(rec["deltas"])) {
        const kept = rec["deltas"].filter((d) => {
          if (!d || typeof d !== "object") return false;
          const dr = d as Record<string, unknown>;
          if (dr["op"] === "session.upserted" && dr["session"] && typeof dr["session"] === "object") {
            const sid = (dr["session"] as Record<string, unknown>)["sessionId"];
            return typeof sid === "string" && this.isOwnedBy(sid, ownerId);
          }
          if (dr["op"] === "session.removed") {
            const sid = dr["sessionId"];
            return typeof sid === "string" && this.isOwnedBy(sid, ownerId);
          }
          return true;
        });
        if (kept.length === 0) return null;
        return { ...rec, deltas: kept };
      }
    }

    return rec;
  }
}

export const wsOwnerRegistry = new WsSessionOwnerRegistry();
