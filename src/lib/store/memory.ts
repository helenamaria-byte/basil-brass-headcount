import { randomUUID } from "node:crypto";
import type { Guest, LogEntry, Message, Run } from "../types";
import type { DemoReply, NewGuest, NewMessage, NewRun, Store } from "./types";

/** In-memory store with the same uniqueness rules as the database. Used by tests and the simulation. */
export class MemoryStore implements Store {
  runs: Run[] = [];
  guests: Guest[] = [];
  messages: Message[] = [];
  inbound = new Set<string>();
  logs: LogEntry[] = [];
  lock = { locked_until: 0, token: "", last_tick_at: 0 };
  constructor(private now: () => Date = () => new Date()) {}

  private ts() {
    return this.now().toISOString();
  }

  async insertRun(run: NewRun) {
    const r: Run = { ...run, id: randomUUID(), created_at: this.ts() };
    this.runs.push(r);
    return { ...r };
  }
  async updateRun(id: string, patch: Partial<Run>) {
    const r = this.runs.find((x) => x.id === id);
    if (r) Object.assign(r, patch);
  }
  async getRun(id: string) {
    const r = this.runs.find((x) => x.id === id);
    return r ? { ...r } : null;
  }
  async listRuns(limit = 200) {
    return [...this.runs].sort((a, b) => b.created_at.localeCompare(a.created_at) || this.runs.indexOf(b) - this.runs.indexOf(a)).slice(0, limit).map((r) => ({ ...r }));
  }
  async liveRuns() {
    return this.runs.filter((r) => r.status === "active" || r.status === "closing").map((r) => ({ ...r }));
  }

  async deleteRun(id: string) {
    this.runs = this.runs.filter((r) => r.id !== id);
    this.guests = this.guests.filter((g) => g.run_id !== id);
    this.messages = this.messages.filter((m) => m.run_id !== id);
    this.logs = this.logs.filter((l) => l.run_id !== id);
    this.demo = this.demo.filter((d) => d.run_id !== id);
  }

  async insertGuests(gs: NewGuest[]) {
    const out = gs.map((g) => ({ ...g, id: randomUUID() }));
    this.guests.push(...out);
    return out.map((g) => ({ ...g }));
  }
  async getGuests(runId: string) {
    return this.guests.filter((g) => g.run_id === runId).sort((a, b) => a.row_order - b.row_order).map((g) => ({ ...g, dietary: [...g.dietary] }));
  }
  async getGuestById(id: string) {
    const g = this.guests.find((x) => x.id === id);
    return g ? { ...g, dietary: [...g.dietary] } : null;
  }
  async updateGuest(id: string, patch: Partial<Guest>) {
    const g = this.guests.find((x) => x.id === id);
    if (g) Object.assign(g, patch);
  }
  async findGuestsByEmail(email: string) {
    const order = new Map(this.runs.map((r, i) => [r.id, i]));
    return this.guests
      .filter((g) => g.email === email.toLowerCase())
      .sort((a, b) => (order.get(b.run_id) ?? 0) - (order.get(a.run_id) ?? 0))
      .map((g) => ({ ...g }));
  }
  async listAllGuests(limit = 500) {
    return [...this.guests].reverse().slice(0, limit).map((g) => ({ ...g }));
  }

  async claimMessage(msg: NewMessage) {
    if (msg.dedupe_key && this.messages.some((m) => m.run_id === msg.run_id && m.dedupe_key === msg.dedupe_key)) return null;
    return this.insertMessage(msg);
  }
  async insertMessage(msg: NewMessage) {
    const m: Message = { ...msg, id: randomUUID(), created_at: this.ts() };
    this.messages.push(m);
    return { ...m };
  }
  async updateMessage(id: string, patch: Partial<Message>) {
    const m = this.messages.find((x) => x.id === id);
    if (m) Object.assign(m, patch);
  }
  async deleteMessage(id: string) {
    this.messages = this.messages.filter((m) => m.id !== id);
  }
  async getMessages(runId: string) {
    return this.messages.filter((m) => m.run_id === runId).map((m) => ({ ...m }));
  }
  async findMessagesBySmtpIds(ids: string[]) {
    const s = new Set(ids);
    return this.messages.filter((m) => m.direction === "out" && m.smtp_message_id && s.has(m.smtp_message_id)).map((m) => ({ ...m }));
  }
  async recentMessages(limit: number) {
    return [...this.messages].reverse().slice(0, limit).map((m) => ({ ...m }));
  }

  async claimInbound(id: string) {
    if (this.inbound.has(id)) return false;
    this.inbound.add(id);
    return true;
  }
  async releaseInbound(id: string) {
    this.inbound.delete(id);
  }
  async seenInbound(ids: string[]) {
    return new Set(ids.filter((i) => this.inbound.has(i)));
  }

  async log(e: Omit<LogEntry, "id" | "at"> & { at?: string }) {
    this.logs.push({ id: randomUUID(), at: e.at ?? this.ts(), run_id: e.run_id, type: e.type, detail: e.detail, guest_id: e.guest_id ?? null });
  }
  async getLogs(runId: string | null, limit = 500) {
    return this.logs.filter((l) => runId === null || l.run_id === runId).slice(-limit).reverse();
  }

  demo: DemoReply[] = [];
  async insertDemoReplies(rows: Omit<DemoReply, "id" | "done_at">[]) {
    this.demo.push(...rows.map((r) => ({ ...r, id: randomUUID(), done_at: null })));
  }
  async dueDemoReplies(nowIso: string, limit: number) {
    return this.demo.filter((d) => !d.done_at && d.due_at <= nowIso).sort((a, b) => a.due_at.localeCompare(b.due_at)).slice(0, limit).map((d) => ({ ...d }));
  }
  async listDemoReplies(runId: string) {
    return this.demo.filter((d) => d.run_id === runId).sort((a, b) => a.due_at.localeCompare(b.due_at)).map((d) => ({ ...d }));
  }
  async claimDemoReply(id: string, nowIso: string) {
    const d = this.demo.find((x) => x.id === id);
    if (!d || d.done_at) return false;
    d.done_at = nowIso;
    return true;
  }

  async tryLock(leaseSec: number, minIntervalSec?: number) {
    const t = this.now().getTime();
    if (this.lock.locked_until > t) return null;
    if (minIntervalSec && t - this.lock.last_tick_at < minIntervalSec * 1000) return null;
    const token = randomUUID();
    this.lock = { locked_until: t + leaseSec * 1000, token, last_tick_at: t };
    return token;
  }
  async releaseLock(token: string) {
    if (this.lock.token === token) this.lock.locked_until = 0;
  }
  async lastTickAt() {
    return this.lock.last_tick_at ? new Date(this.lock.last_tick_at).toISOString() : null;
  }
}
