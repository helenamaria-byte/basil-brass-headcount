import Link from "next/link";
import { AutoRefresh, Countdown, SampleButton } from "@/components/client";
import { SetupNeeded } from "@/components/ui";
import { Upload } from "@/components/Upload";
import { isDemo } from "@/lib/demo";
import { getStore, kickTick, setupStatus } from "@/lib/runtime";
import { counts } from "@/lib/views";
import { fmtDateTimeIST, fmtTimeIST } from "@/lib/time";
import type { Guest, Run } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (!setupStatus().db) return <SetupNeeded />;
  const store = getStore();
  kickTick();
  const all = (await store.listRuns(80)).filter((r) => r.status !== "superseded");
  // Demo runs are test data: they never appear under "Needs you" or "Your events". They live under Events → Demo.
  const demoRuns = all.filter(isDemo);
  const runs = all.filter((r) => !isDemo(r));
  const liveDemo = demoRuns.find((r) => r.status === "active" || r.status === "closing");
  // A blocked upload isn't an event: it only appears under "Needs you", and only while it's recent.
  const shown = runs.filter((r) => r.status !== "rejected").slice(0, 30);
  const blocked = runs.filter((r) => r.status === "rejected" && Date.now() - new Date(r.created_at).getTime() < 2 * 3600e3).slice(0, 2);
  const guests = new Map<string, Guest[]>();
  await Promise.all(shown.map(async (r) => guests.set(r.id, await store.getGuests(r.id))));
  const recentEsc = (await store.recentMessages(60)).filter((m) => m.kind === "escalation" && m.status === "sent" && Date.now() - new Date(m.created_at).getTime() < 24 * 3600e3);

  // Only things the host has to act on, each once.
  const needs: { href: string; text: string; tone: "brass" | "coral" }[] = [];
  const seen = new Set<string>();
  for (const r of shown) {
    if (r.status === "active") {
      const silent = guests.get(r.id)!.filter((g) => g.vip && (g.state === "pending" || g.state === "clarifying"));
      if (silent.length) {
        seen.add(`${r.id}:silent`);
        needs.push({
          href: `/events/${r.id}`,
          tone: "brass",
          text: `${r.event_name}: ${silent.length === 1 ? `${silent[0].name || silent[0].guest_id} (VIP) hasn't` : `${silent.length} VIPs haven't`} replied yet. If that doesn't change, you'll get an alert at ${fmtTimeIST(r.closes_at)}.`,
        });
      }
    }
  }
  for (const r of blocked) {
    const n = r.errors?.length ?? 0;
    const what = r.event_id !== "NO-EVENT-ID" ? `The guest list for ${r.event_name || r.event_id}` : "An uploaded file";
    needs.push({ href: `/events/${r.id}`, tone: "coral", text: `${what} couldn't be used: ${r.errors?.[0]?.message ?? "it has problems."}${n > 1 ? ` (+${n - 1} more)` : ""} No guest was emailed.` });
  }
  for (const m of recentEsc) {
    const r = shown.find((x) => x.id === m.run_id);
    if (!r) continue; // a demo or an old event
    const key = `${r.id}:esc:${m.guest_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const g = guests.get(r.id)?.find((x) => x.guest_id === m.guest_id);
    needs.push({ href: `/events/${r.id}`, tone: "brass", text: `${r.event_name}: ${g?.name || m.guest_id} (VIP) never replied, so they aren't counted. Your call.` });
  }

  const live = shown.filter((r) => r.status === "active" || r.status === "closing");
  const chasing = live.reduce((n, r) => n + guests.get(r.id)!.filter((g) => g.state === "pending" || g.state === "clarifying").length, 0);

  return (
    <>
      {live.length || liveDemo ? <AutoRefresh seconds={15} /> : null}
      <div className="col">
        <div className="intro">
          <h1 className="display" style={{ marginBottom: 8 }}>
            Get the headcount right.
          </h1>
          <p className="lead">
            {chasing > 0
              ? `The desk is chasing ${chasing} guest${chasing === 1 ? "" : "s"} for you right now.`
              : "Upload a guest list. The desk emails everyone, chases replies and sends you the final number."}{" "}
            <Link href="/how" className="brass small">
              How it works →
            </Link>
          </p>
        </div>
        <section className="demo-card" aria-label="Demo">
          <div>
            <div className="eyebrow brass">New here? Start with the demo</div>
            <h2 className="display" style={{ fontSize: 26, margin: "4px 0 6px" }}>Watch it run, start to finish, in under a minute</h2>
            <p className="sub small" style={{ margin: 0 }}>
              One click, then sit back. Three made-up guests, three cases: a yes with a plus-one, a &ldquo;maybe&rdquo; that becomes a yes after one question, and a VIP who stays silent and
              gets escalated. Track it live: who replied, what the desk understood, what it sent. Demo emails only ever go to three sandbox test inboxes set up by the owner, never to anyone
              else, and every one is marked DEMO. Your own uploads are separate.
            </p>
            {liveDemo ? (
              <p className="small" style={{ margin: "8px 0 0" }}>
                <Link href={`/events/${liveDemo.id}`} className="brass">
                  A demo is running now: open it →
                </Link>
              </p>
            ) : null}
          </div>
          <SampleButton className="btn brass" label="▶ Start the demo" />
        </section>

        <Upload />

        <section className="gets" aria-label="What you get">
          <div>
            <b>Dietary summary</b>
            <span>
              Counted per person (plus-ones included, attending seats only) as Vegetarian, Vegan, Jain, Gluten-free, Nut allergy, Dairy-free, Halal or Other, in the final email and on every event.
            </span>
          </div>
          <div>
            <b>Over capacity?</b>
            <span>
              VIPs are seated first, then guests in the order they replied. A party is never split, capacity is never exceeded, and everyone who doesn't fit is told clearly they're on the
              waitlist.
            </span>
          </div>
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
          {demoRuns.length ? (
            <p className="sub tiny" style={{ marginTop: 14 }}>
              {demoRuns.length} demo run{demoRuns.length === 1 ? "" : "s"} hidden from this list ·{" "}
              <Link href="/events?show=demo" className="brass">
                see demo runs
              </Link>
            </p>
          ) : null}
        </section>
      </div>
    </>
  );
}

