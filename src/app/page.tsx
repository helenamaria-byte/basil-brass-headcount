import Link from "next/link";
import { AutoRefresh, Countdown } from "@/components/client";
import { Empty, Ring, SetupNeeded } from "@/components/ui";
import { getStore, kickTick, setupStatus } from "@/lib/runtime";
import { counts, nextAction } from "@/lib/views";
import { fmtDateTimeIST, fmtTimeIST } from "@/lib/time";
import type { Guest, Message, Run } from "@/lib/types";

export const dynamic = "force-dynamic";

function greeting(): string {
  const h = Number(new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false }));
  return h < 12 ? "Good morning." : h < 17 ? "Good afternoon." : "Good evening.";
}

export default async function Home() {
  if (!setupStatus().db) return <SetupNeeded />;
  const store = getStore();
  kickTick();
  const runs = await store.listRuns(100);
  const live = runs.filter((r) => r.status === "active" || r.status === "closing");
  const liveGuests = new Map<string, Guest[]>();
  await Promise.all(live.map(async (r) => liveGuests.set(r.id, await store.getGuests(r.id))));
  const recent = await store.recentMessages(40);

  const dayAgo = Date.now() - 24 * 3600 * 1000;
  const calls: { kind: "vip" | "blocked" | "escalated"; run: Run; text: string }[] = [];
  for (const r of live) {
    for (const g of liveGuests.get(r.id)!) {
      if (g.vip && (g.state === "pending" || g.state === "clarifying"))
        calls.push({ kind: "vip", run: r, text: `${g.name || g.guest_id} (${g.guest_id}) hasn't given an answer. If they stay silent you get an escalation email at ${fmtTimeIST(r.closes_at)} IST.` });
    }
  }
  for (const r of runs.filter((x) => x.status === "rejected" && new Date(x.created_at).getTime() > dayAgo).slice(0, 3)) {
    calls.push({ kind: "blocked", run: r, text: `${r.errors?.[0]?.message ?? "The file has problems."}${(r.errors?.length ?? 0) > 1 ? ` (+${r.errors!.length - 1} more)` : ""} No guest was emailed.` });
  }
  const escalations = recent.filter((m) => m.kind === "escalation" && m.direction === "out" && new Date(m.created_at).getTime() > dayAgo);
  for (const m of escalations.slice(0, 3)) {
    const r = runs.find((x) => x.id === m.run_id);
    if (r) calls.push({ kind: "escalated", run: r, text: `VIP ${m.guest_id} never replied, so they are not counted. Your call: the escalation email is in your inbox.` });
  }

  const chasing = live.reduce((n, r) => n + liveGuests.get(r.id)!.filter((g) => g.state === "pending" || g.state === "clarifying").length, 0);
  const next = [...live].filter((r) => r.status === "active").sort((a, b) => (a.closes_at ?? "").localeCompare(b.closes_at ?? ""))[0];
  const others = live.filter((r) => r.id !== next?.id);
  const closed = runs.filter((r) => r.status === "closed");
  const allForRate = [...live.flatMap((r) => liveGuests.get(r.id)!)];
  const replied = allForRate.filter((g) => g.first_reply_at).length;
  const overCapacity = closed.filter((r) => {
    const m = /Total headcount: (\d+)/.exec(r.report_text ?? "");
    return m && r.capacity !== null && Number(m[1]) > r.capacity;
  }).length;

  // Summary row: live events only, every number from the database.
  const sum = { invited: 0, seats: 0, capacity: 0, replied: 0, awaiting: 0, vipAwaiting: 0, clarifying: 0, over: 0 };
  let nextReminder: string | null = null;
  for (const r of live) {
    const gs = liveGuests.get(r.id)!;
    const c = counts(r, gs);
    sum.invited += c.guests;
    sum.seats += Math.min(c.seatsCommitted, r.capacity ?? 0);
    sum.capacity += r.capacity ?? 0;
    sum.replied += c.replied;
    sum.awaiting += gs.filter((g) => g.state === "pending").length;
    sum.vipAwaiting += gs.filter((g) => g.state === "pending" && g.vip).length;
    sum.clarifying += c.clarifying;
    if (r.status === "active") sum.over += Math.max(0, c.seatsCommitted - (r.capacity ?? 0));
    const n = nextAction(r, gs);
    if (n.at && n.title.startsWith("Reminder") && (!nextReminder || n.at < nextReminder)) nextReminder = n.at;
  }

  // Recent replies with the desk's answer
  const pairs: { inbound: Message; answer: Message | null }[] = [];
  const inbound = recent.filter((m) => m.direction === "in").slice(0, 3);
  for (const m of inbound) {
    const answer = recent.find((o) => o.direction === "out" && o.in_reply_to === m.smtp_message_id) ?? null;
    pairs.push({ inbound: m, answer });
  }

  return (
    <>
      <AutoRefresh seconds={15} />
      <h1 className="display">{greeting()}</h1>
      <h1 className="display" style={{ color: "#9fb3a5", marginBottom: 28 }}>
        {chasing > 0 ? (
          <>
            The desk is chasing <span className="brass">{chasing} guest{chasing === 1 ? "" : "s"}</span> so you don't have to.
          </>
        ) : live.length > 0 ? (
          <>Every guest has answered. The desk is waiting for the window to close.</>
        ) : (
          <>Upload a guest list and the desk does the chasing.</>
        )}
      </h1>

      <section className="tiles" aria-label="Live events at a glance">
        <div className="tile t-blue">
          <div className="t-label">Guests invited</div>
          <div className="t-num">{sum.invited}</div>
          <div className="t-foot">
            {live.length === 0 ? (
              <Link href="/new">No live events · + New event</Link>
            ) : (
              `across ${live.length} live event${live.length === 1 ? "" : "s"}`
            )}
          </div>
        </div>
        <div className="tile t-green">
          <div className="t-label">Attending</div>
          <div className="t-num">
            {sum.seats}
            <span className="t-of"> / {sum.capacity} seats</span>
          </div>
          <div className="t-foot">{sum.invited ? `${Math.round((sum.replied / sum.invited) * 100)}% have replied` : "no replies yet"}</div>
        </div>
        <div className="tile t-coral">
          <div className="t-label">Awaiting reply</div>
          <div className="t-num">{sum.awaiting}</div>
          <div className="t-foot">
            {sum.vipAwaiting ? `${sum.vipAwaiting} VIP · ` : ""}
            {nextReminder ? (
              <>
                next reminder in <Countdown to={nextReminder} done="now" />
              </>
            ) : sum.awaiting ? (
              "no more reminders before close"
            ) : (
              "everyone has answered"
            )}
          </div>
        </div>
        <div className="tile t-violet">
          <div className="t-label">Needs a look</div>
          <div className="t-num">{sum.clarifying + sum.over}</div>
          <div className="t-foot">
            {sum.clarifying} clarifying · {sum.over ? `${sum.over} seats over capacity (waitlist decided at close)` : "within capacity"}
          </div>
        </div>
      </section>

      <div className="grid g-main">
        <div>
          {next ? (
            <NextEvent run={next} guests={liveGuests.get(next.id)!} />
          ) : (
            <div className="card hero">
              <Empty title="No live events" action={{ href: "/new", label: "+ Upload a guest list" }}>
                Upload one Excel file per event. Invitations go out straight away, and the host gets the final headcount when RSVPs close.
              </Empty>
            </div>
          )}
        </div>
        <div>
          <div className="eyebrow brass" style={{ marginBottom: 12 }}>
            Needs your call · {calls.length}
          </div>
          <div className="stack">
            {calls.length === 0 ? <div className="card sub">Nothing needs you right now.</div> : null}
            {calls.slice(0, 4).map((c, i) => (
              <div key={i} className={`card ${c.kind === "blocked" ? "danger" : "alert"}`}>
                <div className={c.kind === "blocked" ? "coral" : "brass"} style={{ fontWeight: 600, marginBottom: 6 }}>
                  {c.kind === "vip" ? "♛ VIP silent" : c.kind === "escalated" ? "♛ VIP escalated" : "⚠ File blocked"} · {c.run.event_name || c.run.event_id}
                </div>
                <div className="sub" style={{ color: "var(--ink-2)" }}>{c.text}</div>
                <div style={{ marginTop: 12 }}>
                  <Link className={`btn small ${c.kind === "blocked" ? "coral" : "ghost"}`} href={c.kind === "blocked" ? `/events/${c.run.id}` : `/events/${c.run.id}`}>
                    {c.kind === "blocked" ? "See problems →" : "Open event →"}
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="spacer" />
      <div className="grid g3">
        <div className="card">
          <div className="eyebrow">Headcounts delivered</div>
          <div className="stat">{closed.length}</div>
        </div>
        <div className="card">
          <div className="eyebrow">Guests replied (live events)</div>
          <div className="stat">{allForRate.length ? `${Math.round((replied / allForRate.length) * 100)}%` : "—"}</div>
        </div>
        <div className="card">
          <div className="eyebrow">Final counts over capacity</div>
          <div className="stat">{overCapacity}</div>
        </div>
      </div>

      <div className="spacer" />
      <div className="grid g-main">
        <div>
          <h2 className="display" style={{ marginBottom: 14 }}>Also live</h2>
          <div className="stack">
            {others.length === 0 ? <div className="card sub">No other live events.</div> : null}
            {others.map((r) => {
              const c = counts(r, liveGuests.get(r.id)!);
              return (
                <Link key={r.id} href={`/events/${r.id}`} className="card event-row" style={{ display: "grid" }}>
                  <div>
                    <div className="mono brass tiny">
                      {r.event_id}
                      {c.vipSilent ? <span className="sub"> · {c.vipSilent} VIP silent</span> : null}
                    </div>
                    <div className="display" style={{ fontSize: 21 }}>{r.event_name}</div>
                    <div className="bar" style={{ marginTop: 10 }}>
                      <i style={{ width: `${r.capacity ? Math.min(100, (c.seatsCommitted / r.capacity) * 100) : 0}%` }} />
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div className="display" style={{ fontSize: 24 }}>
                      {r.status === "closing" ? "closing" : <Countdown to={r.closes_at!} />}
                    </div>
                    <div className="sub small">
                      {c.seatsCommitted}/{r.capacity} seats
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
        <div className="card">
          <div className="card-head">
            <h2 className="display">Every reply gets an answer</h2>
            <span className="pill green">live</span>
          </div>
          {pairs.length === 0 ? <p className="sub">Guest replies and the desk's answers appear here.</p> : null}
          <div className="thread">
            {pairs.map(({ inbound: m, answer }) => (
              <div key={m.id} className="thread">
                <div className="meta">
                  {m.guest_id} · {fmtTimeIST(m.sent_at ?? m.created_at)}
                </div>
                <div className="bubble guest">“{(m.body_text || "(empty)").slice(0, 160)}”</div>
                {answer ? (
                  <>
                    <div className="meta right">The desk · {fmtTimeIST(answer.sent_at ?? answer.created_at)}</div>
                    <div className="bubble desk">{answer.body_text.split("\n\n").find((p) => !/^(Hi|Hello)\b/.test(p))?.slice(0, 200) ?? answer.body_text.slice(0, 200)}</div>
                  </>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function NextEvent({ run, guests }: { run: Run; guests: Guest[] }) {
  const c = counts(run, guests);
  return (
    <Link href={`/events/${run.id}`} className="card hero" style={{ display: "block" }}>
      <div className="row between">
        <span className="eyebrow green">● Closing next</span>
        <span className="mono brass tiny">{run.event_id}</span>
      </div>
      <div className="row" style={{ marginTop: 18, gap: 28, alignItems: "center" }}>
        <Ring value={c.seatsCommitted} max={run.capacity ?? 0} size={180} stroke={16}>
          <div>
            <b style={{ fontSize: 44 }}>{c.seatsCommitted}</b>
            <span className="sub">of {run.capacity} seats</span>
          </div>
        </Ring>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="display" style={{ fontSize: 34, lineHeight: 1.1 }}>{run.event_name}</div>
          <div className="sub">RSVPs close {fmtDateTimeIST(run.closes_at)}</div>
          <div className="eyebrow" style={{ marginTop: 16 }}>Window closes in</div>
          <Countdown to={run.closes_at!} className="big" />
        </div>
      </div>
      <div className="chips" style={{ marginTop: 20 }}>
        <span className="pill green">{c.attending} attending</span>
        <span className="pill coral">
          {c.awaiting} awaiting{c.vipSilent ? ` · ${c.vipSilent} VIP` : ""}
        </span>
        {c.clarifying ? <span className="pill blue">{c.clarifying} clarifying</span> : null}
        <span className="pill grey">{c.replied} replied</span>
      </div>
    </Link>
  );
}
