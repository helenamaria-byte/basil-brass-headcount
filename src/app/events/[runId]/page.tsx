import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh, CopyButton, Countdown } from "@/components/client";
import { SetupNeeded, StatusPill, Vip } from "@/components/ui";
import { reminderDueTimes } from "@/lib/engine";
import { getStore, kickTick, setupStatus } from "@/lib/runtime";
import { fmtDateTimeIST, fmtTimeIST } from "@/lib/time";
import type { Classification, LogEntry, Message } from "@/lib/types";
import { loadRunView, type GuestRow, type RunView } from "@/lib/views";

export const dynamic = "force-dynamic";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default async function EventPage({ params }: { params: Promise<{ runId: string }> }) {
  if (!setupStatus().db) return <SetupNeeded />;
  const { runId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(runId)) notFound();
  const v = await loadRunView(getStore(), runId);
  if (!v) notFound();
  kickTick();
  const { run } = v;
  const live = run.status === "active" || run.status === "closing";
  const done = run.status === "closed" || run.status === "closing";

  return (
    <div className="col">
      {live ? <AutoRefresh seconds={10} /> : null}
      <div>
        <Link href="/" className="back">
          ← All events
        </Link>
        <div className="mono brass small">{run.event_id}</div>
        <h1 className="display" style={{ fontSize: "clamp(30px, 5vw, 46px)", margin: "2px 0 0" }}>
          {run.status === "rejected" ? run.file_name ?? run.event_name : run.event_name}
        </h1>
      </div>

      {run.status === "rejected" ? <Blocked v={v} /> : done ? <Result v={v} /> : <Now v={v} />}
      {run.status !== "rejected" ? (
        <>
          <NeedsYou v={v} />
          <Guests v={v} />
          <Details v={v} />
        </>
      ) : null}
    </div>
  );
}

/* ---------- the headline: one sentence, one big number ---------- */

function Now({ v }: { v: RunView }) {
  const { run, counts: c } = v;
  if (run.status === "superseded")
    return (
      <div className="hero">
        <p className="lead">A newer upload of {run.event_id} replaced this one, so it stopped emailing. Replies now go to the newest upload.</p>
      </div>
    );
  const seats = Math.min(c.seatsCommitted, run.capacity ?? 0);
  const yet = v.guests.filter((g) => g.state === "pending").length;
  const reminder = reminderDueTimes(run).find((d) => d > new Date());
  const notInvited = v.guests.filter((g) => !g.invited).length;
  return (
    <div className="hero">
      <div className="hero-num">
        {seats}
        <span className="hero-of"> of {run.capacity} seats taken</span>
      </div>
      <p className="lead">
        {notInvited > 0
          ? `Sending invitations: ${notInvited} to go. `
          : yet > 0
            ? `${plural(yet, "guest hasn't", "guests haven't")} replied${reminder ? `; we'll remind them at ${fmtTimeIST(reminder)}` : ""}. `
            : "Everyone has replied. "}
        RSVPs close at {fmtTimeIST(run.closes_at)}, in <Countdown to={run.closes_at!} done="a moment" />. Then you get the final number by email.
      </p>
      <p className="sub small" style={{ margin: 0 }}>
        {c.attending} coming · {c.declined} not coming · {c.clarifying} being asked to confirm · {yet} yet to reply
      </p>
    </div>
  );
}

function Result({ v }: { v: RunView }) {
  const { run, counts: c } = v;
  if (run.status === "closing")
    return (
      <div className="hero">
        <p className="lead">RSVPs have closed. Seating guests and sending your final headcount…</p>
      </div>
    );
  const report = run.report_text ?? "";
  const total = Number(/Total headcount: (\d+)/.exec(report)?.[1] ?? c.seatsCommitted);
  const diet = (report.split("Dietary requirements:\n")[1] ?? "None").split("\n").join(" · ");
  const caterer = `${run.event_name} (${run.event_id})\nFinal headcount: ${total}\nDietary: ${diet}`;
  return (
    <div className="hero">
      <div className="hero-num">
        {total}
        <span className="hero-of"> attending (of {run.capacity} seats)</span>
      </div>
      <p className="lead">Dietary: {diet}</p>
      <p className="sub small">
        Final headcount emailed to {run.host_email} at {fmtTimeIST(run.closed_at)}. Check it, then pass it on: we never contact the caterer.
      </p>
      <div className="row">
        <CopyButton text={caterer} label="Copy for caterer" className="btn brass" />
        <a className="btn ghost" href={`/api/events/${run.id}/csv`}>
          Download CSV
        </a>
      </div>
    </div>
  );
}