/** Dietary counts and waitlist, so the core outputs show up without opening the event. */
function outputs(run: Run, guests: Guest[]): string {
  const bits: string[] = [];
  if (run.status === "closed" && run.report_text) {
    const diet = (run.report_text.split("Dietary requirements:\n")[1] ?? "").split("\n").filter((l) => /: \d+$/.test(l));
    const wait = (run.report_text.match(/\| WAITLISTED \|/g) ?? []).length;
    bits.push(diet.length ? `Dietary: ${diet.join(", ")}` : "Dietary: none");
    if (wait) bits.push(`${wait} waitlisted`);
  } else if (run.status === "active") {
    const d = new Map<string, number>();
    for (const g of guests) if (g.state === "yes") for (const x of g.dietary ?? []) d.set(x.category, (d.get(x.category) ?? 0) + x.count);
    if (d.size) bits.push(`Dietary so far: ${[...d].map(([k, n]) => `${k} ${n}`).join(", ")}`);
    const over = Math.max(0, counts(run, guests).seatsCommitted - (run.capacity ?? 0));
    if (over > 0) bits.push(`${over} seat${over === 1 ? "" : "s"} over capacity: waitlist at close`);
  }
  return bits.join(" · ");
}

function EventCard({ run, guests }: { run: Run; guests: Guest[] }) {
  let line: React.ReactNode;
  let tag: [string, string];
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
  const extra = outputs(run, guests);
  return (
    <div className="ecard-wrap">
    <Link href={`/events/${run.id}`} className="ecard">
      <span className={`pill ${tag[0]}`}>{tag[1]}</span>
      <span className="ecard-main">
        <b>{run.event_name}</b> <span className="mono tiny sub">{run.event_id}</span>
        <span className="ecard-line">{line}</span>
        {extra ? <span className="ecard-line tiny">{extra}</span> : null}
      </span>
      <span className="sub">→</span>
    </Link>
    {run.status === "closed" ? (
      <a className="ecard-dl" href={`/api/events/${run.id}/xlsx`}>
        ⬇ Excel for caterer
      </a>
    ) : null}
    </div>
  );
}
