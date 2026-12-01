import { randomUUID } from "node:crypto";
import { config } from "./config";
import * as E from "./emails";
import type { Classifier } from "./classify";
import { cleanReply } from "./classify/clean";
import type { InboundMail, Inbox, Mailer } from "./mail/types";
import { isReservedDomain, type ParsedEvent, type ParsedGuest, type ParseResult } from "./parse";
import { formatReport, seat } from "./seating";
import type { Store } from "./store/types";
import type { Classification, Guest, Message, MessageKind, Run } from "./types";
import { addMinutes } from "./time";

export interface Deps {
  store: Store;
  mailer: Mailer;
  inbox: Inbox | null;
  classifier: Classifier;
  now: () => Date;
  /** The desk's own mailbox address (lowercase). */
  deskAddress: string;
  sleep?: (ms: number) => Promise<void>;
  /** The demo loop ticks many times a second on one connection; it closes the inbox itself at the end. */
  keepInbox?: boolean;
}

interface Ctx {
  t0: number;
  sends: number;
  out: TickSummary;
}

export interface TickSummary {
  skipped?: string;
  inbound: number;
  sent: number;
  closed: string[];
  errors: string[];
  ms: number;
}

const realSleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function budgetLeft(ctx: Ctx | null): boolean {
  if (!ctx) return true;
  return Date.now() - ctx.t0 < config.TICK_BUDGET_MS && ctx.sends < config.MAX_SENDS_PER_TICK;
}

