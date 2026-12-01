import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh, CopyButton, Countdown } from "@/components/client";
import { Problems } from "@/components/Problems";
import { Empty, RunStatusPill, Ring, SetupNeeded, StatusPill, Vip } from "@/components/ui";
import { getStore, kickTick, setupStatus } from "@/lib/runtime";
import { fmtDateTimeIST, fmtTimeIST } from "@/lib/time";
import type { Classification, LogEntry, Message } from "@/lib/types";
import { loadRunView, type GuestRow, type RunView } from "@/lib/views";

export const dynamic = "force-dynamic";

const FILTERS: Record<string, (g: GuestRow) => boolean> = {
  all: () => true,
  attending: (g) => g.label === "Attending",
  awaiting: (g) => g.label === "Awaiting" || g.label === "No reply" || g.label === "Bounced",
  clarifying: (g) => g.label === "Clarifying",
  waitlisted: (g) => g.label === "Waitlisted",
  out: (g) => ["Declined", "Opted out", "Not counted"].includes(g.label),
};

export default async function EventPage({ params, searchParams }: { params: Promise<{ runId: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  if (!setupStatus().db) return <SetupNeeded />;
  const { runId } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(runId)) notFound();
  const v = await loadRunView(getStore(), runId);
  if (!v) notFound();
  kickTick();
  const { run } = v;
  const live = run.status === "active" || run.status === "closing";

  return (
    <>
      {live ? <AutoRefresh seconds={10} /> : null}
      <Link href="/events" className="back">
        ← Events
      </Link>
      <Header v={v} />
      {run.status === "rejected" ? (
        <Rejected v={v} />
      ) : (
        <>
          <Stepper v={v} />
          <div className="spacer" />
          {run.status === "closed" || run.status === "closing" ? <Final v={v} /> : <Live v={v} />}
          <div className="spacer" />
          <div className="grid g-wide">
            <Conversation v={v} guestId={sp.guest} />
            <Activity logs={v.logs} />
          </div>
          <div className="spacer" />
          <GuestTable v={v} filter={sp.filter && FILTERS[sp.filter] ? sp.filter : "all"} />
        </>
      )}
    </>
  );
}

function Header({ v }: { v: RunView }) {
  const { run } = v;
  return (
    <div className="row between" style={{ alignItems: "flex-end", marginBottom: 22 }}>
      <div style={{ minWidth: 0 }}>
        <div className="row" style={{ gap: 10 }}>
          <span className="mono brass small">{run.event_id}</span>
          <RunStatusPill status={run.status} />
        </div>
        <h1 className="display" style={{ fontSize: "clamp(32px, 5vw, 52px)", margin: "6px 0 4px" }}>
          {run.event_name}
        </h1>
        <div className="sub small">
          {run.status === "rejected"
            ? `Uploaded ${fmtDateTimeIST(run.created_at)}${run.file_name ? ` · ${run.file_name}` : ""}`
            : `${v.counts.guests} guests · ${run.capacity} seats · report to ${run.host_email} · started ${fmtDateTimeIST(run.started_at)}`}
        </div>
      </div>
      {run.status === "active" ? (
        <div style={{ textAlign: "right" }}>
          <div className="eyebrow">Window closes in</div>
          <Countdown to={run.closes_at!} className="big" />
          <div className="sub small">at {fmtTimeIST(run.closes_at)} IST</div>
        </div>
      ) : run.status === "closed" ? (
        <div style={{ textAlign: "right" }}>
          <div className="eyebrow">Closed</div>
          <div className="display" style={{ fontSize: 28 }}>{fmtDateTimeIST(run.closed_at)}</div>
        </div>
      ) : null}
    </div>
  );
}

function Stepper({ v }: { v: RunView }) {
  const { run } = v;
  const invited = v.messages.filter((m) => m.kind === "invite").length >= v.counts.guests;
  const closed = run.status === "closed";
  const closing = run.status === "closing";
  const steps: [string, "done" | "now" | ""][] = [
    ["Upload", "done"],
    ["Check", "done"],
    ["Invite", invited ? "done" : "now"],
    ["Collect & reply", closed || closing ? "done" : invited ? "now" : ""],
    ["Seat", closed || closing ? "done" : ""],
    ["Report", closed ? "done" : closing ? "now" : ""],
  ];
  if (run.status === "superseded") return <div className="notice">A newer upload of {run.event_id} replaced this run, so it stopped emailing. Replies now go to the newest run.</div>;
  return (
    <div className="card" style={{ padding: "20px 24px" }}>
      <div className="stepper">
        {steps.map(([label, st], i) => (
          <div key={label} className={`step ${st}`}>
            <span className="n">{st === "done" ? "✓" : i + 1}</span>
            {label}
          </div>
        ))}
      </div>
    </div>
  );
}

function Live({ v }: { v: RunView }) {
  const { run, counts: c } = v;
  const pct = c.guests ? Math.round((c.replied / c.guests) * 100) : 0;
  const answered = v.messages.filter((m) => m.direction === "out" && ["ack", "clarify", "unclear_note"].includes(m.kind)).length;
  const inbound = v.messages.filter((m) => m.direction === "in").length;
  const vips = v.guests.filter((g) => g.vip && (g.label === "Awaiting" || g.label === "Clarifying"));
  return (
    <>
      {run.warnings?.length ? (
        <div className="notice" style={{ marginBottom: 20 }}>
          {run.warnings.map((w, i) => (
            <div key={i}>! {w}</div>
          ))}
        </div>
      ) : null}
      <div className="grid g3">
        <div className="card">
          <h2 className="display">Replies so far</h2>
          <div className="row" style={{ gap: 22 }}>
            <Ring value={c.replied} max={c.guests} size={140} color="var(--green)">
              <div>
                <b style={{ fontSize: 30 }}>{pct}%</b>
                <span className="sub small">
                  {c.replied} of {c.guests}
                </span>
              </div>
            </Ring>
            <ul className="legend">
              <li style={{ ["--c" as string]: "var(--green)" }}>
                <span>Attending</span>
                <b>{c.attending}</b>
              </li>
              <li style={{ ["--c" as string]: "var(--coral)" }}>
                <span>Awaiting</span>
                <b>{c.awaiting}</b>
              </li>
              <li style={{ ["--c" as string]: "var(--blue)" }}>
                <span>Clarifying</span>
                <b>{c.clarifying}</b>
              </li>
              <li>
                <span>Declined / out</span>
                <b>{c.declined}</b>
              </li>
            </ul>
          </div>
        </div>
        <div className="card alert">
          <div className="card-head">
            <h2 className="display">The desk is on it</h2>
            <span className="pill green">running</span>
          </div>
          <div className="card" style={{ background: "var(--bg-2)", padding: 16 }}>
            <div className="sub small">Next: {v.next.title}</div>
            <div className="display" style={{ fontSize: 30 }}>{v.next.at ? <Countdown to={v.next.at} done="now" /> : "now"}</div>
          </div>
          <ul className="check small" style={{ marginTop: 14 }}>
            <li>
              {answered} of {inbound} replies answered
            </li>
            <li>{c.clarifying} unclear repl{c.clarifying === 1 ? "y" : "ies"} asked to clarify</li>
            <li>Declined and opted-out guests are never emailed again</li>
          </ul>
        </div>
        <div className="card">
          <h2 className="display">Watch list</h2>
          <div className="stack">
            {vips.length === 0 ? <p className="sub small">No silent VIPs. 👌</p> : null}
            {vips.slice(0, 5).map((g) => (
              <Link key={g.id} href={`?guest=${encodeURIComponent(g.guest_id)}`} className="card alert" style={{ display: "block", padding: 14 }}>
                <b>
                  ♛ {g.name || g.guest_id} · {g.guest_id}
                </b>
                <div className="sub small">
                  VIP · {g.label === "Clarifying" ? "asked to clarify" : g.reminders ? `silent after reminder ${g.reminders}` : "no reply yet"}
                </div>
              </Link>
            ))}
            {vips.length > 5 ? <p className="sub small">+{vips.length - 5} more</p> : null}
          </div>
          <p className="sub tiny" style={{ marginBottom: 0 }}>
            Silent VIPs aren't counted. You get an escalation email the moment the window closes.
          </p>
        </div>
      </div>
      <div className="spacer" />
      <SeatMap v={v} />
    </>
  );
}

function SeatMap({ v }: { v: RunView }) {
  const cap = v.run.capacity ?? 0;
  const closed = v.run.status === "closed" || v.run.status === "closing";
  const cells: string[] = [];
  const rows = closed ? v.guests.filter((g) => g.label === "Attending") : v.guests.filter((g) => g.label === "Attending");
  const sorted = [...rows].sort((a, b) => Number(b.vip) - Number(a.vip));
  for (const g of sorted) {
    cells.push(g.vip ? "vip" : "guest");
    for (let i = 1; i < g.seats; i++) cells.push("plus");
  }
  const requested = cells.length;
  const shown = cells.slice(0, Math.max(cap, 0));
  const free = Math.max(0, cap - shown.length);
  const over = Math.max(0, requested - cap);
  const vipSeats = sorted.filter((g) => g.vip).reduce((n, g) => n + g.seats, 0);
  const plus = sorted.reduce((n, g) => n + g.seats - 1, 0);
  return (
    <div className="card">
      <div className="card-head">
        <h2 className="display">
          Seats · {Math.min(requested, cap)} of {cap} {closed ? "seated" : "committed"}
        </h2>
        {over > 0 && !closed ? <span className="pill brass">{over} over · waitlist decided at close</span> : <span className="pill green">within capacity</span>}
      </div>
      {cap > 400 ? (
        <div className="bar">
          <i style={{ width: `${Math.min(100, (requested / cap) * 100)}%` }} />
        </div>
      ) : (
        <div className="seats" aria-label={`${requested} of ${cap} seats taken`}>
          {shown.map((c, i) => (
            <span key={i} className={`seat ${c}`} />
          ))}
          {Array.from({ length: free }, (_, i) => (
            <span key={`f${i}`} className="seat" />
          ))}
        </div>
      )}
      <div className="key">
        <span style={{ ["--k" as string]: "var(--brass)" }}>VIP parties {vipSeats}</span>
        <span style={{ ["--k" as string]: "var(--green)" }}>Guests {sorted.filter((g) => !g.vip).length}</span>
        <span style={{ ["--k" as string]: "#3d7a57" }}>Plus-ones {plus}</span>
        <span style={{ ["--k" as string]: "transparent" }}>Free {free}</span>
      </div>
    </div>
  );
}

function Final({ v }: { v: RunView }) {
  const { run, counts: c } = v;
  const report = run.report_text ?? "";
  const total = Number(/Total headcount: (\d+)/.exec(report)?.[1] ?? c.seatsCommitted);
  const dietBlock = report.split("Dietary requirements:\n")[1] ?? "None";
  const escalated = v.guests.filter((g) => g.vip && g.label === "No reply");
  const waitlisted = v.guests.filter((g) => g.label === "Waitlisted");
  const k = v.emailsByKind;
  const inbound = v.messages.filter((m) => m.direction === "in").length;
  const caterer = `${run.event_name} (${run.event_id})\nFinal headcount: ${total}\nDietary: ${dietBlock.split("\n").join(", ")}`;
  return (
    <>
      <div className="grid g3">
        <div className="card hero">
          <h2 className="display">Final headcount</h2>
          <div className="row" style={{ gap: 20 }}>
            <Ring value={total} max={run.capacity ?? 0} size={150} color="var(--brass)">
              <div>
                <b style={{ fontSize: 40 }}>{total}</b>
                <span className="sub small">of {run.capacity}</span>
              </div>
            </Ring>
            <ul className="legend">
              <li style={{ ["--c" as string]: "var(--green)" }}>
                <span>Attending</span>
                <b>{c.attending}</b>
              </li>
              <li style={{ ["--c" as string]: "var(--brass)" }}>
                <span>Waitlisted</span>
                <b>{c.waitlisted}</b>
              </li>
              <li style={{ ["--c" as string]: "var(--coral)" }}>
                <span>No reply</span>
                <b>{c.awaiting}</b>
              </li>
              <li>
                <span>Declined</span>
                <b>{c.declined}</b>
              </li>
            </ul>
          </div>
          <div className="row" style={{ marginTop: 18 }}>
            <CopyButton text={caterer} label="Copy for caterer" className="btn brass small" />
            <a className="btn ghost small" href={`/api/events/${run.id}/csv`}>
              Download CSV
            </a>
          </div>
          <p className="sub tiny" style={{ marginBottom: 0 }}>
            The desk never emails the caterer. You check the number, then pass it on.
          </p>
        </div>
        <div className={`card ${escalated.length ? "alert" : ""}`}>
          <h2 className="display">VIP escalation</h2>
          {escalated.length === 0 ? <p className="sub">Every VIP answered. Nothing escalated.</p> : null}
          <div className="stack">
            {escalated.map((g) => (
              <div key={g.id} className="card" style={{ padding: 14, background: "var(--bg-2)" }}>
                <b className="brass">
                  ESCALATION [{g.guest_id}]
                </b>
                <div className="small">
                  {g.name} · {g.email}
                </div>
                <div className="sub tiny">Not counted. Emailed to the host separately, before the final report.</div>
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <h2 className="display">What the desk did</h2>
          <ul className="legend">
            <li>
              <span>Invitations</span>
              <b>{k.invite ?? 0}</b>
            </li>
            <li>
              <span>Reminders</span>
              <b>{(k.reminder1 ?? 0) + (k.reminder2 ?? 0)}</b>
            </li>
            <li>
              <span>Replies read</span>
              <b>{inbound}</b>
            </li>
            <li>
              <span>Answers sent</span>
              <b>{(k.ack ?? 0) + (k.clarify ?? 0) + (k.unclear_note ?? 0)}</b>
            </li>
            <li>
              <span>Seat confirmations</span>
              <b>{k.confirm ?? 0}</b>
            </li>
            <li>
              <span>Waitlist notices</span>
              <b>{k.waitlist ?? 0}</b>
            </li>
            <li>
              <span>Emails to the caterer</span>
              <b>0</b>
            </li>
          </ul>
        </div>
      </div>
      <div className="spacer" />
      <div className="grid g2">
        <div className="card">
          <div className="card-head">
            <h2 className="display">The host's email</h2>
            <span className="mono tiny sub">[{run.event_id}] Final headcount</span>
          </div>
          {report ? <pre className="report">{report}</pre> : <p className="sub">Preparing…</p>}
          <div className="row" style={{ marginTop: 12 }}>
            <CopyButton text={report} label="Copy report" className="btn ghost small" />
            <a className="btn ghost small" href={`/api/events/${run.id}/report`}>
              Raw text
            </a>
          </div>
        </div>
        <div className="stack">
          <SeatMap v={v} />
          <div className="card">
            <h2 className="display">Waitlist</h2>
            {waitlisted.length === 0 ? <p className="sub">Nobody is waitlisted.</p> : null}
            <ul className="feed">
              {waitlisted.map((g) => (
                <li key={g.id}>
                  <span className="d y" />
                  <span>
                    <b>{g.name || g.guest_id}</b> <span className="mono tiny brass">{g.guest_id}</span>
                    <div className="sub tiny">Told clearly they're on the waitlist</div>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </>
  );
}

function Rejected({ v }: { v: RunView }) {
  const { run } = v;
  const notified = v.messages.some((m) => m.kind === "file_error" && m.status === "sent");
  return (
    <div className="grid g-main">
      <div className="card danger">
        <div className="eyebrow coral">File blocked</div>
        <h2 className="display" style={{ margin: "6px 0 4px", fontSize: 30 }}>
          Paused before anything went out
        </h2>
        <p className="sub" style={{ marginTop: 0 }}>
          No guest was emailed.{" "}
          {run.host_email ? (notified ? `The host (${run.host_email}) has been emailed this list.` : `The host (${run.host_email}) is being emailed this list.`) : "There is no valid host email in the file, so this list is shown here only."}
        </p>
        <Problems errors={run.errors ?? []} warnings={run.warnings ?? []} />
        <p style={{ marginBottom: 0 }}>
          <Link className="btn brass" href="/new">
            Upload a fixed file
          </Link>
        </p>
      </div>
      <Activity logs={v.logs} />
    </div>
  );
}

function bubbleText(m: Message): string {
  if (m.direction === "in") return `“${m.body_text || "(empty)"}”`;
  const paras = m.body_text.split("\n\n").filter((p) => !/^(Hi|Hello)\b[^\n]*,$/.test(p.trim()) && !/^Warm regards/.test(p) && !/^The Basil & Brass/.test(p));
  return paras.join("\n\n").slice(0, 600);
}

function Conversation({ v, guestId }: { v: RunView; guestId?: string }) {
  const lastIn = [...v.messages].reverse().find((m) => m.direction === "in");
  const gid = guestId && v.guests.some((g) => g.guest_id === guestId) ? guestId : lastIn?.guest_id ?? v.guests[0]?.guest_id;
  const g = v.guests.find((x) => x.guest_id === gid);
  if (!g) return <div className="card"><Empty title="No conversation yet" /></div>;
  const thread = v.messages.filter((m) => m.guest_id === gid && (m.direction === "in" || m.to_email === g.email));
  return (
    <div className="card">
      <div className="card-head">
        <h2 className="display">Conversation · {g.name || g.guest_id}</h2>
        <span className="mono brass tiny">{g.guest_id}</span>
      </div>
      <div className="sub tiny" style={{ marginBottom: 12 }}>
        {g.email} {g.vip ? "· VIP" : ""} · pick another guest in the table below
      </div>
      <div className="thread">
        {thread.length === 0 ? <p className="sub">Nothing sent yet.</p> : null}
        {thread.map((m) => {
          const parsed = m.parsed as Classification | null;
          return (
            <div key={m.id} className="thread">
              <div className={`meta ${m.direction === "out" ? "right" : ""}`}>
                {m.direction === "out" ? "The desk" : g.name || g.guest_id} · {fmtTimeIST(m.sent_at ?? m.created_at)}
                {m.direction === "out" && m.status !== "sent" ? ` · ${m.status}` : ""}
              </div>
              <div className={`bubble ${m.direction === "out" ? "desk" : "guest"}`}>{bubbleText(m)}</div>
              {m.direction === "in" && parsed && parsed.intent ? (
                <span className="understood">
                  understood: {parsed.intent === "yes" ? `attending · ${1 + (parsed.plus_ones ?? 0)} seat${parsed.plus_ones ? "s" : ""}` : parsed.auto_reply ? "auto-reply (ignored)" : parsed.intent}
                  {parsed.dietary?.length ? ` · ${parsed.dietary.map((d) => `${d.count} ${d.category}`).join(", ")}` : ""}
                  {parsed.opt_out ? " · stop contact" : ""}
                </span>
              ) : m.direction === "in" && (m.parsed as any)?.late ? (
                <span className="understood" style={{ color: "var(--coral)", borderColor: "var(--coral)" }}>
                  arrived after close · not counted
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const DOT: Record<string, string> = {
  reply: "g",
  sent_ack: "g",
  sent_confirm: "g",
  sent_clarify: "b",
  sent_unclear_note: "b",
  late_reply: "c",
  bounce: "c",
  send_failed: "c",
  upload_rejected: "c",
  sent_escalation: "y",
  sent_final: "y",
  window_closed: "y",
  closed: "y",
  sent_waitlist: "y",
};

function Activity({ logs }: { logs: LogEntry[] }) {
  return (
    <div className="card">
      <div className="card-head">
        <h2 className="display">Activity</h2>
        <Link href="/status" className="small sub">
          All activity →
        </Link>
      </div>
      {logs.length === 0 ? <p className="sub">Nothing yet.</p> : null}
      <ul className="feed" style={{ maxHeight: 520, overflowY: "auto" }}>
        {logs.slice(0, 40).map((l) => (
          <li key={l.id}>
            <span className={`d ${DOT[l.type] ?? ""}`} />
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

function GuestTable({ v, filter }: { v: RunView; filter: string }) {
  const rows = v.guests.filter(FILTERS[filter]);
  const n = (f: string) => v.guests.filter(FILTERS[f]).length;
  const closed = v.run.status === "closed" || v.run.status === "closing";
  const tabs: [string, string][] = closed
    ? [["all", "All"], ["attending", "Attending"], ["waitlisted", "Waitlisted"], ["awaiting", "No reply"], ["out", "Out"]]
    : [["all", "All"], ["attending", "Attending"], ["awaiting", "Awaiting"], ["clarifying", "Clarifying"], ["out", "Out"]];
  return (
    <div className="card">
      <div className="card-head">
        <h2 className="display">Guests</h2>
        <div className="chips">
          {tabs.map(([key, label]) => (
            <Link key={key} href={`?filter=${key}`} className={`chip ${filter === key ? "on" : ""}`} scroll={false}>
              {label} {n(key)}
            </Link>
          ))}
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Guest</th>
              <th>Status</th>
              <th>Seats</th>
              <th>Dietary</th>
              <th>In their words</th>
              <th>Our reply</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((g) => (
              <tr key={g.id} className={g.vip && (g.label === "Awaiting" || g.label === "No reply") ? "hl" : ""}>
                <td>
                  <Link href={`?guest=${encodeURIComponent(g.guest_id)}${filter !== "all" ? `&filter=${filter}` : ""}`} scroll={false}>
                    <b>{g.name || "(no name)"}</b>
                  </Link>{" "}
                  {g.vip ? <Vip /> : null}
                  <div className="id">{g.guest_id}</div>
                </td>
                <td>
                  <StatusPill label={g.label} />
                </td>
                <td className="num">{g.seats}</td>
                <td>{g.diet || "—"}</td>
                <td className="words">{g.words ? `“${g.words.slice(0, 140)}”` : <span className="sub">No reply yet</span>}</td>
                <td className="reply">
                  {g.ourReply}
                  {g.ourReplyAt ? ` · ${fmtTimeIST(g.ourReplyAt)}` : ""}
                  {g.undeliverable ? <div className="tiny coral">reserved test domain: never emailed</div> : null}
                  {g.bounced ? <div className="tiny coral">address bounced</div> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="sub tiny" style={{ marginBottom: 0 }}>
        Showing {rows.length} of {v.guests.length} · max 1 invite + 2 reminders each · every email goes to the guest's own address
      </p>
    </div>
  );
}