function Blocked({ v }: { v: RunView }) {
  const { run } = v;
  return (
    <div className="hero bad">
      <p className="lead" style={{ marginTop: 0 }}>
        <b>✋ Nothing was sent.</b> Fix {run.errors?.length === 1 ? "this" : `these ${run.errors?.length ?? 0} things`} and upload the file again:
      </p>
      <ul className="fixes">
        {(run.errors ?? []).map((e, i) => (
          <li key={i}>
            {e.message}
            {e.fix ? <span className="sub"> {e.fix}</span> : null}
          </li>
        ))}
      </ul>
      <p className="sub small">
        {run.host_email ? `We emailed this list to ${run.host_email} too.` : "There was no valid host email in the file, so this list is shown here only."}
      </p>
      <Link className="btn brass" href="/#upload">
        Upload a fixed file
      </Link>
    </div>
  );
}

/* ---------- only what needs the host ---------- */

function NeedsYou({ v }: { v: RunView }) {
  const { run } = v;
  const items: string[] = [];
  const done = run.status === "closed" || run.status === "closing";
  for (const g of v.guests) {
    const who = `${g.name || g.guest_id}${g.vip ? " (VIP)" : ""}`;
    if (!done && g.vip && (g.state === "pending" || g.state === "clarifying"))
      items.push(`${who} hasn't ${g.state === "clarifying" ? "confirmed" : "replied"}. If that doesn't change, you'll get an alert at ${fmtTimeIST(run.closes_at)}.`);
    if (done && g.vip && g.label === "No reply") items.push(`${who} never replied, so they aren't counted. We emailed you an escalation: it's your call.`);
    if (g.bounced) items.push(`Email to ${who} bounced (${g.email}). Check the address.`);
  }
  const over = Math.max(0, v.counts.seatsCommitted - (run.capacity ?? 0));
  if (!done && over > 0)
    items.push(`${plural(over, "more seat")} requested than you have. At close, VIPs get seats first, then guests in the order they replied; the rest are told they're on the waitlist.`);
  const waitlisted = v.guests.filter((g) => g.label === "Waitlisted");
  if (done && waitlisted.length)
    items.push(`${plural(waitlisted.length, "guest")} didn't fit and ${waitlisted.length === 1 ? "was" : "were"} told they're on the waitlist: ${waitlisted.map((g) => g.name || g.guest_id).join(", ")}.`);
  if (items.length === 0) return null;
  return (
    <section>
      <h2 className="section-title">Needs you</h2>
      <ul className="needs">
        {items.map((t, i) => (
          <li key={i} className="brass">
            {t}
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- guests: what they said, what we did ---------- */

function whatWeDid(g: GuestRow, closed: boolean): string {
  if (g.undeliverable) return "Not emailed: this is a test address that can't receive mail.";
  if (g.bounced) return "Their email bounced, so we stopped.";
  switch (g.label) {
    case "Attending":
      return closed ? `Confirmed ${plural(g.seats, "seat")}${g.diet ? `, ${g.diet}` : ""}.` : `Noted ${plural(g.seats, "seat")}${g.diet ? `, ${g.diet}` : ""}. We'll confirm at close.`;
    case "Waitlisted":
      return "Didn't fit, so we told them they're on the waitlist.";
    case "Declined":
      return "Declined. We won't email them again.";
    case "Opted out":
      return "Asked not to be contacted, so we stopped.";
    case "Not counted":
      return "Still unclear after we asked once, so they're not counted.";
    case "Clarifying":
      return "They weren't sure, so we asked them once to confirm.";
    case "No reply":
      return `Never replied${g.reminders ? ` after ${plural(g.reminders, "reminder")}` : ""}${g.vip ? ". You got an alert." : "."}`;
    default:
      return !g.invited ? "Invitation going out now." : g.reminders ? `Invited and reminded ${g.reminders === 1 ? "once" : "twice"}.` : "Invited. Waiting for a reply.";
  }
}

function bubble(m: Message): string {
  if (m.direction === "in") return m.body_text || "(empty reply)";
  return m.body_text
    .split("\n\n")
    .filter((p) => !/^(Hi|Hello)\b[^\n]*,$/.test(p.trim()) && !/^(Warm regards|The Basil & Brass)/.test(p))
    .join("\n\n")
    .slice(0, 500);
}

function Guests({ v }: { v: RunView }) {
  const closed = v.run.status === "closed" || v.run.status === "closing";
  return (
    <section>
      <h2 className="section-title">Guests · {v.guests.length}</h2>
      <p className="sub tiny" style={{ marginTop: -6 }}>
        Tap a guest to see the emails.
      </p>
      <div className="glist">
        {v.guests.map((g) => {
          const thread = v.messages.filter((m) => m.guest_id === g.guest_id && (m.direction === "in" || m.to_email === g.email));
          return (
            <details key={g.id} className="grow">
              <summary>
                <span className="g-who">
                  <b>{g.name || g.guest_id}</b> {g.vip ? <Vip /> : null}
                  <span className="mono tiny sub"> {g.guest_id}</span>
                </span>
                <StatusPill label={g.label} />
                <span className="g-said">{g.words ? `“${g.words.slice(0, 120)}”` : <span className="sub">No reply yet</span>}</span>
                <span className="g-did sub small">{whatWeDid(g, closed)}</span>
              </summary>
              <div className="thread">
                {thread.length === 0 ? <p className="sub small">No emails yet.</p> : null}
                {thread.map((m) => {
                  const p = m.parsed as (Classification & { late?: boolean }) | null;
                  return (
                    <div key={m.id} className="thread">
                      <div className={`meta ${m.direction === "out" ? "right" : ""}`}>
                        {m.direction === "out" ? "The desk" : g.name || g.guest_id} · {fmtTimeIST(m.sent_at ?? m.created_at)}
                        {m.direction === "out" && m.status !== "sent" ? ` · ${m.status}` : ""}
                      </div>
                      <div className={`bubble ${m.direction === "out" ? "desk" : "guest"}`}>{bubble(m)}</div>
                      {m.direction === "in" && p?.late ? <span className="understood late">arrived after close · not counted</span> : null}
                      {m.direction === "in" && p?.intent ? (
                        <span className="understood">
                          understood: {p.auto_reply ? "auto-reply, ignored" : p.intent === "yes" ? `coming · ${plural(1 + (p.plus_ones ?? 0), "seat")}` : p.intent === "no" ? "not coming" : p.intent}
                          {p.dietary?.length ? ` · ${p.dietary.map((d) => `${d.count} ${d.category}`).join(", ")}` : ""}
                          {p.opt_out ? " · stop emailing" : ""}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </details>
          );
        })}
      </div>
    </section>
  );
}

/* ---------- everything else, folded away ---------- */

function Details({ v }: { v: RunView }) {
  const { run } = v;
  return (
    <details className="more">
      <summary>Details: timeline, seat plan, settings{run.report_text ? ", the email we sent you" : ""}</summary>
      <div className="stack" style={{ marginTop: 16 }}>
        {run.report_text ? (
          <div>
            <div className="eyebrow">The email we sent you · [{run.event_id}] Final headcount</div>
            <pre className="report" style={{ marginTop: 8 }}>{run.report_text}</pre>
            <a className="small brass" href={`/api/events/${run.id}/report`}>
              Raw text
            </a>
          </div>
        ) : null}
        <div>
          <div className="eyebrow">Settings</div>
          <p className="small" style={{ margin: "6px 0 0" }}>
            {run.capacity} seats · reminders every {run.gap_min} min (at most 2) · RSVP window {run.window_min} min · started {fmtDateTimeIST(run.started_at)} · report to {run.host_email}
          </p>
          {run.warnings?.length ? (
            <ul className="small sub" style={{ margin: "6px 0 0", paddingLeft: 18 }}>
              {run.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          ) : null}
        </div>
        <SeatPlan v={v} />
        <Timeline logs={v.logs} />
      </div>
    </details>
  );
}

function SeatPlan({ v }: { v: RunView }) {
  const cap = v.run.capacity ?? 0;
  if (cap > 400) return null;
  const cells: string[] = [];
  for (const g of [...v.guests.filter((x) => x.label === "Attending")].sort((a, b) => Number(b.vip) - Number(a.vip))) {
    cells.push(g.vip ? "vip" : "guest");
    for (let i = 1; i < g.seats; i++) cells.push("plus");
  }
  const shown = cells.slice(0, cap);
  return (
    <div>
      <div className="eyebrow">Seat plan · {shown.length} of {cap}</div>
      <div className="seats" style={{ marginTop: 8 }}>
        {shown.map((c, i) => (
          <span key={i} className={`seat ${c}`} />
        ))}
        {Array.from({ length: Math.max(0, cap - shown.length) }, (_, i) => (
          <span key={`f${i}`} className="seat" />
        ))}
      </div>
      <div className="key">
        <span style={{ ["--k" as string]: "var(--brass)" }}>VIP</span>
        <span style={{ ["--k" as string]: "var(--green)" }}>Guest</span>
        <span style={{ ["--k" as string]: "#3d7a57" }}>Plus-one</span>
        <span style={{ ["--k" as string]: "transparent" }}>Free</span>
      </div>
    </div>
  );
}

function Timeline({ logs }: { logs: LogEntry[] }) {
  return (
    <div>
      <div className="eyebrow">Timeline</div>
      <ul className="feed" style={{ marginTop: 8, maxHeight: 420, overflowY: "auto" }}>
        {logs.slice(0, 60).map((l) => (
          <li key={l.id}>
            <span className={`d ${/reply|ack|confirm/.test(l.type) ? "g" : /clarify|unclear/.test(l.type) ? "b" : /fail|bounce|late|reject/.test(l.type) ? "c" : /escalation|final|closed|waitlist/.test(l.type) ? "y" : ""}`} />
            <span className="small">
              {l.detail}
              <div className="sub tiny">{fmtTimeIST(l.at)}</div>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