function canEmailGuest(g: Pick<Guest, "do_not_contact" | "no_more_email">): boolean {
  if (g.do_not_contact) return false;
  if (g.no_more_email && !config.EMAIL_AFTER_DECLINE_CHANGE) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Sending (the only path to the mailer)
// ---------------------------------------------------------------------------

interface SendArgs {
  run: Run;
  /** Recipient guest. Omit for host emails. */
  guest?: Guest | null;
  /** For host emails about a guest (escalations): stored on the message for the UI. */
  aboutGuestId?: string | null;
  kind: MessageKind;
  dedupeKey: string | null;
  to: string;
  content: E.EmailContent;
  inReplyTo?: string | null;
  references?: string[];
}

type SendResult = "sent" | "skipped" | "dup" | "failed" | "blocked";

async function sendOnce(deps: Deps, ctx: Ctx | null, a: SendArgs): Promise<SendResult> {
  const store = deps.store;
  const run = a.run;
  const to = a.to.toLowerCase();
  // The built-in demo's emails say so at the top and can never be taken for a real invitation.
  const content = run.event_id === E.DEMO_EVENT_ID ? E.demoMarked(a.content) : a.content;
  // Guard: the desk only ever writes to a guest in this file (their own address) or this event's host. Never anyone else.
  if (a.guest) {
    if (a.guest.run_id !== run.id || to !== a.guest.email) throw new Error(`refusing to send ${a.kind}: address is not this guest's`);
    if (!canEmailGuest(a.guest)) {
      await store.log({ run_id: run.id, guest_id: a.guest.guest_id, type: "suppressed", detail: `${a.kind} not sent: ${a.guest.guest_id} declined or asked not to be contacted` });
      return "blocked";
    }
  } else if (!run.host_email || to !== run.host_email.toLowerCase()) {
    throw new Error(`refusing to send ${a.kind}: address is not this event's host`);
  }
  const undeliverable = (config.SKIP_RESERVED_DOMAINS && isReservedDomain(to)) || Boolean(a.guest?.undeliverable) || Boolean(a.guest?.bounced);
  const smtpId = `<${randomUUID()}@basil-brass.desk>`;
  const claimed = await store.claimMessage({
    run_id: run.id,
    guest_id: a.guest?.guest_id ?? a.aboutGuestId ?? null,
    direction: "out",
    kind: a.kind,
    dedupe_key: a.dedupeKey,
    to_email: to,
    from_email: deps.deskAddress,
    subject: content.subject,
    smtp_message_id: smtpId,
    in_reply_to: a.inReplyTo ?? null,
    body_text: content.text,
    parsed: null,
    status: undeliverable ? "skipped" : "pending",
    error: undeliverable ? (a.guest?.bounced ? "address bounced earlier; not sent" : "reserved test domain cannot receive mail; not sent") : null,
    sent_at: null,
  });
  if (!claimed) return "dup";
  if (undeliverable) {
    await store.log({ run_id: run.id, guest_id: a.guest?.guest_id ?? a.aboutGuestId ?? null, type: "skipped", detail: `${a.kind} to ${to} recorded but not sent (${claimed.error})` });
    return "skipped";
  }
  if (ctx) ctx.sends++;
  const sleep = deps.sleep ?? realSleep;
  let lastErr = "";
  for (let attempt = 1; attempt <= config.SEND_ATTEMPTS; attempt++) {
    try {
      const res = await deps.mailer.send({
        to,
        subject: content.subject,
        text: content.text,
        html: content.html,
        messageId: smtpId,
        inReplyTo: a.inReplyTo ?? null,
        references: a.references,
      });
      await store.updateMessage(claimed.id, { status: "sent", sent_at: deps.now().toISOString(), smtp_message_id: res.messageId || smtpId, error: attempt > 1 ? `sent on attempt ${attempt}` : null });
      await store.log({ run_id: run.id, guest_id: a.guest?.guest_id ?? a.aboutGuestId ?? null, type: `sent_${a.kind}`, detail: `${content.subject} → ${to}` });
      if (ctx) ctx.out.sent++;
      return "sent";
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
      if (attempt < config.SEND_ATTEMPTS) await sleep(500 * 2 ** (attempt - 1));
    }
  }
  await store.updateMessage(claimed.id, { status: "failed", error: lastErr.slice(0, 500) });
  await store.log({ run_id: run.id, guest_id: a.guest?.guest_id ?? a.aboutGuestId ?? null, type: "send_failed", detail: `${a.kind} to ${to} failed after ${config.SEND_ATTEMPTS} attempts: ${lastErr.slice(0, 200)}` });
  if (ctx) ctx.out.errors.push(`send ${a.kind} to ${to}: ${lastErr}`);
  return "failed";
}

async function inParallel<T>(items: T[], n: number, fn: (t: T) => Promise<void>, ctx: Ctx | null): Promise<boolean> {
  for (let i = 0; i < items.length; i += n) {
    if (!budgetLeft(ctx)) return false;
    await Promise.all(items.slice(i, i + n).map(fn));
  }
  return true;
}

// ---------------------------------------------------------------------------
// Upload
// ---------------------------------------------------------------------------

export async function startRun(
  deps: Deps,
  parsed: { event: ParsedEvent; guests: ParsedGuest[]; warnings: string[] },
  fileName: string | null,
): Promise<{ run: Run; guests: Guest[]; superseded: Run[] }> {
  const { store } = deps;
  const now = deps.now();
  const ev = parsed.event;
  const superseded: Run[] = [];
  for (const r of await store.liveRuns()) {
    if (r.event_id === ev.event_id && r.status === "active") {
      await store.updateRun(r.id, { status: "superseded", closed_at: now.toISOString() });
      await store.log({ run_id: r.id, guest_id: null, type: "superseded", detail: `A new upload of ${ev.event_id} replaced this run. No further emails go out from it.` });
      superseded.push(r);
    }
  }
  const run = await store.insertRun({
    event_id: ev.event_id,
    event_name: ev.event_name,
    capacity: ev.venue_capacity,
    host_email: ev.host_email,
    gap_min: ev.reminder_gap_minutes,
    window_min: ev.rsvp_window_minutes,
    started_at: now.toISOString(),
    closes_at: addMinutes(now, ev.rsvp_window_minutes).toISOString(),
    status: "active",
    closed_at: null,
    report_text: null,
    errors: null,
    warnings: parsed.warnings,
    file_name: fileName,
  });
  const guests = await store.insertGuests(
    parsed.guests.map((g) => ({
      run_id: run.id,
      guest_id: g.guest_id,
      name: g.name,
      email: g.email,
      vip: g.vip,
      row_order: g.row_order,
      state: "pending",
      intent: null,
      plus_ones: 0,
      dietary: [],
      do_not_contact: false,
      no_more_email: false,
      undeliverable: config.SKIP_RESERVED_DOMAINS && isReservedDomain(g.email),
      bounced: false,
      first_reply_at: null,
      last_reply_at: null,
      last_reply_text: null,
      clarify_sent_at: null,
      clear_yes_at: null,
      reminders_sent: 0,
      invited_at: null,
      last_reminder_at: null,
      desk_replies: 0,
      final_status: null,
      final_seats: null,
    })),
  );
  await store.log({
    run_id: run.id,
    guest_id: null,
    type: "upload_accepted",
    detail: `File checked: ${guests.length} guest${guests.length === 1 ? "" : "s"}, ${ev.venue_capacity} seats. RSVPs close in ${ev.rsvp_window_minutes} min.${
      superseded.length ? ` Replaced ${superseded.length} earlier run(s) of ${ev.event_id}.` : ""
    }`,
  });
  for (const w of parsed.warnings) await store.log({ run_id: run.id, guest_id: null, type: "warning", detail: w });
  return { run, guests, superseded };
}

export async function rejectUpload(deps: Deps, result: Extract<ParseResult, { ok: false }>, fileName: string | null): Promise<Run> {
  const { store } = deps;
  const run = await store.insertRun({
    event_id: result.eventId ?? "NO-EVENT-ID",
    event_name: result.eventName ?? fileName ?? "Rejected upload",
    capacity: null,
    host_email: result.hostEmail,
    gap_min: null,
    window_min: null,
    started_at: null,
    closes_at: null,
    status: "rejected",
    closed_at: deps.now().toISOString(),
    report_text: null,
    errors: result.errors,
    warnings: result.warnings,
    file_name: fileName,
  });
  await store.log({
    run_id: run.id,
    guest_id: null,
    type: "upload_rejected",
    detail: `File blocked with ${result.errors.length} problem${result.errors.length === 1 ? "" : "s"}. Nothing was sent to any guest.`,
  });
  return run;
}

/** Emails the host the list of problems (only if the host address itself is valid). Never emails guests. */
export async function notifyHostOfRejection(deps: Deps, run: Run): Promise<SendResult | "no_host"> {
  if (!run.host_email) {
    await deps.store.log({ run_id: run.id, guest_id: null, type: "no_host", detail: "No valid host email in the file, so the problems are shown on screen only." });
    return "no_host";
  }
  return sendOnce(deps, null, {
    run,
    kind: "file_error",
    dedupeKey: "file_error",
    to: run.host_email,
    content: E.fileError(run.event_id === "NO-EVENT-ID" ? null : run.event_id, run.file_name, run.errors ?? []),
  });
}

// ---------------------------------------------------------------------------
// Tick
// ---------------------------------------------------------------------------

export async function tick(deps: Deps, opts: { lazy?: boolean; minIntervalSec?: number } = {}): Promise<TickSummary> {
  const out: TickSummary = { inbound: 0, sent: 0, closed: [], errors: [], ms: 0 };
  const t0 = Date.now();
  E.setDeskAddress(deps.deskAddress); // the reply buttons in invitations and reminders write to the desk mailbox
  const token = await deps.store.tryLock(config.TICK_LOCK_SECONDS, opts.lazy ? opts.minIntervalSec ?? config.LAZY_TICK_MIN_INTERVAL_SECONDS : 0);
  if (!token) {
    out.skipped = opts.lazy ? "recent tick or tick in progress" : "tick in progress";
    return out;
  }
  const ctx: Ctx = { t0, sends: 0, out };
  try {
    const step = async (name: string, fn: () => Promise<void>) => {
      try {
        await fn();
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        out.errors.push(`${name}: ${msg}`);
        await deps.store.log({ run_id: null, guest_id: null, type: "tick_error", detail: `${name}: ${msg.slice(0, 300)}` }).catch(() => {});
      }
    };
    let realReplies = 0;
    await step("sample replies", async () => {
      realReplies = await processDemoReplies(deps, ctx);
    });
    // A real reply email takes a moment to land. Keep checking the inbox (every 1.5 s, up to ~9 s) until the
    // replies just sent have arrived, so each round trip finishes inside this one tick.
    if (realReplies > 0) {
      const before = ctx.out.inbound;
      for (let i = 0; i < 6; i++) {
        await (deps.sleep ?? realSleep)(1000);
        await step("inbound", () => processInbound(deps, ctx));
        if (ctx.out.inbound - before >= realReplies) break;
      }
    } else {
      await step("inbound", () => processInbound(deps, ctx));
    }
    const runs = await deps.store.liveRuns();
    for (const run of runs) {
      if (!budgetLeft(ctx)) break;
      if (run.status === "active" && deps.now() < new Date(run.closes_at!)) {
        await step(`invites ${run.event_id}`, () => sendInvites(deps, ctx, run));
        await step(`reminders ${run.event_id}`, () => sendReminders(deps, ctx, run));
      }
    }
    for (const run of await deps.store.liveRuns()) {
      if (!budgetLeft(ctx)) break;
      if (run.status === "closing" || deps.now() >= new Date(run.closes_at!)) await step(`close ${run.event_id}`, () => closeRun(deps, ctx, run));
    }
  } finally {
    await deps.store.releaseLock(token).catch(() => {});
    if (deps.inbox && !deps.keepInbox) await deps.inbox.close().catch(() => {});
    out.ms = Date.now() - t0;
  }
  return out;
}

async function sendInvites(deps: Deps, ctx: Ctx, run: Run) {
  const pending = (await deps.store.getGuests(run.id)).filter((g) => !g.invited_at);
  if (pending.length === 0) return;
  await inParallel(
    pending,
    config.SEND_CONCURRENCY,
    async (g) => {
      if (!budgetLeft(ctx)) return;
      await sendOnce(deps, ctx, { run, guest: g, kind: "invite", dedupeKey: `invite:${g.guest_id}`, to: g.email, content: E.invite(run, g) });
      // Whatever the outcome (sent, skipped, already sent, failed after retries) the invite step is done for this guest.
      await deps.store.updateGuest(g.id, { invited_at: deps.now().toISOString() });
    },
    ctx,
  );
}

/** Reminder k is due at start + k*gap, only if that is before the window closes. */
export function reminderDueTimes(run: Pick<Run, "started_at" | "closes_at" | "gap_min">): Date[] {
  const out: Date[] = [];
  if (!run.started_at || !run.closes_at || !run.gap_min) return out;
  for (let k = 1; k <= config.MAX_REMINDERS; k++) {
    const due = addMinutes(run.started_at, k * run.gap_min);
    if (due < new Date(run.closes_at)) out.push(due);
  }
  return out;
}

async function sendReminders(deps: Deps, ctx: Ctx, run: Run) {
  const dues = reminderDueTimes(run);
  const now = deps.now();
  if (dues.length === 0 || now < dues[0]) return;
  const guests = await deps.store.getGuests(run.id);
  let inviteIds: Map<string, string> | null = null;
  for (let k = 1; k <= dues.length; k++) {
    if (now < dues[k - 1]) break;
    const eligible = guests.filter(
      (g) =>
        g.invited_at &&
        !g.first_reply_at &&
        g.state === "pending" &&
        g.reminders_sent === k - 1 &&
        canEmailGuest(g) &&
        // test-domain guests still get a reminder *recorded* (sendOnce never actually sends to them)
        !g.bounced &&
        (k === 1 ||
          !g.last_reminder_at ||
          now.getTime() - new Date(g.last_reminder_at).getTime() >= Math.min(config.MIN_MINUTES_BETWEEN_REMINDERS, run.gap_min ?? config.MIN_MINUTES_BETWEEN_REMINDERS) * 60000),
    );
    if (eligible.length === 0) continue;
    if (!inviteIds) {
      inviteIds = new Map();
      for (const m of await deps.store.getMessages(run.id)) if (m.kind === "invite" && m.guest_id && m.smtp_message_id) inviteIds.set(m.guest_id, m.smtp_message_id);
    }
    await inParallel(
      eligible,
      config.SEND_CONCURRENCY,
      async (g) => {
        if (!budgetLeft(ctx)) return;
        const inv = inviteIds!.get(g.guest_id) ?? null;
        await sendOnce(deps, ctx, {
          run,
          guest: g,
          kind: k === 1 ? "reminder1" : "reminder2",
          dedupeKey: `reminder${k}:${g.guest_id}`,
          to: g.email,
          content: E.reminder(run, g, k),
          inReplyTo: inv,
          references: inv ? [inv] : [],
        });
        g.reminders_sent = k;
        g.last_reminder_at = now.toISOString();
        await deps.store.updateGuest(g.id, { reminders_sent: k, last_reminder_at: g.last_reminder_at });
      },
      ctx,
    );
  }
}

// ---------------------------------------------------------------------------
// Sample event: scripted replies go through the exact same path as real email
// ---------------------------------------------------------------------------

async function processDemoReplies(deps: Deps, ctx: Ctx): Promise<number> {
  const now = deps.now().toISOString();
  const due = await deps.store.dueDemoReplies(now, 20);
  let realSent = 0;
  const all = new Map<string, Awaited<ReturnType<Store["listDemoReplies"]>>>();
  const msgs = new Map<string, Message[]>();
  for (const d of due) {
    if (!budgetLeft(ctx)) break;
    // A guest only writes back once the desk has answered their previous reply, so a follow-up never
    // arrives before the question it answers ("maybe" → the desk asks once → "yes, just me").
    if (!all.has(d.run_id)) all.set(d.run_id, await deps.store.listDemoReplies(d.run_id));
    if (!msgs.has(d.run_id)) msgs.set(d.run_id, await deps.store.getMessages(d.run_id));
    const earlier = all.get(d.run_id)!.filter((x) => x.guest_id === d.guest_id && x.due_at < d.due_at);
    if (earlier.length) {
      const m = msgs.get(d.run_id)!;
      const inbound = m.filter((x) => x.direction === "in" && x.guest_id === d.guest_id).length;
      const answers = m.filter((x) => x.direction === "out" && x.guest_id === d.guest_id && ["ack", "clarify", "unclear_note"].includes(x.kind)).length;
      if (earlier.some((x) => !x.done_at) || inbound < earlier.length || answers < earlier.length) continue;
    }
    if (!(await deps.store.claimDemoReply(d.id, now))) continue;
    const run = await deps.store.getRun(d.run_id);
    if (!run) continue;
    const guest = (await deps.store.getGuests(run.id)).find((g) => g.guest_id === d.guest_id);
    if (!guest) continue;
    const invite = (await deps.store.getMessages(run.id)).find((m) => m.kind === "invite" && m.guest_id === d.guest_id);
    const ref = invite?.smtp_message_id ?? null;
    // Real inbox: send the stand-in guest's reply as a genuine email into the desk mailbox, threaded to the
    // invitation. The normal IMAP path then picks it up, reads it and answers, exactly like a real reply.
    if (!guest.undeliverable && !guest.bounced && deps.deskAddress && invite?.status === "sent") {
      try {
        const esc = d.body.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        await deps.mailer.send({
          to: deps.deskAddress,
          subject: `Re: ${E.inviteSubject(run)}`,
          text: d.body,
          html: `<div>${esc}</div>`,
          messageId: `<sample-reply-${d.id}@basil-brass.desk>`,
          inReplyTo: ref,
          references: ref ? [ref] : [],
          asGuest: true,
          fromName: guest.name,
        });
        await deps.store.log({ run_id: run.id, guest_id: guest.guest_id, type: "sample_reply_sent", detail: `${guest.name || guest.guest_id} "writes back": a real email to the desk mailbox, now arriving over IMAP.` });
        realSent++;
        continue;
      } catch (e) {
        await deps.store.log({ run_id: run.id, guest_id: guest.guest_id, type: "sample_reply_fallback", detail: `Real reply email failed (${e instanceof Error ? e.message.slice(0, 80) : "error"}); delivering it directly instead.` });
      }
    }
    ctx.out.inbound++;
    await handleInbound(deps, ctx, {
      messageId: `<sample-${d.id}@sample.basil-brass.desk>`,
      from: guest.email,
      fromName: guest.name,
      subject: `Re: ${E.inviteSubject(run)}`,
      text: d.body,
      date: deps.now(),
      inReplyTo: ref,
      references: ref ? [ref] : [],
      isOwn: false,
      isBounce: false,
      bounceRecipients: [],
    });
  }
  return realSent;
}

// ---------------------------------------------------------------------------
// Inbound
// ---------------------------------------------------------------------------

async function processInbound(deps: Deps, ctx: Ctx) {
  if (!deps.inbox) return;
  const recent = await deps.store.listRuns(100);
  const now = deps.now().getTime();
  // Live events, plus a short tail after close/replacement so a late reply is still noticed and logged.
  // (A long tail would make every tick scan the whole day's mail.)
  const relevant = recent.filter(
    (r) => r.started_at && (r.status === "active" || r.status === "closing" || ((r.status === "closed" || r.status === "superseded") && r.closed_at && now - new Date(r.closed_at).getTime() < 15 * 60 * 1000)),
  );
  if (relevant.length === 0) return;
  const since = new Date(Math.min(...relevant.map((r) => new Date(r.started_at!).getTime())));
  const mails = await deps.inbox.fetchNew(since, (ids) => deps.store.seenInbound(ids), 100);
  mails.sort((a, b) => a.date.getTime() - b.date.getTime());
  const seenUids: number[] = [];
  for (const mail of mails) {
    if (!budgetLeft(ctx)) break;
    if (!(await deps.store.claimInbound(mail.messageId))) continue;
    ctx.out.inbound++;
    try {
      await handleInbound(deps, ctx, mail);
      if (mail.uid && !mail.isOwn) seenUids.push(mail.uid);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      ctx.out.errors.push(`inbound ${mail.messageId}: ${msg}`);
      await deps.store.log({ run_id: null, guest_id: null, type: "inbound_error", detail: `Could not process a message from ${mail.from}: ${msg.slice(0, 300)}` });
    }
  }
  if (deps.inbox.markSeen && seenUids.length) await deps.inbox.markSeen(seenUids).catch(() => {});
}

function quote(s: string, n = 80): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

function describe(c: Classification): string {
  const bits: string[] = [c.intent === "yes" ? "attending" : c.intent === "no" ? "not attending" : c.intent];
  if (c.intent === "yes") bits.push(`${1 + (c.plus_ones ?? 0)} seat${(c.plus_ones ?? 0) > 0 ? "s" : ""}`);
  if (c.dietary.length) bits.push(E.dietText(c.dietary));
  if (c.opt_out) bits.push("asked not to be contacted");
  return `${bits.join(" · ")} (${c.source}${c.reason ? `: ${c.reason}` : ""})`;
}

export async function handleInbound(deps: Deps, ctx: Ctx | null, mail: InboundMail, precomputed?: Classification) {
  const { store } = deps;
  if (mail.isOwn) return; // a copy of an email this desk sent (when a guest address is our own mailbox)

  if (mail.isBounce) {
    let matched = 0;
    for (const addr of mail.bounceRecipients) {
      for (const g of await store.findGuestsByEmail(addr)) {
        const r = await store.getRun(g.run_id);
        if (!r || (r.status !== "active" && r.status !== "closing")) continue;
        await store.updateGuest(g.id, { bounced: true });
        await store.log({ run_id: g.run_id, guest_id: g.guest_id, type: "bounce", detail: `Email to ${g.guest_id} <${addr}> bounced. No more emails to this address.` });
        matched++;
      }
    }
    if (!matched) await store.log({ run_id: null, guest_id: null, type: "bounce", detail: `Bounce received (${quote(mail.subject)}); no guest matched.` });
    return;
  }

  // ---- route the reply to one guest in one run ----
  const threadIds = [mail.inReplyTo, ...mail.references].filter((x): x is string => Boolean(x));
  const threadMsgs = threadIds.length ? await store.findMessagesBySmtpIds(threadIds) : [];
  let candidates = await store.findGuestsByEmail(mail.from);
  if (candidates.length === 0 && mail.from === deps.deskAddress && threadMsgs.length) {
    // Replies typed from the desk's own mailbox to a plus-address guest (smoke test / demo): route by thread.
    const found: Guest[] = [];
    for (const m of threadMsgs) {
      if (!m.guest_id) continue;
      const g = (await store.getGuests(m.run_id)).find((x) => x.guest_id === m.guest_id);
      if (g && !found.some((f) => f.id === g.id)) found.push(g);
    }
    candidates = found;
  }
  if (candidates.length === 0) {
    await store.log({ run_id: null, guest_id: null, type: "unknown_sender", detail: `Email from ${mail.from || "unknown"} ("${quote(mail.subject, 60)}") is not from any guest; ignored.` });
    return;
  }
  const runs = new Map<string, Run>();
  for (const g of candidates) if (!runs.has(g.run_id)) { const r = await store.getRun(g.run_id); if (r) runs.set(r.id, r); }
  const live = candidates.filter((g) => ["active", "closing"].includes(runs.get(g.run_id)?.status ?? ""));
  let guest: Guest | undefined;
  if (live.length === 1) guest = live[0];
  else if (live.length > 1) {
    guest =
      live.find((g) => threadMsgs.some((m) => m.run_id === g.run_id)) ??
      live.find((g) => {
        const tagM = /\[([^\]]+)\]/.exec(mail.subject);
        return tagM && runs.get(g.run_id)?.event_id === tagM[1].trim();
      }) ??
      live[0];
  }
  if (!guest) {
    const g = candidates.find((c) => threadMsgs.some((m) => m.run_id === c.run_id)) ?? candidates[0];
    const r = runs.get(g.run_id);
    await store.insertMessage(inboundRow(deps, g, mail, { late: true }));
    await store.log({
      run_id: g.run_id,
      guest_id: g.guest_id,
      type: "late_reply",
      detail: `${g.guest_id} replied after ${r?.status === "superseded" ? "this run was replaced by a newer upload" : "RSVPs closed"}: "${quote(cleanReply(mail.text))}". Not counted; nothing sent.`,
    });
    return;
  }
  const run = runs.get(guest.run_id)!;
  if (run.started_at && mail.date < new Date(new Date(run.started_at).getTime() - 60_000)) return; // older than this event
  if (run.status === "closing" || (run.closes_at && mail.date >= new Date(run.closes_at))) {
    await store.insertMessage(inboundRow(deps, guest, mail, { late: true }));
    await store.log({ run_id: run.id, guest_id: guest.guest_id, type: "late_reply", detail: `${guest.guest_id} replied after RSVPs closed: "${quote(cleanReply(mail.text))}". Not counted; nothing sent.` });
    return;
  }

  // ---- understand it ----
  const inbound = await store.insertMessage(inboundRow(deps, guest, mail, null));
  // An answer submitted on the RSVP page is already structured: no reading needed.
  const c = precomputed ?? (await deps.classifier.classify(mail.text, mail.subject));
  await store.updateMessage(inbound.id, { parsed: c });
  const cleaned = cleanReply(mail.text);
  if (c.auto_reply) {
    await store.log({ run_id: run.id, guest_id: guest.guest_id, type: "auto_reply", detail: `Auto-reply / out-of-office from ${guest.guest_id}; treated as no reply yet.` });
    return;
  }

  const at = mail.date.toISOString();
  const patch: Partial<Guest> = { last_reply_at: at, last_reply_text: cleaned.slice(0, 500), intent: c.intent };
  if (!guest.first_reply_at) patch.first_reply_at = at;
  if (c.opt_out) {
    patch.do_not_contact = true;
    patch.no_more_email = true;
  }
  let reply: "ack" | "clarify" | "unclear_note" | null = null;
  if (c.intent === "yes") {
    if (guest.state !== "yes") patch.clear_yes_at = at;
    patch.state = "yes";
    patch.plus_ones = c.plus_ones ?? 0;
    patch.dietary = c.dietary;
    reply = "ack";
  } else if (c.intent === "no") {
    patch.state = "no";
    patch.no_more_email = true;
    patch.clear_yes_at = null;
    patch.plus_ones = 0;
    patch.dietary = [];
  } else if (c.opt_out) {
    // "Stop emailing me" without a clear yes: counted as declined, never emailed again.
    patch.state = "no";
    patch.clear_yes_at = null;
    patch.plus_ones = 0;
    patch.dietary = [];
  } else if (!guest.clarify_sent_at) {
    // First maybe/unclear: exactly one clarifying email. A guest who was already clear keeps that answer meanwhile.
    reply = "clarify";
    if (guest.state === "pending") patch.state = "clarifying";
  } else if (guest.state === "clarifying") {
    patch.state = "unclear_final";
    reply = "unclear_note";
  } else if (guest.state === "yes") {
    reply = "ack"; // still unclear, but their last clear answer stands: restate it
  } else if (guest.state === "unclear_final") {
    reply = "unclear_note";
  }
  const merged: Guest = { ...guest, ...patch } as Guest;
  if (reply && canEmailGuest(merged) && merged.desk_replies >= config.MAX_DESK_REPLIES_PER_GUEST) {
    await store.log({ run_id: run.id, guest_id: guest.guest_id, type: "suppressed", detail: `Reply limit reached for ${guest.guest_id} (${config.MAX_DESK_REPLIES_PER_GUEST}); no further answers sent.` });
    reply = null;
  }
  if (reply === "clarify") patch.clarify_sent_at = deps.now().toISOString();
  if (reply && canEmailGuest(merged)) patch.desk_replies = (guest.desk_replies ?? 0) + 1;
  await store.updateGuest(guest.id, patch);
  Object.assign(merged, patch);

  await store.log({ run_id: run.id, guest_id: guest.guest_id, type: "reply", detail: `${guest.guest_id} wrote "${quote(cleaned || "(empty)")}" → understood: ${describe(c)}` });

  if (!reply) return;
  if (!canEmailGuest(merged)) {
    await store.log({ run_id: run.id, guest_id: guest.guest_id, type: "suppressed", detail: `No reply sent: ${guest.guest_id} ${merged.do_not_contact ? "asked not to be contacted" : "has declined"}.` });
    return;
  }
  const content = reply === "ack" ? E.ack(run, merged) : reply === "clarify" ? E.clarify(run, merged) : E.unclearNote(run, merged);
  await sendOnce(deps, ctx, {
    run,
    guest: merged,
    kind: reply,
    dedupeKey: reply === "clarify" ? `clarify:${guest.guest_id}` : `${reply}:${mail.messageId}`,
    to: merged.email,
    content,
    inReplyTo: mail.messageId,
    references: [...mail.references.filter((r) => r !== mail.messageId), mail.messageId].slice(-20),
  });
}

