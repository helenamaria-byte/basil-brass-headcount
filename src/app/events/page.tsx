import Link from "next/link";
import { AutoRefresh, Countdown } from "@/components/client";
import { Empty, RunStatusPill, SetupNeeded } from "@/components/ui";
import { getStore, kickTick, setupStatus } from "@/lib/runtime";
import { fmtDateTimeIST } from "@/lib/time";
import { counts } from "@/lib/views";

export const dynamic = "force-dynamic";
export const metadata = { title: "Events · Basil & Brass" };

/** One plain list of your events, newest first. Replaced uploads and blocked files are not events, so they aren't listed. */
export default async function Events() {
  if (!setupStatus().db) return <SetupNeeded />;
  const store = getStore();
  kickTick();
  const runs = (await store.listRuns(100)).filter((r) => r.status === "active" || r.status === "closing" || r.status === "closed");
  const rows = await Promise.all(runs.map(async (r) => ({ r, c: counts(r, await store.getGuests(r.id)) })));
  return (
    <>
      <AutoRefresh seconds={15} />
      <div className="row between" style={{ marginBottom: 16 }}>
        <h1 className="display">Events</h1>
        <Link href="/#upload" className="btn brass">
          + New event
        </Link>
      </div>
      {rows.length === 0 ? (
        <div className="card">
          <Empty title="No events yet" action={{ href: "/#upload", label: "Upload a guest list" }}>
            Each upload becomes an event here: live while RSVPs are open, then done with its final headcount.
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
                  <th>Closes / closed</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ r, c }) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/events/${r.id}`}>
                        <b>{r.event_name}</b>
                      </Link>
                      <div className="id">{r.event_id}</div>
                    </td>
                    <td>
                      <RunStatusPill status={r.status} />
                    </td>
                    <td className="num">{c.seatsCommitted === 0 && r.status === "closed" ? `0/${r.capacity}` : `${Math.min(c.seatsCommitted, r.capacity ?? 0)}/${r.capacity}`}</td>
                    <td>
                      {c.replied}/{c.guests}
                    </td>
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
