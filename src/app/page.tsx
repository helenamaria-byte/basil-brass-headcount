import Link from "next/link";
import { AutoRefresh, Countdown } from "@/components/client";
import { SetupNeeded } from "@/components/ui";
import { Upload } from "@/components/Upload";
import { getStore, kickTick, setupStatus } from "@/lib/runtime";
import { counts } from "@/lib/views";
import { fmtDateTimeIST, fmtTimeIST } from "@/lib/time";
import type { Guest, Run } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (!setupStatus().db) return <SetupNeeded />;
  const store = getStore();
  kickTick();
  const runs = (await store.listRuns(60)).filter((r) => r.status !== "superseded");
  const shown = runs.slice(0, 30);
  const guests = new Map<string, Guest[]>();
  await Promise.all(shown.filter((r) => r.status !== "rejected").map(async (r) => guests.set(r.id, await store.getGuests(r.id))));
  const recentEsc = (await store.recentMessages(60)).filter((m) => m.kind === "escalation" && m.status === "sent" && Date.now() - new Date(m.created_at).getTime() < 24 * 3600e3);

  // Only things the host has to act on.
  const needs: { href: string; text: string; tone: "brass" | "coral" }[] = [];
  for (const r of shown) {
    if (r.status === "active") {
      const silent = guests.get(r.id)!.filter((g) => g.vip && (g.state === "pending" || g.state === "clarifying"));
      if (silent.length)
        needs.push({
          href: `/events/${r.id}`,
          tone: "brass",
          text: `${r.event_name}: ${silent.length === 1 ? `${silent[0].name || silent[0].guest_id} (VIP) hasn't` : `${silent.length} VIPs haven't`} replied yet. If that doesn't change, you'll get an alert at ${fmtTimeIST(r.closes_at)}.`,
        });
    }
    if (r.status === "rejected" && Date.now() - new Date(r.created_at).getTime() < 24 * 3600e3)
      needs.push({ href: `/events/${r.id}`, tone: "coral", text: `${r.file_name ?? "A file"} was blocked, so nothing was sent. ${r.errors?.length ?? 0} thing${r.errors?.length === 1 ? "" : "s"} to fix.` });
  }
  for (const m of recentEsc) {
    const r = runs.find((x) => x.id === m.run_id);
    if (r) needs.push({ href: `/events/${r.id}`, tone: "brass", text: `${r.event_name}: VIP ${m.guest_id} never replied and isn't counted. Your call.` });
  }

  const live = shown.filter((r) => r.status === "active" || r.status === "closing");
  const chasing = live.reduce((n, r) => n + guests.get(r.id)!.filter((g) => g.state === "pending" || g.state === "clarifying").length, 0);

  return (
    <>
      {live.length ? <AutoRefresh seconds={15} /> : null}
      <div className="col">
        <div className="intro">
          <h1 className="display" style={{ marginBottom: 8 }}>
            Get the headcount right.
          </h1>
          <p className="lead">
            {chasing > 0
              ? `The desk is chasing ${chasing} guest${chasing === 1 ? "" : "s"} for you right now.`
              : "Upload a guest list. The desk emails everyone, chases replies and sends you the final number."}
          </p>
        </div>
        <Upload />

        <section className="how" aria-label="How the desk works">
          <ol className="steps">
            <li>
              <b>Invites</b>
              <span>Every guest gets one email: coming? anyone with you? food needs?</span>
            </li>
            <li>
              <b>Chases</b>
              <span>Quiet guests get up to two nudges. A &ldquo;no&rdquo; or &ldquo;stop&rdquo; is never emailed again.</span>
            </li>
            <li>
              <b>Reads &amp; answers</b>
              <span>Replies in plain words are understood and answered. Unsure? One follow-up question.</span>
            </li>
            <li>
              <b>Seats &amp; reports</b>
              <span>VIPs first, then by reply time, never over capacity. You get the final number.</span>
            </li>
          </ol>
          <figure className="sample">
            <figcaption className="tiny sub">
              When RSVPs close, this lands in your inbox · <span className="mono">[EV-01] Final headcount</span>
            </figcaption>
            <pre className="report">{`G001 | ATTENDING | 2
G002 | DECLINED | 0
G003 | WAITLISTED | 0
G004 | NO_REPLY | 0

Total headcount: 2

Dietary requirements:
Vegetarian: 2`}</pre>
            <p className="tiny sub" style={{ margin: "8px 0 0" }}>
              A VIP who never replied (like G004) also gets you a separate <span className="mono">ESCALATION [G004]</span> email first. The desk never contacts the caterer.
            </p>
          </figure>
        </section>

        {needs.length ? (
          <section>
            <h2 className="section-title">Needs you</h2>
            <ul className="needs">
              {needs.slice(0, 5).map((n, i) => (
                <li key={i} className={n.tone}>
                  <Link href={n.href}>{n.text} →</Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section>
          <h2 className="section-title">Your events</h2>
          {shown.length === 0 ? <p className="sub">No events yet. Drop a guest list above to start one.</p> : null}
          <div className="cards">
            {shown.map((r) => (
              <EventCard key={r.id} run={r} guests={guests.get(r.id) ?? []} />
            ))}
          </div>
        </section>
      </div>
    </>
  );
}

function EventCard({ run, guests }: { run: Run; guests: Guest[] }) {
  let line: React.ReactNode;
  let tag: [string, string];
  if (run.status === "rejected") {
    tag = ["coral", "Blocked"];
    line = `Nothing was sent · ${run.errors?.length ?? 0} thing${run.errors?.length === 1 ? "" : "s"} to fix`;
  } else {
    const c = counts(run, guests);
    const yet = guests.filter((g) => g.state === "pending" || g.state === "clarifying").length;
    if (run.status === "active") {
      tag = ["green", "Live"];
      line = (
        <>
          {Math.min(c.seatsCommitted, run.capacity ?? 0)} of {run.capacity} seats · {yet} yet to reply · closes in <Countdown to={run.closes_at!} />
        </>
      );
    } else if (run.status === "closing") {
      tag = ["brass", "Closing"];
      line = "Seating guests and sending your final headcount…";
    } else {
      tag = ["blue", "Done"];
      const total = /Total headcount: (\d+)/.exec(run.report_text ?? "")?.[1] ?? c.seatsCommitted;
      line = `Final: ${total} of ${run.capacity} seats · ${fmtDateTimeIST(run.closed_at)}`;
    }
  }
  return (
    <Link href={`/events/${run.id}`} className="ecard">
      <span className={`pill ${tag[0]}`}>{tag[1]}</span>
      <span className="ecard-main">
        <b>{run.status === "rejected" ? run.file_name ?? run.event_name : run.event_name}</b> <span className="mono tiny sub">{run.event_id}</span>
        <span className="ecard-line">{line}</span>
      </span>
      <span className="sub">→</span>
    </Link>
  );
}
