import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh, CopyButton, Countdown, DemoBar } from "@/components/client";
import { DemoStory, DemoTracker } from "@/components/DemoStory";
import { Ring, RunStatusPill, SetupNeeded, StatusPill, Vip } from "@/components/ui";
import { reminderDueTimes } from "@/lib/engine";
import { getStore, kickTick, setupStatus } from "@/lib/runtime";
import { fmtDateTimeIST, fmtTimeIST } from "@/lib/time";
import type { Classification, LogEntry, Message } from "@/lib/types";
import { loadRunView, type GuestRow, type RunView } from "@/lib/views";
import { isDemo } from "@/lib/demo";

export const dynamic = "force-dynamic";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const TABS = ["overview", "guests", "conversations", "activity", "report"] as const;
type Tab = (typeof TABS)[number];

type SP = { tab?: string; guest?: string; filter?: string };

export default async function EventPage({ params, searchParams }: { params: Promise<{ runId: string }>; searchParams: Promise<SP> }) {
  if (!setupStatus().db) return <SetupNeeded />;
  const { runId } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(runId)) notFound();
  const v = await loadRunView(getStore(), runId);
  if (!v) notFound();
  const { run } = v;
  const live = run.status === "active" || run.status === "closing";
  // While a demo plays, nudge the scheduler every few seconds so replies and the close land on time.
  kickTick(isDemo(run) && live ? { lazy: true, minIntervalSec: 3 } : undefined);
  const real = v.guests.some((g) => !g.undeliverable);
  const tab: Tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? (sp.tab as Tab) : "overview";

  return (
    <>
      {live ? <AutoRefresh seconds={isDemo(run) ? 3 : 10} /> : null}
      <Link href="/events" className="back">
        ← Events
      </Link>
      <Header v={v} />
      {isDemo(run) ? (
        <>
          <DemoBar startedAt={run.started_at!} closesAt={run.closes_at!} done={run.status === "closed"} now={v.next.title} />
          <div className="demo-banner">
            {real ? (
              <>
                <b>Demo, with real email to sandbox inboxes only.</b> These guests are made up. The desk really emails three sandbox test inboxes set up by the owner (and nobody else), and every
                email is marked DEMO. Each guest's reply is a real email back into the desk's mailbox (sent from that mailbox
                as a stand-in, since it can't send as their accounts) and is read over IMAP like any reply. Gemini reads it, the desk answers, chases, seats and reports. Timings are a time-lapse
                (reminder every 12 s, close after 40 s); a real event uses the file's own, e.g. 15 min and 45 min.
              </>
            ) : (
              <>
                <b>Sample event.</b> The guests use test addresses and their replies are simulated, so nothing is actually emailed; every email is recorded so you can read it. Everything else is the real
                desk. Timings are a time-lapse.
              </>
            )}
          </div>
        </>
      ) : null}

      {run.status === "rejected" ? (
        <Blocked v={v} />
      ) : (
        <>
          {/* Layer 1: the answer in one glance */}
          {isDemo(run) ? <DemoTracker v={v} /> : <Summary v={v} />}
          {isDemo(run) ? null : <div className="spacer" />}
          <Stepper v={v} />
          {isDemo(run) ? (
            <>
              <div className="spacer" />
              <DemoStory v={v} />
              <h2 className="section-title" style={{ marginTop: 36 }}>
                Explore the data
              </h2>
            </>
          ) : null}

          {/* Layer 2: depth, one tab at a time */}
          <nav className="tabs" aria-label="Event sections">
            {(
              [
                ["overview", "Overview"],
                ["guests", `Guests · ${v.guests.length}`],
                ["conversations", "Conversations"],
                ["activity", "Activity"],
                ["report", run.report_text ? "Final report" : "Report preview"],
              ] as [Tab, string][]
            ).map(([k, label]) => (
              <Link key={k} href={`?tab=${k}`} scroll={false} className={`tab ${tab === k ? "on" : ""}`}>
                {label}
              </Link>
            ))}
          </nav>
          {tab === "overview" ? <Overview v={v} /> : null}
          {tab === "guests" ? <GuestTable v={v} filter={sp.filter} /> : null}
          {tab === "conversations" ? <Conversations v={v} guestId={sp.guest} /> : null}
          {tab === "activity" ? <Activity logs={v.logs} /> : null}
          {tab === "report" ? <Report v={v} /> : null}
        </>
      )}
    </>
  );
}

