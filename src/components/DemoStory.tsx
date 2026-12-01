import type { ReactNode } from "react";
import { AutoScroll } from "@/components/client";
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
  return `${bits.join(" · ")} (read by ${p.source === "llm" ? "Gemini" : "the rule-based fallback"})`;
}

/** The demo told as a story, built only from what really happened (messages and log). */
export function buildStory(v: RunView): Step[] {
  const { run } = v;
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
      title: `The desk invites all ${v.guests.length} guests`,
      body: (
        <>
          <div className="bubble desk">{deskText(invites[0])}</div>
          <div className="tiny sub">Every email greets the guest by name and starts with the event ID. (This demo records the emails instead of sending them.)</div>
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
          {p ? <span className="understood">understood: {understood(p)}</span> : null}
          {after}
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
