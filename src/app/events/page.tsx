import Link from "next/link";
import { AutoRefresh, Countdown } from "@/components/client";
import { Empty, RunStatusPill, SetupNeeded } from "@/components/ui";
import { getStore, kickTick, setupStatus } from "@/lib/runtime";
import { fmtDateTimeIST } from "@/lib/time";
import { counts } from "@/lib/views";
import { isDemo } from "@/lib/demo";
import type { Run } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Events · Basil & Brass" };

/** Demo runs are test data: every filter except "Demo" leaves them out. */
const FILTERS: Record<string, (r: Run) => boolean> = {
  all: (r) => !isDemo(r),
  live: (r) => !isDemo(r) && (r.status === "active" || r.status === "closing"),
  done: (r) => !isDemo(r) && r.status === "closed",
  blocked: (r) => !isDemo(r) && r.status === "rejected",
  replaced: (r) => !isDemo(r) && r.status === "superseded",
  demo: (r) => isDemo(r),
};

export default async function Events({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  if (!setupStatus().db) return <SetupNeeded />;
  const { show = "all" } = await searchParams;
  const f = FILTERS[show] ? show : "all";
  const store = getStore();
  kickTick();
  const runs = await store.listRuns(100);
  const rows = await Promise.all(runs.filter((r) => FILTERS[f](r)).map(async (r) => ({ r, c: r.status === "rejected" ? null : counts(r, await store.getGuests(r.id)) })));
  const n = (k: string) => runs.filter((r) => FILTERS[k](r)).length;
  return (
    <>
      <AutoRefresh seconds={15} />
      <div className="row between" style={{ marginBottom: 16 }}>
        <h1 className="display">Events</h1>
        <Link href="/#upload" className="btn brass">
          + New event
        </Link>
      </div>
      <div className="chips" style={{ marginBottom: 16 }}>
        {[
          ["all", "All"],
          ["live", "Live"],
          ["done", "Done"],
          ["blocked", "Blocked files"],
          ["replaced", "Replaced"],
          ["demo", "Demo runs"],
        ].map(([k, label]) => (
          <Link key={k} href={`?show=${k}`} className={`chip ${f === k ? "on" : ""}`}>
            {label} {n(k)}
          </Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <div className="card">
          <Empty title="Nothing here yet" action={{ href: "/#upload", label: "Upload a guest list" }}>
            Each upload becomes an event: live while RSVPs are open, then done with its final headcount.
          </Empty>
        </div>
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Status</th>
                  <th>Seats</th>
                  <th>Replied</th>
                  <th>Coming · out · asked · waiting</th>
                  <th>VIPs silent</th>
                  <th>Closes / closed</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ r, c }) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/events/${r.id}`}>
                        <b>{r.status === "rejected" ? r.file_name ?? r.event_name : r.event_name}</b>
                      </Link>
                      <div className="id">{r.event_id}</div>
                    </td>
                    <td>
                      <RunStatusPill status={r.status} />
                    </td>
                    <td className="num">{c ? `${Math.min(c.seatsCommitted, r.capacity ?? 0)}/${r.capacity}` : "—"}</td>
                    <td>{c ? `${c.replied}/${c.guests}` : `${r.errors?.length ?? 0} problem(s)`}</td>
                    <td className="small">{c ? `${c.attending} · ${c.declined} · ${c.clarifying} · ${c.awaiting}` : "—"}</td>
                    <td>{c?.vipSilent ? <span className="coral">{c.vipSilent}</span> : "—"}</td>
                    <td className="small">
                      {r.status === "active" && r.closes_at ? (
                        <>
                          in <Countdown to={r.closes_at} />
                        </>
                      ) : (
                        fmtDateTimeIST(r.closed_at ?? r.created_at)
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
