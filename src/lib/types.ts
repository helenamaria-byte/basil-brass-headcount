import type { DietaryCategory } from "./config";

export type RunStatus = "active" | "closing" | "closed" | "superseded" | "rejected";

export type FinalStatus = "ATTENDING" | "DECLINED" | "WAITLISTED" | "NO_REPLY";

/**
 * Guest conversation state.
 * - pending: no reply yet (gets reminders)
 * - clarifying: sent the one clarifying email, waiting
 * - yes / no: latest clear answer
 * - unclear_final: still unclear after the clarifying email
 */
export type GuestState = "pending" | "clarifying" | "yes" | "no" | "unclear_final";

export type Intent = "yes" | "no" | "maybe" | "unclear";

export interface DietaryItem {
  category: DietaryCategory;
  count: number;
  note?: string;
}

export interface ValidationIssue {
  sheet: string;
  row: number | null;
  field: string | null;
  message: string;
  fix?: string;
}

export interface Run {
  id: string;
  event_id: string;
  event_name: string;
  capacity: number | null;
  host_email: string | null;
  gap_min: number | null;
  window_min: number | null;
  started_at: string | null;
  closes_at: string | null;
  status: RunStatus;
  closed_at: string | null;
  report_text: string | null;
  errors: ValidationIssue[] | null;
  warnings: string[] | null;
  file_name: string | null;
  created_at: string;
}

export interface Guest {
  id: string;
  run_id: string;
  guest_id: string;
  name: string;
  email: string;
  vip: boolean;
  row_order: number;
  state: GuestState;
  intent: Intent | null;
  plus_ones: number;
  dietary: DietaryItem[];
  do_not_contact: boolean;
  no_more_email: boolean;
  undeliverable: boolean;
  bounced: boolean;
  first_reply_at: string | null;
  last_reply_at: string | null;
  last_reply_text: string | null;
  clarify_sent_at: string | null;
  clear_yes_at: string | null;
  reminders_sent: number;
  invited_at: string | null;
  last_reminder_at: string | null;
  /** How many times the desk has answered this guest's replies (loop guard against auto-responders). */
  desk_replies: number;
  final_status: FinalStatus | null;
  final_seats: number | null;
}

export type MessageKind =
  | "invite"
  | "reminder1"
  | "reminder2"
  | "ack"
  | "clarify"
  | "unclear_note"
  | "confirm"
  | "waitlist"
  | "escalation"
  | "final"
  | "file_error"
  | "reply"; // inbound

export interface Message {
  id: string;
  run_id: string;
  guest_id: string | null; // the sheet guest_id (e.g. G001), null for host emails
  direction: "out" | "in";
  kind: MessageKind;
  dedupe_key: string | null;
  to_email: string | null;
  from_email: string | null;
  subject: string;
  smtp_message_id: string | null;
  in_reply_to: string | null;
  body_text: string;
  parsed: unknown;
  status: "pending" | "sent" | "failed" | "skipped" | "received";
  error: string | null;
  created_at: string;
  sent_at: string | null;
}

export interface LogEntry {
  id: string;
  run_id: string | null;
  at: string;
  type: string;
  detail: string;
  guest_id: string | null;
}

export interface Classification {
  intent: Intent;
  opt_out: boolean;
  plus_ones: number | null;
  dietary: DietaryItem[];
  confidence: number;
  source: "llm" | "rules" | "form";
  auto_reply?: boolean;
  reason?: string;
}