/* ================= header + summary ================= */

function Header({ v }: { v: RunView }) {
  const { run } = v;
  return (
    <div className="row between" style={{ alignItems: "flex-end", marginBottom: 20 }}>
      <div style={{ minWidth: 0 }}>
        <div className="row" style={{ gap: 10 }}>
          <span className="mono brass small">{run.event_id}</span>
          <RunStatusPill status={run.status} />
        </div>
        <h1 className="display" style={{ fontSize: "clamp(30px, 5vw, 50px)", margin: "6px 0 4px" }}>
          {run.status === "rejected" ? run.file_name ?? run.event_name : run.event_name}
        </h1>
        <div className="sub small">
          {run.status === "rejected"
            ? `Uploaded ${fmtDateTimeIST(run.created_at)}`
            : `${plural(v.counts.guests, "guest")} · ${run.capacity} seats · report to ${run.host_email} · started ${fmtDateTimeIST(run.started_at)}`}
        </div>
      </div>
      {run.status === "active" ? (
        <div style={{ textAlign: "right" }}>
          <div className="eyebrow">RSVPs close in</div>
          <Countdown to={run.closes_at!} className="big" />
          <div className="sub small">at {fmtTimeIST(run.closes_at)} IST</div>
        </div>
      ) : null}
    </div>
  );
}

function Summary({ v }: { v: RunView }) {
  const { run, counts: c } = v;
  if (run.status === "superseded")
    return (
      <div className="hero">
        <p className="lead" style={{ margin: 0 }}>
          A newer upload of {run.event_id} replaced this one, so it stopped emailing. Replies now go to the newest upload.
        </p>
      </div>
    );
  if (run.status === "closing")
    return (
      <div className="hero">
        <p className="lead" style={{ margin: 0 }}>
          RSVPs have closed. Seating guests and sending your final headcount…
        </p>
      </div>
    );
  if (run.status === "closed") {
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
          Final headcount emailed to {run.host_email} at {fmtTimeIST(run.closed_at)}. Check it, then pass it on: the desk never contacts the caterer.
        </p>
        <div className="row">
          <a className="btn brass" href={`/api/events/${run.id}/xlsx`}>
            Download Excel for caterer
          </a>
          <CopyButton text={caterer} label="Copy as text" className="btn ghost" />
          <a className="btn ghost" href={`/api/events/${run.id}/csv`}>
            Full guest list (CSV, for you)
          </a>
        </div>
        <p className="sub tiny" style={{ margin: "10px 0 0" }}>
          The Excel file has the headcount, dietary counts and attending guests with their seats and meals. It has no email addresses, so it's safe to send on.
        </p>
      </div>
    );
  }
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
        At {fmtTimeIST(run.closes_at)} RSVPs close and you get the final number by email.
      </p>
      <p className="sub small" style={{ margin: 0 }}>
        {c.attending} coming · {c.declined} not coming · {c.clarifying} being asked to confirm · {yet} yet to reply
      </p>
      <p className="small" style={{ margin: "12px 0 0" }}>
        <a className="brass" href={`/api/events/${run.id}/xlsx`}>
          Download a draft Excel for the caterer
        </a>{" "}
        <span className="sub">(marked DRAFT until RSVPs close; the final one appears here when they do)</span>
      </p>
    </div>
  );
}

