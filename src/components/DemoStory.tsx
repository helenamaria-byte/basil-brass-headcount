import type { ReactNode } from "react";
import { AutoScroll } from "@/components/client";
import { StatusPill } from "@/components/ui";
import { fmtTimeIST } from "@/lib/time";
import type { Classification, Message } from "@/lib/types";
import type { RunView } from "@/lib/views";

type Step = { at: number; rank: number; icon: string; title: string; body?: ReactNode };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function deskText(m: Message): string {
  return m.body_text
    .split("\n\n")
    .filter((p) => !/^(Hi|Hello)\b[^\n]*,$/.test(p.trim()) && !/^(Warm regards|The Basil & Brass)/.test(p))
    .join("\n\n")
    .slice(0, 420);
}

function offset(startMs: number, atMs: number): string {
  const s = Math.max(0, Math.round((atMs - startMs) / 1000));
  return `+${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function understood(p: Classification | null): string {
  if (!p) return "";
  if (p.auto_reply) return "an out-of-office, not an answer";
  const bits = [p.intent === "yes" ? `coming · ${plural(1 + (p.plus_ones ?? 0), "seat")}` : p.intent === "no" ? "not coming" : p.intent === "maybe" ? "not sure yet" : "unclear"];
  if (p.dietary?.length) bits.push(p.dietary.map((d) => `${d.count} ${d.category}`).join(", "));
  if (p.opt_out) bits.push("asked to stop emails");
  return `${bits.join(" · ")} (read by ${p.source === "llm" ? "Gemini" : p.source === "form" ? "the RSVP form" : "the rule-based fallback"})`;
}

/** a***@gmail.com: the page is public, so never show a full inbox address. */
export function mask(email: string): string {
  const [l, d] = email.split("@");
  return `${l.slice(0, 1)}•••${l.length > 3 ? l.slice(-1) : ""}@${d}`;
}

/** The demo told as a story, built only from what really happened (messages and log). */
export function buildStory(v: RunView): Step[] {
  const { run } = v;
  const real = v.guests.some((g) => !g.undeliverable);
  const startMs = new Date(run.started_at!).getTime();
  const name = (gid: string | null) => v.guests.find((g) => g.guest_id === gid)?.name || gid || "a guest";
  const ts = (m: Message) => new Date(m.created_at).getTime();
  const outs = v.messages.filter((m) => m.direction === "out");
  const steps: Step[] = [];

  steps.push({
    at: startMs,
    rank: 0,
    icon: "📥",
    title: "You drop in the guest list",
    body: `Checked in a blink: ${plural(v.guests.length, "guest")}, ${run.capacity} seats, nothing wrong. There's no Send button: it starts by itself.`,
  });

  const invites = outs.filter((m) => m.kind === "invite");
  if (invites.length) {
    steps.push({
      at: Math.min(...invites.map(ts)),
      rank: 1,
      icon: "✉️",
      title: real ? `The desk emails all ${v.guests.length} guests, for real` : `The desk invites all ${v.guests.length} guests`,
      body: (
        <>
          <div className="bubble desk">{deskText(invites[0])}</div>
          <div className="tiny sub">
            {real
              ? `Sent through Gmail to ${v.guests.map((g) => mask(g.email)).join(", ")}. Every email greets the guest by name and starts with the event ID.`
              : "Every email greets the guest by name and starts with the event ID. (This demo records the emails instead of sending them.)"}
          </div>
        </>
      ),
    });
  }

  for (const m of v.messages.filter((x) => x.direction === "in").sort((a, b) => ts(a) - ts(b))) {
    const p = m.parsed as (Classification & { late?: boolean }) | null;
    const gname = name(m.guest_id);
    const answer = outs.find((o) => o.guest_id === m.guest_id && ["ack", "clarify", "unclear_note"].includes(o.kind) && ts(o) >= ts(m));
    let after: ReactNode;
    if (answer) {
      after = (
        <>
          <div className="meta right">
            The desk answers · {answer.kind === "clarify" ? "asks once to confirm" : answer.kind === "ack" ? "confirms what it understood" : "says they're not counted"}
          </div>
          <div className="bubble desk">{deskText(answer)}</div>
        </>
      );
    } else if (p?.auto_reply) {
      after = <div className="tiny sub">Out-of-office isn't an answer, so the desk ignores it and keeps the reminders going.</div>;
    } else if (p?.intent === "no" || p?.opt_out) {
      after = <div className="tiny sub">No reply: the desk never emails a guest who has declined or asked to stop.</div>;
    }
    steps.push({
      at: ts(m),
      rank: 2,
      icon: p?.intent === "yes" ? "✅" : p?.intent === "no" || p?.opt_out ? "🚫" : p?.auto_reply ? "💤" : "❓",
      title: `${gname} replies`,
      body: (
        <>
          <div className="bubble guest">“{m.body_text || "(empty)"}”</div>
          {real ? <div className="tiny sub">A real email into the desk mailbox, picked up over IMAP (sent from the desk's own mailbox as a stand-in for {gname}).</div> : null}
          {p ? <span className="understood">understood: {understood(p)}</span> : null}
          {after}
          {real && answer && answer.status === "sent" ? <div className="tiny green">✓ answer really sent to {mask(answer.to_email ?? "")}</div> : null}
        </>
      ),
    });
  }

  for (const k of ["reminder1", "reminder2"] as const) {
    const rs = outs.filter((m) => m.kind === k);
    if (!rs.length) continue;
    steps.push({
      at: Math.min(...rs.map(ts)),
      rank: 3,
      icon: "⏰",
      title: `Reminder ${k === "reminder1" ? 1 : 2} goes to ${plural(rs.length, "guest")} who haven't replied`,
      body: <div className="tiny sub">{rs.map((m) => name(m.guest_id)).join(", ")}. Never more than two, and never to anyone who answered.</div>,
    });
  }

  const closedLog = v.logs.find((l) => l.type === "window_closed");
  if (closedLog) {
    steps.push({
      at: new Date(closedLog.at).getTime(),
      rank: 4,
      icon: "🔔",
      title: "RSVPs close: time to seat everyone",
      body: <div className="tiny sub">{closedLog.detail} VIPs are seated first, then guests in the order they said yes. Parties are never split and capacity is never exceeded.</div>,
    });
  }
  for (const m of outs.filter((x) => x.kind === "escalation")) {
    steps.push({
      at: ts(m),
      rank: 5,
      icon: "♛",
      title: `Escalation: ${name(m.guest_id)} (VIP) never replied`,
      body: <div className="tiny sub">Not counted. The host gets a separate email straight away, before the final report. It's the host's call.</div>,
    });
  }
  const fin = outs.find((x) => x.kind === "final");
  if (fin && run.report_text) {
    steps.push({
      at: ts(fin),
      rank: 6,
      icon: "📊",
      title: "The host gets the final headcount",
      body: (
        <>
          <pre className="report">{run.report_text}</pre>
          <div className="tiny sub">One line per guest, the total, and the dietary counts. The caterer is never contacted: the host checks the number and passes it on.</div>
        </>
      ),
    });
  }
  const conf = outs.filter((x) => x.kind === "confirm");
  const wait = outs.filter((x) => x.kind === "waitlist");
  if (conf.length || wait.length) {
    steps.push({
      at: Math.max(...[...conf, ...wait].map(ts)),
      rank: 7,
      icon: "🪑",
      title: `${plural(conf.length, "seat confirmation")} and ${plural(wait.length, "waitlist notice")} go out`,
      body: (
        <div className="tiny sub">
          Confirmed: {conf.map((m) => name(m.guest_id)).join(", ") || "none"}
          {wait.length ? ` · Waitlisted, and told clearly: ${wait.map((m) => name(m.guest_id)).join(", ")}` : ""}
        </div>
      ),
    });
  }
  return steps.sort((a, b) => a.at - b.at || a.rank - b.rank);
}

/** Three guests, live: status, and the last thing the desk did for each. Plus real-email counters. */
export function DemoTracker({ v }: { v: RunView }) {
  const real = v.guests.some((g) => !g.undeliverable);
  const sent = v.messages.filter((m) => m.direction === "out" && m.status === "sent").length;
  const recv = v.messages.filter((m) => m.direction === "in").length;
  return (
    <section aria-label="Live tracking" className="tracker">
      <div className="tracker-counts">
        <div>
          <div className="t-num">{real ? sent : 0}</div>
          <div className="tiny sub">real emails sent</div>
        </div>
        <div>
          <div className="t-num">{recv}</div>
          <div className="tiny sub">replies received</div>
        </div>
        <div>
          <div className="t-num">{v.counts.attending}</div>
          <div className="tiny sub">coming</div>
        </div>
        <div>
          <div className="t-num">{Math.min(v.counts.seatsCommitted, v.run.capacity ?? 0)}/{v.run.capacity}</div>
          <div className="tiny sub">seats</div>
        </div>
      </div>
      <div className="tracker-guests">
        {v.guests.map((g) => (
          <div key={g.id} className="tracker-guest">
            <div className="row between">
              <b>
                {g.name} {g.vip ? <span className="vip">♛ VIP</span> : null}
              </b>
              <StatusPill label={g.label} />
            </div>
            <div className="tiny sub" style={{ marginTop: 4 }}>
              {g.words ? `“${g.words.slice(0, 60)}”` : "no reply yet"}
            </div>
            <div className="tiny" style={{ color: "var(--ink-2)" }}>
              Last: {g.ourReply}
              {g.reminders ? ` · ${g.reminders} reminder${g.reminders === 1 ? "" : "s"}` : ""}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function DemoStory({ v }: { v: RunView }) {
  const steps = buildStory(v);
  const startMs = new Date(v.run.started_at!).getTime();
  const running = v.run.status === "active" || v.run.status === "closing";
  return (
    <section aria-label="What the desk did">
      <h2 className="section-title">What's happening, step by step</h2>
      <ol className="story">
        {steps.map((s, i) => (
          <li key={i} className="story-step">
            <span className="story-icon" aria-hidden="true">
              {s.icon}
            </span>
            <div style={{ minWidth: 0 }}>
              <div className="story-head">
                <b>{s.title}</b>
                <span className="mono tiny sub">
                  {offset(startMs, s.at)} · {fmtTimeIST(new Date(s.at))}
                </span>
              </div>
              <div className="thread" style={{ marginTop: 6 }}>
                {s.body}
              </div>
            </div>
          </li>
        ))}
      </ol>
      {running ? (
        <div className="story-wait">
          <span className="dot-live" /> Waiting for the next thing to happen…
        </div>
      ) : null}
      <AutoScroll count={steps.length} enabled={running} />
    </section>
  );
}
