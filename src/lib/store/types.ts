import type { Guest, LogEntry, Message, Run } from "../types";

export interface DemoReply {
  id: string;
  run_id: string;
  guest_id: string;
  body: string;
  due_at: string;
  done_at: string | null;
}

export type NewRun = Omit<Run, "id" | "created_at">;
export type NewGuest = Omit<Guest, "id">;
export type NewMessage = Omit<Message, "id" | "created_at">;

/**
 * All persistent state. Two implementations: Supabase (production) and memory (tests/simulation).
 * Idempotency lives here: claimMessage and claimInbound are insert-if-absent on unique keys.
 */
export interface Store {
  insertRun(run: NewRun): Promise<Run>;
  updateRun(id: string, patch: Partial<Run>): Promise<void>;
  getRun(id: string): Promise<Run | null>;
  listRuns(limit?: number): Promise<Run[]>;
  /** Runs with status active or closing. */
  liveRuns(): Promise<Run[]>;

  /** Deletes a run with its guests, messages and log (cascade). Used to prune old demo runs. */
  deleteRun(id: string): Promise<void>;

  insertGuests(guests: NewGuest[]): Promise<Guest[]>;
  getGuests(runId: string): Promise<Guest[]>;
  getGuestById(id: string): Promise<Guest | null>;
  updateGuest(id: string, patch: Partial<Guest>): Promise<void>;
  /** Guests with this (lowercased) email in any run, newest runs first. */
  findGuestsByEmail(email: string): Promise<Guest[]>;
  /** Guests across all runs (for the Guests tab), newest first. */
  listAllGuests(limit?: number): Promise<Guest[]>;

  /** Inserts the message unless (run_id, dedupe_key) already exists. Returns null if it already existed. */
  claimMessage(msg: NewMessage): Promise<Message | null>;
  insertMessage(msg: NewMessage): Promise<Message>;
  updateMessage(id: string, patch: Partial<Message>): Promise<void>;
  deleteMessage(id: string): Promise<void>;
  getMessages(runId: string): Promise<Message[]>;
  /** Outbound messages whose smtp_message_id is one of these. */
  findMessagesBySmtpIds(ids: string[]): Promise<Message[]>;
  recentMessages(limit: number): Promise<Message[]>;

  /** Records an inbound Message-ID. Returns false if it was already processed. */
  claimInbound(messageId: string): Promise<boolean>;
  /** Removes an inbound claim (processing failed, retry next tick). */
  releaseInbound(messageId: string): Promise<void>;
  seenInbound(ids: string[]): Promise<Set<string>>;

  log(entry: Omit<LogEntry, "id" | "at"> & { at?: string }): Promise<void>;
  getLogs(runId: string | null, limit?: number): Promise<LogEntry[]>;

  /**
   * Takes the global tick lock if free. With minIntervalSec, also refuses if a tick started that recently
   * (used for lazy ticks from page views). Returns a token, or null if not acquired.
   */
  /** Sample event: scripted replies that arrive over time. */
  insertDemoReplies(rows: Omit<DemoReply, "id" | "done_at">[]): Promise<void>;
  dueDemoReplies(nowIso: string, limit: number): Promise<DemoReply[]>;
  /** All scripted replies of one run, in due order (delivered or not). */
  listDemoReplies(runId: string): Promise<DemoReply[]>;
  /** Marks a scripted reply as delivered. Returns false if another tick already took it. */
  claimDemoReply(id: string, nowIso: string): Promise<boolean>;

  tryLock(leaseSec: number, minIntervalSec?: number): Promise<string | null>;
  releaseLock(token: string): Promise<void>;
  lastTickAt(): Promise<string | null>;
}
