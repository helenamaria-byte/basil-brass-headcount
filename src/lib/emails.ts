import { createHmac } from "node:crypto";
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

/* ---------- Branded card layout with tap-to-reply buttons ---------- */

let DESK = "";
/** The desk mailbox the reply buttons write to. Set once per tick; without it the buttons are left out. */
export function setDeskAddress(a: string) {
  DESK = (a || "").trim().toLowerCase();
}

const C = { green: "#2f5d3a", brass: "#8a6414", ink: "#1d2a22", muted: "#5b6659", cream: "#f6f1e8", line: "#e8e1d0", sage: "#eef2ea", chip: "#cdd8c8" };
const SANS = "Inter,'Segoe UI',Helvetica,Arial,sans-serif";
const SERIF = "'Noto Serif',Georgia,'Times New Roman',serif";

/** A guest's personal RSVP link: signed, so it can't be guessed or used for anyone else. */
export function rsvpToken(guestId: string): string {
  const secret = process.env.ADMIN_SECRET || process.env.CRON_SECRET || "";
  return secret ? createHmac("sha256", secret).update(`rsvp:${guestId}`).digest("hex").slice(0, 32) : "";
}
export function rsvpUrl(guestId: string, answer?: "yes" | "no"): string | null {
  const base = (process.env.APP_URL || "").replace(/\/$/, "");
  const t = rsvpToken(guestId);
  if (!base || !t || !guestId) return null;
  return `${base}/rsvp/${guestId}?t=${t}${answer ? `&a=${answer}` : ""}`;
}

function replyLink(subject: string, body: string): string {
  return `mailto:${DESK}?subject=${encodeURIComponent(`Re: ${subject}`)}&body=${encodeURIComponent(body)}`;
}
function button(href: string, label: string, primary: boolean): string {
  const look = primary ? `background:${C.green};color:#ffffff;border:1px solid ${C.green}` : `background:#ffffff;color:${C.ink};border:1px solid ${C.line}`;
  return `<a href="${href}" style="display:inline-block;width:47%;box-sizing:border-box;text-align:center;padding:14px 8px;border-radius:10px;font-weight:600;font-size:15px;line-height:1.25;text-decoration:none;margin:0 2% 8px 0;${look}">${label}</a>`;
}
function chip(href: string, label: string): string {
  return `<a href="${href}" style="display:inline-block;padding:7px 13px;margin:0 6px 8px 0;border:1px solid ${C.chip};border-radius:999px;background:#ffffff;color:${C.ink};font-size:14px;text-decoration:none">${label}</a>`;
}

const DIET = ["Vegetarian", "Vegan", "Jain", "Gluten-free", "Nut allergy", "Dairy-free", "Halal", "Other"];

interface CardOpts {
  label: string; // "Invitation", "Reminder 2 of 2"
  title: string;
  run: Run;
  guest: Pick<Guest, "name"> & { id?: string };
  paragraphs: string[];
  question?: string;
  /** Show the tap-to-reply buttons (yes / no, companions, dietary). */
  actions?: boolean;
  subject: string;
}

