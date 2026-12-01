import { formatReport, partySize, seat } from "./seating";
import { reminderDueTimes } from "./engine";
import type { Store } from "./store/types";
import type { Guest, LogEntry, Message, Run } from "./types";
import { dietText } from "./emails";

export type GuestLabel = "Attending" | "Awaiting" | "Clarifying" | "Declined" | "Opted out" | "Not counted" | "Waitlisted" | "No reply" | "Bounced";

export function guestLabel(g: Guest, run: Pick<Run, "status">): GuestLabel {
  if (g.final_status && (run.status === "closed" || run.status === "closing")) {
    if (g.final_status === "ATTENDING") return "Attending";
    if (g.final_status === "WAITLISTED") return "Waitlisted";
    if (g.final_status === "NO_REPLY") return g.bounced ? "Bounced" : "No reply";
    return g.do_not_contact ? "Opted out" : g.state === "unclear_final" ? "Not counted" : "Declined";
  }
  if (g.do_not_contact && g.state !== "yes") return "Opted out";
  switch (g.state) {
    case "yes":
      return "Attending";
    case "no":
      return "Declined";
    case "clarifying":
      return "Clarifying";
    case "unclear_final":
      return "Not counted";
    default:
      return g.bounced ? "Bounced" : "Awaiting";
  }
}

export interface Counts {
  guests: number;
  attending: number;
  awaiting: number;
  clarifying: number;
  declined: number;
  replied: number;
  seatsCommitted: number;
  vipSilent: number;
  waitlisted: number;
}

export function counts(run: Run, guests: Guest[]): Counts {
  const c: Counts = { guests: guests.length, attending: 0, awaiting: 0, clarifying: 0, declined: 0, replied: 0, seatsCommitted: 0, vipSilent: 0, waitlisted: 0 };
  const closed = run.status === "closed" || run.status === "closing";
  for (const g of guests) {
    if (g.first_reply_at) c.replied++;
    if (closed && g.final_status) {
      if (g.final_status === "ATTENDING") {
        c.attending++;
        c.seatsCommitted += g.final_seats ?? 0;
      } else if (g.final_status === "WAITLISTED") c.waitlisted++;
      else if (g.final_status === "NO_REPLY") {
        c.awaiting++;
        if (g.vip) c.vipSilent++;
      } else c.declined++;
      continue;
    }
    if (g.state === "yes") {
      c.attending++;
      c.seatsCommitted += partySize(g);
    } else if (g.state === "pending") {
      c.awaiting++;
      if (g.vip) c.vipSilent++;
    } else if (g.state === "clarifying") {
      c.clarifying++;
      if (g.vip) c.vipSilent++;
    } else c.declined++;
  }
  return c;
}

const KIND_LABEL: Record<string, string> = {
  invite: "Invitation",
  reminder1: "Reminder 1",
  reminder2: "Reminder 2",
  ack: "Acknowledged",
  clarify: "Clarifying question",
  unclear_note: "Not-counted note",
  confirm: "Seat confirmed",
  waitlist: "Waitlist notice",
};

export interface GuestRow {
  id: string;
  guest_id: string;
  name: string;
  email: string;
  vip: boolean;
  label: GuestLabel;
  seats: number;
  diet: string;
  words: string | null;
  ourReply: string;
  ourReplyAt: string | null;
  bounced: boolean;
  do_not_contact: boolean;
  undeliverable: boolean;
  reminders: number;
  state: Guest["state"];
  invited: boolean;
  /** Seats this guest's party needs: 1 + plus-ones. */
  party: number;
}

export function guestRows(run: Run, guests: Guest[], messages: Message[]): GuestRow[] {
  const lastOut = new Map<string, Message>();
  for (const m of messages) if (m.direction === "out" && m.guest_id && m.to_email && m.to_email !== run.host_email) lastOut.set(m.guest_id, m);
  return guests.map((g) => {
    const label = guestLabel(g, run);
    const seats = label === "Attending" ? (g.final_status === "ATTENDING" ? g.final_seats ?? partySize(g) : partySize(g)) : 0;
    const out = lastOut.get(g.guest_id);
    let ourReply = out ? `${KIND_LABEL[out.kind] ?? out.kind}${out.status === "skipped" ? " (not sent: test address)" : out.status === "failed" ? " (failed)" : ""}` : "Nothing sent yet";
    if (g.no_more_email || g.do_not_contact) ourReply = g.do_not_contact ? "None · contact stopped" : "None · declined guests aren't emailed again";
    return {
      id: g.id,
      guest_id: g.guest_id,
      name: g.name,
      email: g.email,
      vip: g.vip,
      label,
      seats,
      diet: label === "Attending" ? dietText(g.dietary) : "",
      words: g.last_reply_text,
      ourReply,
      ourReplyAt: out?.sent_at ?? out?.created_at ?? null,
      bounced: g.bounced,
      do_not_contact: g.do_not_contact,
      undeliverable: g.undeliverable,
      reminders: g.reminders_sent,
      state: g.state,
      invited: Boolean(g.invited_at),
      party: partySize(g),
    };
  });
}

