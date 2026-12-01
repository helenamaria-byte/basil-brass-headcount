import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Guest, LogEntry, Message, Run } from "../types";
import type { DemoReply, NewGuest, NewMessage, NewRun, Store } from "./types";

function check<T>(res: { data: T; error: { message: string; code?: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

export class SupabaseStore implements Store {
  private db: SupabaseClient;
  constructor(url: string, serviceKey: string) {
    this.db = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      // Every read must be fresh. Ticks can run inside a page render (lazy ticks), where Next.js
      // memoizes identical GET fetches for the whole render; a per-request AbortSignal opts out.
      global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store", signal: init?.signal ?? new AbortController().signal }) },
    });
  }

  async insertRun(run: NewRun) {
    return check(await this.db.from("runs").insert(run).select().single(), "insertRun") as Run;
  }
  async updateRun(id: string, patch: Partial<Run>) {
    check(await this.db.from("runs").update(patch).eq("id", id), "updateRun");
  }
  async getRun(id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    return (check(await this.db.from("runs").select("*").eq("id", id).maybeSingle(), "getRun") as Run | null) ?? null;
  }
  async listRuns(limit = 200) {
    return check(await this.db.from("runs").select("*").order("created_at", { ascending: false }).limit(limit), "listRuns") as Run[];
  }
  async liveRuns() {
    return check(await this.db.from("runs").select("*").in("status", ["active", "closing"]).order("created_at"), "liveRuns") as Run[];
  }

  async deleteRun(id: string) {
    check(await this.db.from("runs").delete().eq("id", id), "deleteRun");
  }

  async insertGuests(gs: NewGuest[]) {
    const out: Guest[] = [];
    for (let i = 0; i < gs.length; i += 500) {
      out.push(...(check(await this.db.from("guests").insert(gs.slice(i, i + 500)).select(), "insertGuests") as Guest[]));
    }
    return out;
  }
  async getGuests(runId: string) {
    const out: Guest[] = [];
    for (let from = 0; ; from += 1000) {
      const page = check(await this.db.from("guests").select("*").eq("run_id", runId).order("row_order").range(from, from + 999), "getGuests") as Guest[];
      out.push(...page);
      if (page.length < 1000) break;
    }
    return out;
  }
  async getGuestById(id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    return (check(await this.db.from("guests").select("*").eq("id", id).maybeSingle(), "getGuestById") as Guest | null) ?? null;
  }
  async updateGuest(id: string, patch: Partial<Guest>) {
    check(await this.db.from("guests").update(patch).eq("id", id), "updateGuest");
  }
  async findGuestsByEmail(email: string) {
    const gs = check(await this.db.from("guests").select("*, runs!inner(created_at)").eq("email", email.toLowerCase()).limit(50), "findGuestsByEmail") as (Guest & {
      runs: { created_at: string };
    })[];
    return gs.sort((a, b) => b.runs.created_at.localeCompare(a.runs.created_at)).map(({ runs: _r, ...g }) => g as Guest);
  }
  async listAllGuests(limit = 500) {
    return check(await this.db.from("guests").select("*").order("id", { ascending: false }).limit(limit), "listAllGuests") as Guest[];
  }

  async claimMessage(msg: NewMessage) {
    const res = await this.db.from("messages").insert(msg).select().single();
    if (res.error) {
      if (res.error.code === "23505") return null;
      throw new Error(`claimMessage: ${res.error.message}`);
    }
    return res.data as Message;
  }
  async insertMessage(msg: NewMessage) {
    return check(await this.db.from("messages").insert(msg).select().single(), "insertMessage") as Message;
  }
  async updateMessage(id: string, patch: Partial<Message>) {
    check(await this.db.from("messages").update(patch).eq("id", id), "updateMessage");
  }
  async deleteMessage(id: string) {
    check(await this.db.from("messages").delete().eq("id", id), "deleteMessage");
  }
  async getMessages(runId: string) {
    const out: Message[] = [];
    for (let from = 0; ; from += 1000) {
      const page = check(await this.db.from("messages").select("*").eq("run_id", runId).order("created_at").range(from, from + 999), "getMessages") as Message[];
      out.push(...page);
      if (page.length < 1000) break;
    }
    return out;
  }
  async findMessagesBySmtpIds(ids: string[]) {
    if (ids.length === 0) return [];
    return check(await this.db.from("messages").select("*").eq("direction", "out").in("smtp_message_id", ids.slice(0, 50)), "findMessagesBySmtpIds") as Message[];
  }
  async recentMessages(limit: number) {
    return check(await this.db.from("messages").select("*").order("created_at", { ascending: false }).limit(limit), "recentMessages") as Message[];
  }

  async claimInbound(id: string) {
    const res = await this.db.from("inbound_seen").insert({ message_id: id });
    if (res.error) {
      if (res.error.code === "23505") return false;
      throw new Error(`claimInbound: ${res.error.message}`);
    }
    return true;
  }
  async releaseInbound(id: string) {
    check(await this.db.from("inbound_seen").delete().eq("message_id", id), "releaseInbound");
  }
  async seenInbound(ids: string[]) {
    const out = new Set<string>();
    for (let i = 0; i < ids.length; i += 100) {
      const rows = check(await this.db.from("inbound_seen").select("message_id").in("message_id", ids.slice(i, i + 100)), "seenInbound") as { message_id: string }[];
      rows.forEach((r) => out.add(r.message_id));
    }
    return out;
  }

  async log(e: Omit<LogEntry, "id" | "at"> & { at?: string }) {
    const row: Record<string, unknown> = { run_id: e.run_id, type: e.type, detail: e.detail.slice(0, 2000), guest_id: e.guest_id ?? null };
    if (e.at) row.at = e.at;
    const res = await this.db.from("event_log").insert(row);
    if (res.error) console.error("log failed", res.error.message);
  }
  async getLogs(runId: string | null, limit = 500) {
    let q = this.db.from("event_log").select("*").order("at", { ascending: false }).order("id", { ascending: false }).limit(limit);
    if (runId) q = q.eq("run_id", runId);
    return (check(await q, "getLogs") as LogEntry[]).map((l) => ({ ...l, id: String(l.id) }));
  }

  async insertDemoReplies(rows: Omit<DemoReply, "id" | "done_at">[]) {
    check(await this.db.from("demo_replies").insert(rows), "insertDemoReplies");
  }
  async dueDemoReplies(nowIso: string, limit: number) {
    const res = await this.db.from("demo_replies").select("*").is("done_at", null).lte("due_at", nowIso).order("due_at").limit(limit);
    if (res.error) {
      // Table missing (migration not applied yet) must never break a tick.
      if (/demo_replies/.test(res.error.message)) return [];
      throw new Error(`dueDemoReplies: ${res.error.message}`);
    }
    return res.data as DemoReply[];
  }
  async listDemoReplies(runId: string) {
    const res = await this.db.from("demo_replies").select("*").eq("run_id", runId).order("due_at");
    if (res.error) return [];
    return res.data as DemoReply[];
  }
  async claimDemoReply(id: string, nowIso: string) {
    const rows = check(await this.db.from("demo_replies").update({ done_at: nowIso }).eq("id", id).is("done_at", null).select("id"), "claimDemoReply") as { id: string }[];
    return rows.length === 1;
  }

  async tryLock(leaseSec: number, minIntervalSec = 0) {
    const res = await this.db.rpc("bb_try_lock", { lease_sec: leaseSec, min_interval_sec: minIntervalSec });
    if (res.error) throw new Error(`tryLock: ${res.error.message}`);
    return (res.data as string | null) ?? null;
  }
  async releaseLock(token: string) {
    await this.db.rpc("bb_release_lock", { tok: token });
  }
  async lastTickAt() {
    const r = check(await this.db.from("tick_lock").select("last_tick_at").eq("id", 1).maybeSingle(), "lastTickAt") as { last_tick_at: string | null } | null;
    return r?.last_tick_at ?? null;
  }
}