function Stepper({ v }: { v: RunView }) {
  const { run } = v;
  if (run.status === "superseded") return null;
  const invited = v.guests.every((g) => g.invited);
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
  return (
    <div className="card" style={{ padding: "18px 22px" }}>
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

function Blocked({ v }: { v: RunView }) {
  const { run } = v;
  return (
    <div className="grid g-main">
      <div className="hero bad">
        <p className="lead" style={{ marginTop: 0 }}>
          <b className="coral">✋ Nothing was sent.</b> Fix {run.errors?.length === 1 ? "this" : `these ${run.errors?.length ?? 0} things`} and upload the file again:
        </p>
        <ul className="problems">
          {(run.errors ?? []).map((e, i) => (
            <li key={i} className="problem">
              <div className="where">{[e.sheet === "File" ? "File" : `Sheet '${e.sheet}'`, e.row ? `row ${e.row}` : null, e.field].filter(Boolean).join(" · ")}</div>
              <div style={{ fontWeight: 600, margin: "4px 0" }}>{e.message}</div>
              {e.fix ? (
                <div className="small">
                  <b className="green">How to fix:</b> {e.fix}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        {run.warnings?.length ? (
          <ul className="small sub" style={{ paddingLeft: 18 }}>
            {run.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        ) : null}
        <p className="sub small">{run.host_email ? `We emailed this list to ${run.host_email} too.` : "There was no valid host email in the file, so this list is shown here only."}</p>
        <Link className="btn brass" href="/#upload">
          Upload a fixed file
        </Link>
      </div>
      <Activity logs={v.logs} />
    </div>
  );
}

/* ================= Overview ================= */

function needsYou(v: RunView): string[] {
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
  if (!done && over > 0) items.push(`${plural(over, "more seat")} requested than you have. At close: VIPs first, then by reply time; the rest are told they're on the waitlist.`);
  return items;
}

function Overview({ v }: { v: RunView }) {
  const { run, counts: c } = v;
  const done = run.status === "closed" || run.status === "closing";
  const needs = needsYou(v);
  const vips = v.guests.filter((g) => g.vip);
  const k = v.emailsByKind;
  const inbound = v.messages.filter((m) => m.direction === "in").length;
  const answered = (k.ack ?? 0) + (k.clarify ?? 0) + (k.unclear_note ?? 0);
  return (
    <div className="stack" style={{ marginTop: 0 }}>
      {needs.length ? (
        <ul className="needs">
          {needs.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      ) : null}
      <div className="grid g3">
        <div className="card">
          <h2 className="display">{done ? "Final count" : "Replies so far"}</h2>
          <div className="row" style={{ gap: 20 }}>
            {done ? (
              <Ring value={c.seatsCommitted} max={run.capacity ?? 0} size={130} color="var(--brass)">
                <div>
                  <b style={{ fontSize: 30 }}>{c.seatsCommitted}</b>
                  <span className="sub small">of {run.capacity}</span>
                </div>
              </Ring>
            ) : (
              <Ring value={c.replied} max={c.guests} size={130} color="var(--green)">
                <div>
                  <b style={{ fontSize: 28 }}>{c.guests ? Math.round((c.replied / c.guests) * 100) : 0}%</b>
                  <span className="sub small">
                    {c.replied} of {c.guests}
                  </span>
                </div>
              </Ring>
            )}
            <ul className="legend">
              <li style={{ ["--c" as string]: "var(--green)" }}>
                <span>Coming</span>
                <b>{c.attending}</b>
              </li>
              {done ? (
                <li style={{ ["--c" as string]: "var(--brass)" }}>
                  <span>Waitlisted</span>
                  <b>{c.waitlisted}</b>
                </li>
              ) : (
                <li style={{ ["--c" as string]: "var(--blue)" }}>
                  <span>Asked to confirm</span>
                  <b>{c.clarifying}</b>
                </li>
              )}
              <li style={{ ["--c" as string]: "var(--coral)" }}>
                <span>{done ? "No reply" : "Waiting"}</span>
                <b>{c.awaiting}</b>
              </li>
              <li>
                <span>Not coming</span>
                <b>{c.declined}</b>
              </li>
            </ul>
          </div>
        </div>
        <div className="card">
          <h2 className="display">{done ? "What the desk did" : "The desk is on it"}</h2>
          {!done ? (
            <div className="card" style={{ background: "var(--bg-2)", padding: 14, marginBottom: 12 }}>
              <div className="sub small">Next: {v.next.title}</div>
              <div className="display" style={{ fontSize: 28 }}>{v.next.at ? <Countdown to={v.next.at} done="now" /> : "now"}</div>
            </div>
          ) : null}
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
              <span>Replies read / answered</span>
              <b>
                {inbound} / {answered}
              </b>
            </li>
            {done ? (
              <>
                <li>
                  <span>Seat confirmations</span>
                  <b>{k.confirm ?? 0}</b>
                </li>
                <li>
                  <span>Waitlist notices</span>
                  <b>{k.waitlist ?? 0}</b>
                </li>
                <li>
                  <span>Escalations to you</span>
                  <b>{k.escalation ?? 0}</b>
                </li>
              </>
            ) : null}
            <li>
              <span>Emails to the caterer</span>
              <b>0</b>
            </li>
          </ul>
        </div>
        <div className="card">
          <h2 className="display">VIPs · {vips.length}</h2>
          {vips.length === 0 ? <p className="sub small">No VIPs on this list.</p> : null}
          <ul className="feed">
            {vips.slice(0, 8).map((g) => (
              <li key={g.id}>
                <span className={`d ${g.label === "Attending" ? "g" : g.label === "Awaiting" || g.label === "No reply" || g.label === "Clarifying" ? "c" : ""}`} />
                <span className="small">
                  <Link href={`?tab=conversations&guest=${encodeURIComponent(g.guest_id)}`}>
                    <b>{g.name || g.guest_id}</b>
                  </Link>{" "}
                  <span className="mono tiny sub">{g.guest_id}</span>
                  <div className="sub tiny">
                    {g.label}
                    {g.label === "Awaiting" && g.reminders ? ` · silent after reminder ${g.reminders}` : ""}
                    {g.label === "No reply" ? " · escalated to you" : ""}
                  </div>
                </span>
              </li>
            ))}
          </ul>
          {vips.length > 8 ? <p className="sub tiny">+{vips.length - 8} more in Guests</p> : null}
          <p className="sub tiny" style={{ marginBottom: 0 }}>
            VIPs are seated first. A silent VIP isn't counted and you get an escalation email at close.
          </p>
        </div>
      </div>
      <div className="grid g-wide">
        <SeatPlan v={v} />
        <div className="card">
          <h2 className="display">Settings</h2>
          <ul className="legend">
            <li>
              <span>Seats</span>
              <b>{run.capacity}</b>
            </li>
            <li>
              <span>Reminder gap</span>
              <b>{run.gap_min} min</b>
            </li>
            <li>
              <span>Reminders due</span>
              <b>{reminderDueTimes(run).map((d) => fmtTimeIST(d)).join(", ") || "none (gap ≥ window)"}</b>
            </li>
            <li>
              <span>RSVP window</span>
              <b>{run.window_min} min</b>
            </li>
            <li>
              <span>Closes</span>
              <b>{fmtTimeIST(run.closes_at)}</b>
            </li>
          </ul>
          {run.warnings?.length ? (
            <div className="notice" style={{ marginTop: 14 }}>
              {run.warnings.map((w, i) => (
                <div key={i} className="small">
                  ! {w}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function SeatPlan({ v }: { v: RunView }) {
  const cap = v.run.capacity ?? 0;
  const done = v.run.status === "closed" || v.run.status === "closing";
  const cells: string[] = [];
  const att = [...v.guests.filter((x) => x.label === "Attending")].sort((a, b) => Number(b.vip) - Number(a.vip));
  for (const g of att) {
    cells.push(g.vip ? "vip" : "guest");
    for (let i = 1; i < g.seats; i++) cells.push("plus");
  }
  const over = Math.max(0, cells.length - cap);
  const shown = cells.slice(0, cap);
  return (
    <div className="card">
      <div className="card-head">
        <h2 className="display">
          Seats · {shown.length} of {cap}
        </h2>
        {over > 0 && !done ? <span className="pill brass">{over} over · waitlist decided at close</span> : <span className="pill green">within capacity</span>}
      </div>
      {cap <= 400 ? (
        <div className="seats">
          {shown.map((c, i) => (
            <span key={i} className={`seat ${c}`} />
          ))}
          {Array.from({ length: Math.max(0, cap - shown.length) }, (_, i) => (
            <span key={`f${i}`} className="seat" />
          ))}
        </div>
      ) : (
        <div className="bar">
          <i style={{ width: `${Math.min(100, (cells.length / cap) * 100)}%` }} />
        </div>
      )}
      <div className="key">
        <span style={{ ["--k" as string]: "var(--brass)" }}>VIP</span>
        <span style={{ ["--k" as string]: "var(--green)" }}>Guest</span>
        <span style={{ ["--k" as string]: "#3d7a57" }}>Plus-one</span>
        <span style={{ ["--k" as string]: "transparent" }}>Free {Math.max(0, cap - shown.length)}</span>
      </div>
    </div>
  );
}

/* ================= Guests ================= */

const FILTERS: Record<string, (g: GuestRow) => boolean> = {
  all: () => true,
  coming: (g) => g.label === "Attending",
  waiting: (g) => g.label === "Awaiting" || g.label === "No reply" || g.label === "Bounced",
  asked: (g) => g.label === "Clarifying",
  waitlisted: (g) => g.label === "Waitlisted",
  out: (g) => ["Declined", "Opted out", "Not counted"].includes(g.label),
  vip: (g) => g.vip,
};

function whatWeDid(g: GuestRow, closed: boolean): string {
  if (g.bounced) return "Email bounced, so we stopped.";
  const note = g.undeliverable ? " (test address: recorded, not sent)" : "";
  return whatWeDidCore(g, closed) + note;
}

function whatWeDidCore(g: GuestRow, closed: boolean): string {
  switch (g.label) {
    case "Attending":
      return closed ? `Confirmed ${plural(g.seats, "seat")}.` : `Noted ${plural(g.seats, "seat")}; confirm at close.`;
    case "Waitlisted":
      return "Told they're on the waitlist.";
    case "Declined":
      return "Won't email again.";
    case "Opted out":
      return "Contact stopped.";
    case "Not counted":
      return "Asked once, still unclear: not counted.";
    case "Clarifying":
      return "Asked once to confirm.";
    case "No reply":
      return `Never replied${g.vip ? "; escalated to you" : ""}.`;
    default:
      return !g.invited ? "Invitation going out." : g.reminders ? `Invited + ${plural(g.reminders, "reminder")}.` : "Invited.";
  }
}

function GuestTable({ v, filter = "all" }: { v: RunView; filter?: string }) {
  const f = FILTERS[filter] ? filter : "all";
  const rows = v.guests.filter(FILTERS[f]);
  const closed = v.run.status === "closed" || v.run.status === "closing";
  const n = (k: string) => v.guests.filter(FILTERS[k]).length;
  const tabs: [string, string][] = [
    ["all", "All"],
    ["coming", "Coming"],
    [closed ? "waitlisted" : "asked", closed ? "Waitlisted" : "Asked to confirm"],
    ["waiting", closed ? "No reply" : "Waiting"],
    ["out", "Not coming"],
    ["vip", "VIP"],
  ];
  return (
    <div className="card">
      <div className="chips" style={{ marginBottom: 12 }}>
        {tabs.map(([k, label]) => (
          <Link key={k} href={`?tab=guests&filter=${k}`} scroll={false} className={`chip ${f === k ? "on" : ""}`}>
            {label} {n(k)}
          </Link>
        ))}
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
              <th>What we did</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((g) => (
              <tr key={g.id} className={g.vip && (g.label === "Awaiting" || g.label === "No reply") ? "hl" : ""}>
                <td>
                  <Link href={`?tab=conversations&guest=${encodeURIComponent(g.guest_id)}`} scroll={false}>
                    <b>{g.name || "(no name)"}</b>
                  </Link>{" "}
                  {g.vip ? <Vip /> : null}
                  <div className="id">
                    {g.guest_id} · {g.email}
                  </div>
                </td>
                <td>
                  <StatusPill label={g.label} />
                </td>
                <td className="num">{g.seats}</td>
                <td>{g.diet || "—"}</td>
                <td className="words">{g.words ? `“${g.words.slice(0, 140)}”` : <span className="sub">No reply yet</span>}</td>
                <td className="reply">
                  {whatWeDid(g, closed)}
                  <div className="tiny">
                    Last email: {g.ourReply}
                    {g.ourReplyAt ? ` · ${fmtTimeIST(g.ourReplyAt)}` : ""}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="sub tiny" style={{ marginBottom: 0 }}>
        Showing {rows.length} of {v.guests.length} · at most 1 invite + 2 reminders each · every email goes to the guest's own address · tap a name for the conversation
      </p>
    </div>
  );
}

/* ================= Conversations ================= */

function bubble(m: Message): string {
  if (m.direction === "in") return m.body_text || "(empty reply)";
  return m.body_text
    .split("\n\n")
    .filter((p) => !/^(Hi|Hello)\b[^\n]*,$/.test(p.trim()) && !/^(Warm regards|The Basil & Brass)/.test(p))
    .join("\n\n")
    .slice(0, 600);
}

function Conversations({ v, guestId }: { v: RunView; guestId?: string }) {
  const lastIn = [...v.messages].reverse().find((m) => m.direction === "in");
  const gid = guestId && v.guests.some((g) => g.guest_id === guestId) ? guestId : lastIn?.guest_id ?? v.guests[0]?.guest_id;
  const g = v.guests.find((x) => x.guest_id === gid);
  const lastAt = new Map<string, string>();
  for (const m of v.messages) if (m.guest_id) lastAt.set(m.guest_id, m.created_at);
  const ordered = [...v.guests].sort((a, b) => (lastAt.get(b.guest_id) ?? "").localeCompare(lastAt.get(a.guest_id) ?? ""));
  const thread = g ? v.messages.filter((m) => m.guest_id === g.guest_id && (m.direction === "in" || m.to_email === g.email)) : [];
  return (
    <div className="convo">
      <div className="card convo-list">
        {ordered.map((x) => (
          <Link key={x.id} href={`?tab=conversations&guest=${encodeURIComponent(x.guest_id)}`} scroll={false} className={`convo-item ${x.guest_id === gid ? "on" : ""}`}>
            <span>
              <b>{x.name || x.guest_id}</b> {x.vip ? <span className="brass tiny">♛</span> : null}
              <span className="tiny sub" style={{ display: "block" }}>
                {x.words ? `“${x.words.slice(0, 40)}${x.words.length > 40 ? "…" : ""}”` : "no reply yet"}
              </span>
            </span>
            <StatusPill label={x.label} />
          </Link>
        ))}
      </div>
      <div className="card">
        {g ? (
          <>
            <div className="card-head">
              <h2 className="display">{g.name || g.guest_id}</h2>
              <span className="mono brass tiny">{g.guest_id}</span>
            </div>
            <div className="sub tiny" style={{ marginBottom: 12 }}>
              {g.email}
              {g.vip ? " · VIP" : ""} · {g.label} · {whatWeDid(g, v.run.status === "closed")}
            </div>
            <div className="thread">
              {thread.length === 0 ? <p className="sub">No emails yet.</p> : null}
              {thread.map((m) => {
                const p = m.parsed as (Classification & { late?: boolean }) | null;
                return (
                  <div key={m.id} className="thread">
                    <div className={`meta ${m.direction === "out" ? "right" : ""}`}>
                      {m.direction === "out" ? `The desk · ${m.kind.replace(/\d$/, "")}` : g.name || g.guest_id} · {fmtTimeIST(m.sent_at ?? m.created_at)}
                      {m.direction === "out" && m.status === "skipped" ? " · recorded, not sent (test address)" : m.direction === "out" && m.status !== "sent" ? ` · ${m.status}` : ""}
                    </div>
                    <div className={`bubble ${m.direction === "out" ? "desk" : "guest"}`}>{bubble(m)}</div>
                    {m.direction === "in" && p?.late ? <span className="understood late">arrived after close · not counted</span> : null}
                    {m.direction === "in" && p?.intent ? (
                      <span className="understood">
                        understood: {p.auto_reply ? "auto-reply, ignored" : p.intent === "yes" ? `coming · ${plural(1 + (p.plus_ones ?? 0), "seat")}` : p.intent === "no" ? "not coming" : p.intent}
                        {p.dietary?.length ? ` · ${p.dietary.map((d) => `${d.count} ${d.category}`).join(", ")}` : ""}
                        {p.opt_out ? " · stop emailing" : ""} · by {p.source === "llm" ? "Gemini" : p.source === "form" ? "the RSVP form" : "rules"}
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <p className="sub">No guests.</p>
        )}
      </div>
    </div>
  );
}

/* ================= Activity ================= */

function Activity({ logs }: { logs: LogEntry[] }) {
  return (
    <div className="card">
      <h2 className="display">Everything the desk did</h2>
      {logs.length === 0 ? <p className="sub">Nothing yet.</p> : null}
      <ul className="feed">
        {logs.slice(0, 150).map((l) => (
          <li key={l.id}>
            <span className={`d ${/reply|ack|confirm/.test(l.type) ? "g" : /clarify|unclear/.test(l.type) ? "b" : /fail|bounce|late|reject|suppress/.test(l.type) ? "c" : /escalation|final|closed|waitlist|window/.test(l.type) ? "y" : ""}`} />
            <span className="small">
              {l.detail}
              <div className="sub tiny">
                {fmtTimeIST(l.at)} · {l.type.replace(/_/g, " ")}
              </div>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ================= Report ================= */

function Report({ v }: { v: RunView }) {
  const { run } = v;
  const escalated = v.guests.filter((g) => g.vip && g.label === "No reply");
  const waitlisted = v.guests.filter((g) => g.label === "Waitlisted");
  if (!run.report_text)
    return (
      <div className="card">
        <div className="card-head">
          <h2 className="display">If RSVPs closed now</h2>
          <span className="pill blue">preview</span>
        </div>
        <p className="sub small" style={{ marginTop: 0 }}>
          This is exactly what you'd receive as <span className="mono">[{run.event_id}] Final headcount</span> if the window closed this minute. It updates as replies come in. Guests still waiting show as NO_REPLY.
        </p>
        {v.preview ? <pre className="report">{v.preview}</pre> : <p className="sub">No guests yet.</p>}
      </div>
    );
  return (
    <div className="grid g-wide">
      <div className="card">
        <div className="card-head">
          <h2 className="display">The email we sent you</h2>
          <span className="mono tiny sub">[{run.event_id}] Final headcount</span>
        </div>
        <pre className="report">{run.report_text}</pre>
        <div className="row" style={{ marginTop: 12 }}>
          <CopyButton text={run.report_text} label="Copy report" className="btn ghost small" />
          <a className="btn ghost small" href={`/api/events/${run.id}/report`}>
            Raw text
          </a>
          <a className="btn brass small" href={`/api/events/${run.id}/xlsx`}>
            Excel for caterer
          </a>
          <a className="btn ghost small" href={`/api/events/${run.id}/csv`}>
            Full list (CSV)
          </a>
        </div>
      </div>
      <div className="stack">
        <div className={`card ${escalated.length ? "alert" : ""}`}>
          <h2 className="display">VIP escalations</h2>
          {escalated.length === 0 ? <p className="sub small">Every VIP answered. Nothing escalated.</p> : null}
          {escalated.map((g) => (
            <div key={g.id} style={{ marginBottom: 10 }}>
              <b className="brass mono small">[{run.event_id}] ESCALATION [{g.guest_id}]</b>
              <div className="small">
                {g.name} · {g.email}: not counted, sent to you before the final report.
              </div>
            </div>
          ))}
        </div>
        <div className="card">
          <h2 className="display">Waitlist</h2>
          {waitlisted.length === 0 ? <p className="sub small">Nobody is waitlisted.</p> : null}
          <ul className="feed">
            {waitlisted.map((g) => (
              <li key={g.id}>
                <span className="d y" />
                <span className="small">
                  <b>{g.name || g.guest_id}</b> <span className="mono tiny brass">{g.guest_id}</span>
                  <div className="sub tiny">Told clearly they're on the waitlist</div>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