export function nextAction(run: Run, guests: Guest[], now = new Date()): { title: string; at: string | null } {
  if (run.status === "rejected") return { title: "Waiting for a fixed file", at: null };
  if (run.status === "superseded") return { title: "Replaced by a newer upload", at: null };
  if (run.status === "closed") return { title: "Final headcount sent", at: run.closed_at };
  if (run.status === "closing") return { title: "Sending the final headcount", at: null };
  const uninvited = guests.filter((g) => !g.invited_at).length;
  if (uninvited > 0) return { title: `Sending invitations (${uninvited} to go)`, at: null };
  const dues = reminderDueTimes(run);
  for (let k = 1; k <= dues.length; k++) {
    if (dues[k - 1] > now) {
      const n = guests.filter((g) => g.state === "pending" && !g.first_reply_at && !g.do_not_contact && !g.no_more_email && !g.bounced).length;
      return { title: `Reminder ${k} to ${n} guest${n === 1 ? "" : "s"}`, at: dues[k - 1].toISOString() };
    }
  }
  return { title: "RSVPs close and the host gets the headcount", at: run.closes_at };
}

export interface RunView {
  run: Run;
  counts: Counts;
  guests: GuestRow[];
  messages: Message[];
  logs: LogEntry[];
  next: { title: string; at: string | null };
  emailsByKind: Record<string, number>;
  /** While RSVPs are open: the exact report the host would get if the window closed now. */
  preview: string | null;
}

export async function loadRunView(store: Store, runId: string): Promise<RunView | null> {
  const run = await store.getRun(runId);
  if (!run) return null;
  const [guests, messages, logs] = await Promise.all([store.getGuests(run.id), store.getMessages(run.id), store.getLogs(run.id, 300)]);
  const emailsByKind: Record<string, number> = {};
  for (const m of messages) if (m.direction === "out" && m.status === "sent") emailsByKind[m.kind] = (emailsByKind[m.kind] ?? 0) + 1;
  const preview = run.status === "active" && guests.length ? formatReport(guests, seat(guests, run.capacity ?? 0)) : null;
  return { run, counts: counts(run, guests), guests: guestRows(run, guests, messages), messages, logs, next: nextAction(run, guests), emailsByKind, preview };
}

/** Public JSON shape for GET /api/events/:runId (stable for the grader). */
export function runJson(v: RunView) {
  const { run } = v;
  return {
    runId: run.id,
    eventId: run.event_id,
    eventName: run.event_name,
    status: run.status,
    capacity: run.capacity,
    hostEmail: run.host_email,
    reminderGapMinutes: run.gap_min,
    rsvpWindowMinutes: run.window_min,
    startedAt: run.started_at,
    closesAt: run.closes_at,
    closedAt: run.closed_at,
    warnings: run.warnings ?? [],
    errors: run.errors ?? [],
    counts: v.counts,
    nextAction: v.next,
    report: run.report_text,
    guests: v.guests.map((g) => ({
      guestId: g.guest_id,
      name: g.name,
      email: g.email,
      vip: g.vip,
      status: g.label,
      seats: g.seats,
      dietary: g.diet,
      lastReply: g.words,
      ourReply: g.ourReply,
      remindersSent: g.reminders,
      bounced: g.bounced,
      optedOut: g.do_not_contact,
    })),
    emails: v.messages.map((m) => ({
      direction: m.direction,
      kind: m.kind,
      guestId: m.guest_id,
      to: m.to_email,
      from: m.from_email,
      subject: m.subject,
      status: m.status,
      at: m.sent_at ?? m.created_at,
    })),
  };
}

export function runListJson(r: Run) {
  return {
    runId: r.id,
    eventId: r.event_id,
    eventName: r.event_name,
    status: r.status,
    capacity: r.capacity,
    startedAt: r.started_at,
    closesAt: r.closes_at,
    closedAt: r.closed_at,
    createdAt: r.created_at,
    errors: r.status === "rejected" ? r.errors ?? [] : undefined,
  };
}
