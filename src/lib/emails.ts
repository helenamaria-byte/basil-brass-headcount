import type { DietaryItem, Guest, Run, ValidationIssue } from "./types";
import { fmtDateTimeIST, fmtTimeIST } from "./time";

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

const SIGN = "Warm regards,\nThe Basil & Brass RSVP Desk";

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function toHtml(text: string, pre = false): string {
  const body = pre
    ? `<pre style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:14px;line-height:1.5;margin:0;white-space:pre-wrap">${esc(text)}</pre>`
    : esc(text)
        .split("\n\n")
        .map((p) => `<p style="margin:0 0 14px">${p.replace(/\n/g, "<br>")}</p>`)
        .join("");
  return `<div style="font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;color:#1d2a22;max-width:560px">${body}</div>`;
}

function mk(subject: string, text: string, pre = false): EmailContent {
  return { subject, text, html: toHtml(text, pre) };
}

export const DEMO_EVENT_ID = "SAMPLE";
const DEMO_NOTE = "DEMO: this email comes from the built-in demo of the Basil & Brass RSVP Desk. No real event is being planned. You can ignore it; there is nothing to reply to.";

/** Every email of the built-in demo says so, at the top, so nobody mistakes it for a real invitation. */
export function demoMarked(c: EmailContent): EmailContent {
  const html = `<div style="font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;font-size:13px;color:#7a4b00;background:#fff4dd;border:1px solid #e0b867;border-radius:8px;padding:10px 12px;margin:0 0 14px;max-width:560px"><b>DEMO</b>: this email comes from the built-in demo of the Basil &amp; Brass RSVP Desk. No real event is being planned. You can ignore it; there is nothing to reply to.</div>${c.html}`;
  return { subject: c.subject, text: `${DEMO_NOTE}\n\n${c.text}`, html };
}

export function tag(eventId: string | null | undefined): string {
  return `[${eventId && eventId.trim() ? eventId.trim() : "NO-EVENT-ID"}]`;
}

function hi(g: Pick<Guest, "name">): string {
  const first = (g.name || "").trim();
  return first ? `Hi ${first},` : "Hello,";
}

export function inviteSubject(run: Pick<Run, "event_id" | "event_name">): string {
  return `${tag(run.event_id)} You're invited: ${run.event_name || run.event_id}`;
}

export function dietText(d: DietaryItem[]): string {
  if (!d || d.length === 0) return "";
  return d.map((x) => `${x.count} ${x.category}`).join(", ");
}

export function invite(run: Run, g: Guest): EmailContent {
  return mk(
    inviteSubject(run),
    `${hi(g)}

You're invited to ${run.event_name || run.event_id}, hosted by Basil & Brass. We'd love to have you.

Please reply to this email and tell us:
1. Are you coming?
2. Are you bringing anyone? If so, how many?
3. Any dietary requirements? (for example vegetarian, vegan, Jain, gluten-free, allergies)

Just reply in your own words, for example: "Yes, bringing my wife, both vegetarian."

RSVPs close at ${fmtDateTimeIST(run.closes_at)}.

${SIGN}`,
  );
}

export function reminder(run: Run, g: Guest, k: number): EmailContent {
  return mk(
    inviteSubject(run),
    `${hi(g)}

A friendly ${k === 2 ? "last " : ""}reminder: we haven't heard back from you about ${run.event_name || run.event_id}.

Could you reply and let us know:
1. Are you coming?
2. Are you bringing anyone?
3. Any dietary requirements?

Just reply in your own words. RSVPs close at ${fmtDateTimeIST(run.closes_at)}.

${SIGN}`,
  );
}

export function ack(run: Run, g: Guest): EmailContent {
  const seats = 1 + (g.plus_ones || 0);
  const diet = dietText(g.dietary);
  return mk(
    inviteSubject(run),
    `Thanks ${g.name?.trim() || "for your reply"}! Noted: ${seats} seat${seats === 1 ? "" : "s"}${diet ? `, ${diet}` : ""}. We'll confirm your seat when RSVPs close at ${fmtTimeIST(run.closes_at)} IST.

If anything changes, just reply to this email before then.

${SIGN}`,
  );
}

export function clarify(run: Run, g: Guest): EmailContent {
  return mk(
    inviteSubject(run),
    `${hi(g)}

Thanks for getting back to us. We want to save you a seat if you're coming, so could you reply yes or no, and whether you're bringing anyone?

For example: "Yes, just me" or "Yes, with my husband" or "No, sorry".

RSVPs close at ${fmtDateTimeIST(run.closes_at)}.

${SIGN}`,
  );
}

export function unclearNote(run: Run, g: Guest): EmailContent {
  return mk(
    inviteSubject(run),
    `${hi(g)}

Thanks for your reply. We still couldn't tell whether you're coming, so for now you are not counted in the headcount for ${run.event_name || run.event_id}.

If you'd like to attend, reply "yes" (and tell us if you're bringing anyone) before RSVPs close at ${fmtDateTimeIST(run.closes_at)}.

${SIGN}`,
  );
}

export function confirm(run: Run, g: Guest, seats: number): EmailContent {
  const diet = dietText(g.dietary);
  return mk(
    `${tag(run.event_id)} You're confirmed`,
    `${hi(g)}

You're confirmed for ${run.event_name || run.event_id}: ${seats} seat${seats === 1 ? "" : "s"} reserved${seats > 1 ? ` (you plus ${seats - 1})` : ""}.
${diet ? `Dietary needs noted: ${diet}.\n` : ""}
We look forward to seeing you.

${SIGN}`,
  );
}

export function waitlist(run: Run, g: Guest): EmailContent {
  const seats = 1 + (g.plus_ones || 0);
  return mk(
    `${tag(run.event_id)} You're on the waitlist`,
    `${hi(g)}

Thank you for saying yes to ${run.event_name || run.event_id}. The venue is now full, so you are on the waitlist${seats > 1 ? ` for ${seats} seats` : ""}.

You do NOT have a confirmed seat yet. If a seat opens up, the host will contact you directly.

${SIGN}`,
  );
}

export function escalation(run: Run, g: Guest): EmailContent {
  return mk(
    `${tag(run.event_id)} ESCALATION [${g.guest_id}]`,
    `VIP guest ${g.guest_id}${g.name ? ` (${g.name}, ${g.email})` : ` (${g.email})`} did not give an answer before RSVPs closed for ${run.event_name || run.event_id} at ${fmtDateTimeIST(run.closes_at)}.

They are NOT counted in the final headcount (${g.guest_id} | NO_REPLY | 0).

This is your call: contact them directly if you want to hold seats for them. The desk has stopped emailing them and has not contacted the caterer.

The Basil & Brass RSVP Desk`,
  );
}

export function finalReport(run: Run, reportText: string): EmailContent {
  return mk(`${tag(run.event_id)} Final headcount`, reportText, true);
}

export function fileError(eventId: string | null, fileName: string | null, errors: ValidationIssue[]): EmailContent {
  const list = errors
    .map((e, i) => {
      const where = [e.sheet, e.row ? `row ${e.row}` : null, e.field].filter(Boolean).join(", ");
      return `${i + 1}. [${where}] ${e.message}${e.fix ? `\n   How to fix: ${e.fix}` : ""}`;
    })
    .join("\n");
  return mk(
    `${tag(eventId)} Guest list problem`,
    `Your guest list${fileName ? ` (${fileName})` : ""} was not processed, and nothing was sent to any guest.

Please fix ${errors.length === 1 ? "this problem" : `these ${errors.length} problems`} and upload the file again:

${list}

The Basil & Brass RSVP Desk`,
  );
}