function inboundRow(deps: Deps, g: Guest, mail: InboundMail, parsed: unknown) {
  return {
    run_id: g.run_id,
    guest_id: g.guest_id,
    direction: "in" as const,
    kind: "reply" as const,
    dedupe_key: null,
    to_email: deps.deskAddress,
    from_email: mail.from,
    subject: mail.subject.slice(0, 300),
    smtp_message_id: mail.messageId,
    in_reply_to: mail.inReplyTo,
    body_text: (cleanReply(mail.text) || mail.text || "").slice(0, 4000),
    parsed,
    status: "received" as const,
    error: null,
    sent_at: mail.date.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Close
// ---------------------------------------------------------------------------

export async function closeRun(deps: Deps, ctx: Ctx | null, runIn: Run) {
  const { store } = deps;
  let run = runIn;
  if (run.status === "active") {
    const guests = await store.getGuests(run.id);
    const result = seat(guests, run.capacity ?? 0);
    const report = formatReport(guests, result);
    for (const g of guests) {
      const d = result.decisions.get(g.id)!;
      if (g.final_status !== d.status || g.final_seats !== d.seats) await store.updateGuest(g.id, { final_status: d.status, final_seats: d.seats });
    }
    await store.updateRun(run.id, { status: "closing", report_text: report });
    run = { ...run, status: "closing", report_text: report };
    await store.log({
      run_id: run.id,
      guest_id: null,
      type: "window_closed",
      detail: `RSVPs closed. Headcount ${result.total} of ${run.capacity} seats; ${[...result.decisions.values()].filter((d) => d.status === "WAITLISTED").length} waitlisted; ${result.escalate.length} silent VIP(s).`,
    });
  }
  const guests = await store.getGuests(run.id);
  // Safety net: never send close-time emails from a guest list that doesn't show the seating yet.
  if (guests.some((g) => !g.final_status)) {
    await store.log({ run_id: run.id, guest_id: null, type: "close_retry", detail: "Seating not visible yet; finishing the close on the next tick." });
    return;
  }
  // 1. Escalations first: one separate email per silent VIP.
  for (const g of guests.filter((x) => x.vip && x.final_status === "NO_REPLY")) {
    if (!budgetLeft(ctx)) return;
    await sendOnce(deps, ctx, { run, aboutGuestId: g.guest_id, kind: "escalation", dedupeKey: `escalation:${g.guest_id}`, to: run.host_email!, content: E.escalation(run, g) });
  }
  // 2. The final report.
  if (!budgetLeft(ctx)) return;
  await sendOnce(deps, ctx, { run, kind: "final", dedupeKey: "final", to: run.host_email!, content: E.finalReport(run, run.report_text!) });
  // 3. Seat confirmations and waitlist notices.
  const toNotify = guests.filter((g) => g.final_status === "ATTENDING" || g.final_status === "WAITLISTED");
  await inParallel(
    toNotify,
    config.SEND_CONCURRENCY,
    async (g) => {
      if (!budgetLeft(ctx)) return;
      if (g.final_status === "ATTENDING")
        await sendOnce(deps, ctx, { run, guest: g, kind: "confirm", dedupeKey: `confirm:${g.guest_id}`, to: g.email, content: E.confirm(run, g, g.final_seats ?? 1) });
      else await sendOnce(deps, ctx, { run, guest: g, kind: "waitlist", dedupeKey: `waitlist:${g.guest_id}`, to: g.email, content: E.waitlist(run, g) });
    },
    ctx,
  );
  // Closed only when every close-time email has been handled (sent, skipped, blocked or failed after retries).
  const done = new Set((await store.getMessages(run.id)).map((m) => m.dedupe_key));
  const needed = [
    "final",
    ...guests.filter((x) => x.vip && x.final_status === "NO_REPLY").map((x) => `escalation:${x.guest_id}`),
    ...toNotify.filter((g) => canEmailGuest(g)).map((g) => `${g.final_status === "ATTENDING" ? "confirm" : "waitlist"}:${g.guest_id}`),
  ];
  if (!needed.every((k) => done.has(k))) return;
  await store.updateRun(run.id, { status: "closed", closed_at: deps.now().toISOString() });
  if (ctx) ctx.out.closed.push(run.event_id);
  await store.log({ run_id: run.id, guest_id: null, type: "closed", detail: "Final headcount sent to the host. Confirmations and waitlist notices sent. The caterer was not contacted." });
}
