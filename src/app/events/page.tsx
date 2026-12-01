import Link from "next/link";
import { AutoRefresh, Countdown } from "@/components/client";
import { Empty, RunStatusPill, SetupNeeded } from "@/components/ui";
import { getStore, kickTick, setupStatus } from "@/lib/runtime";
import { fmtDateTimeIST } from "@/lib/time";
import { counts } from "@/lib/views";

export const dynamic = "force-dynamic";
export const metadata = { title: "Events · Basil & Brass" };

export default async function Events() {
  if (!setupStatus().db) return <SetupNeeded />;
  const store = getStore();
  kickTick();
  const runs = await store.listRuns(100);
  const withCounts = await Promise.all(
    runs.map(async (r) => ({ r, c: r.status === "rejected" ? null : counts(r, await store.getGuests(r.id)) })),
  );
  return (
    <>
      <AutoRefresh seconds={15} />
      <div className="row between" style={{ marginBottom: 20 }}>
        <h1 className="display">Events</h1>
        <Link href="/new" className="btn brass">
          + New event
        </Link>
      </div>
      {runs.length === 0 ? (
        <div className="card">
          <Empty title="No events yet" action={{ href: "/new", label: "Upload a guest list" }}>
            Each upload becomes an event here: live while RSVPs are open, then closed with its final headcount.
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
                  <th>Guests</th>
                  <th>Seats</th>
                  <th>Replied</th>
                  <th>Closes / closed</th>
                </tr>
              </thead>
              <tbody>
                {withCounts.map(({ r, c }) => (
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
                    <td className="num">{c ? c.guests : "—"}</td>
                    <td className="num">{c ? `${c.seatsCommitted}/${r.capacity}` : "—"}</td>
                    <td>{c ? `${c.replied}/${c.guests}` : `${r.errors?.length ?? 0} problem(s)`}</td>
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