function card(o: CardOpts): string {
  const name = (o.guest.name || "").trim();
  const rows: [string, string][] = [
    ["Replies close", `${fmtDateTimeIST(o.run.closes_at)}`],
    ["Reference", o.run.event_id],
  ];
  const table = rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:12px 0;border-top:1px solid ${C.line};font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:${C.muted};width:38%;vertical-align:top">${esc(k)}</td><td style="padding:12px 0;border-top:1px solid ${C.line};font-size:15px;font-weight:600;color:${C.ink}">${esc(v)}</td></tr>`,
    )
    .join("");
  const paras = o.paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.55;color:${C.ink}">${esc(p)}</p>`).join("");
  const can = o.actions && DESK;
  const yes = "Yes, I'll be there. Just me, no dietary requirements.";
  // Preferred: both buttons open one RSVP page where everything is chosen together and sent with one tap.
  const yesUrl = o.actions && o.guest.id ? rsvpUrl(o.guest.id, "yes") : null;
  const noUrl = o.actions && o.guest.id ? rsvpUrl(o.guest.id, "no") : null;
  const formButtons =
    yesUrl && noUrl
      ? `<p style="margin:18px 0 10px;font-size:17px;font-weight:700;color:${C.ink}">${esc(o.question ?? "Will you be joining us?")}</p>
       <div>${button(yesUrl, "Yes, I'll be there", true)}${button(noUrl, "Sorry, I can't make it", false)}</div>
       <div style="background:${C.sage};border:1px solid ${C.chip};border-radius:12px;padding:14px 16px;margin:10px 0 16px;font-size:15px;color:${C.ink}">
         <b>Bringing someone, or any dietary requirements?</b> Tap an answer above. You'll choose everything together on one page (yes or no, how many guests, dietary needs) and send it once. Nothing is sent until you press <b>Send my answer</b>.
       </div>`
      : "";
  const buttons = formButtons
    ? formButtons
    : can
    ? `<p style="margin:18px 0 10px;font-size:17px;font-weight:700;color:${C.ink}">${esc(o.question ?? "Will you be joining us?")}</p>
       <div>${button(replyLink(o.subject, yes), "Yes, I'll be there", true)}${button(replyLink(o.subject, "Sorry, I can't make it."), "Sorry, I can't make it", false)}</div>
       <div style="background:${C.sage};border:1px solid ${C.chip};border-radius:12px;padding:16px 16px 8px;margin:10px 0 16px">
         <div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;font-weight:700;color:${C.green};margin-bottom:10px">Also tell us (tap one; it opens a reply you can edit)</div>
         <p style="margin:0 0 8px;font-size:15px;color:${C.ink}"><b>Is anyone coming with you?</b> How many are you bringing?</p>
         <div style="margin-bottom:6px">${[
           ["Just me", "Yes, I'll be there. Just me."],
           ["+1", "Yes, I'll be there. I'm bringing 1 guest."],
           ["+2", "Yes, I'll be there. I'm bringing 2 guests."],
           ["+3", "Yes, I'll be there. I'm bringing 3 guests."],
         ]
           .map(([l, b]) => chip(replyLink(o.subject, b), l))
           .join("")}</div>
         <p style="margin:6px 0 8px;font-size:15px;color:${C.ink}"><b>Any dietary requirements</b> for anyone in your party?</p>
         <div>${DIET.map((d) => chip(replyLink(o.subject, `Yes, I'll be there. Dietary requirement: ${d}.`), d)).join("")}</div>
       </div>`
    : "";
  return `<div style="background:${C.cream};padding:20px 12px;font-family:${SANS}">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid ${C.line};border-left:5px solid ${C.green};border-radius:12px;padding:26px 24px">
    <div style="font-size:12px;letter-spacing:.14em;text-transform:uppercase;font-weight:700;color:${C.brass}">Basil &amp; Brass Events · ${esc(o.label)}</div>
    <h1 style="font-family:${SERIF};font-weight:400;font-size:34px;line-height:1.15;color:${C.green};margin:10px 0 18px">${esc(o.title)}</h1>
    <table role="presentation" width="100%" style="border-collapse:collapse;margin-bottom:18px">${table}<tr><td colspan="2" style="border-top:1px solid ${C.line};height:1px;line-height:1px;font-size:1px">&nbsp;</td></tr></table>
    <p style="margin:0 0 14px;font-size:16px;color:${C.ink}">${name ? `Dear ${esc(name)},` : "Hello,"}</p>
    ${paras}${buttons}
    <p style="margin:12px 0 0;padding-top:14px;border-top:1px solid ${C.line};font-size:14px;color:${C.muted}">A single line in reply is more than enough. You can also just reply in your own words.</p>
    <p style="margin:18px 0 0;font-family:${SERIF};font-size:16px;color:${C.green}">With warm regards,<br><b>Basil &amp; Brass Events</b></p>
  </div>
</div>`;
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

/** Same plain-text email as before; the HTML part becomes the branded card. */
function withCard(c: EmailContent, o: CardOpts): EmailContent {
  return { ...c, html: card(o) };
}

export function invite(run: Run, g: Guest): EmailContent {
  const base = mk(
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
  return withCard(base, {
    label: "Invitation",
    title: run.event_name || run.event_id,
    run,
    guest: g,
    paragraphs: [`You're invited to ${run.event_name || run.event_id}, hosted by Basil & Brass. We'd love to have you.`],
    actions: true,
    subject: base.subject,
  });
}

export function reminder(run: Run, g: Guest, k: number): EmailContent {
  const base = mk(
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
  return withCard(base, {
    label: `Reminder ${k} of 2`,
    title: run.event_name || run.event_id,
    run,
    guest: g,
    paragraphs:
      k === 2
        ? ["We have written to you twice already and we don't have your answer, so this is the last time we will ask."]
        : [`We haven't heard back from you about ${run.event_name || run.event_id} yet.`],
    actions: true,
    subject: base.subject,
  });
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
  const base = mk(
    inviteSubject(run),
    `${hi(g)}

Thanks for getting back to us. We want to save you a seat if you're coming, so could you reply yes or no, and whether you're bringing anyone?

For example: "Yes, just me" or "Yes, with my husband" or "No, sorry".

RSVPs close at ${fmtDateTimeIST(run.closes_at)}.

${SIGN}`,
  );
  return withCard(base, {
    label: "One quick question",
    title: run.event_name || run.event_id,
    run,
    guest: g,
    paragraphs: ["Thanks for getting back to us. We want to save you a seat if you're coming, so we just need a clear yes or no."],
    question: "Can you make it?",
    actions: true,
    subject: base.subject,
  });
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
