import Link from "next/link";
import { Empty, SetupNeeded } from "@/components/ui";
import { getStore, kickTick, setupStatus } from "@/lib/runtime";
import { fmtDateTimeIST } from "@/lib/time";
import { isDemo } from "@/lib/demo";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reports · Basil & Brass" };

function parse(report: string) {
  const total = Number(/Total headcount: (\d+)/.exec(report)?.[1] ?? 0);
  const lines = report.split("\n\n")[0].split("\n");
  const by = (s: string) => lines.filter((l) => l.includes(`| ${s} |`)).length;
  const diet: Record<string, number> = {};
  for (const l of (report.split("Dietary requirements:\n")[1] ?? "").split("\n")) {
    const m = /^(.+): (\d+)$/.exec(l.trim());
    if (m) diet[m[1]] = Number(m[2]);
  }
  return { total, attending: by("ATTENDING"), declined: by("DECLINED"), waitlisted: by("WAITLISTED"), noReply: by("NO_REPLY"), guests: lines.length, diet };
}

export default async function Reports() {
  if (!setupStatus().db) return <SetupNeeded />;
  const store = getStore();
  kickTick();
  const runs = (await store.listRuns(200)).filter((r) => r.status === "closed" && r.report_text && !isDemo(r));
  const parsed = runs.map((r) => ({ r, p: parse(r.report_text!) }));
  const totals = parsed.reduce(
    (a, { r, p }) => ({ seats: a.seats + p.total, cap: a.cap + (r.capacity ?? 0), guests: a.guests + p.guests, replied: a.replied + p.attending + p.declined + p.waitlisted, waitlisted: a.waitlisted + p.waitlisted }),
    { seats: 0, cap: 0, guests: 0, replied: 0, waitlisted: 0 },
  );
  const diet: Record<string, number> = {};
  for (const { p } of parsed) for (const [k, n] of Object.entries(p.diet)) diet[k] = (diet[k] ?? 0) + n;
  return (
    <>
      <h1 className="display" style={{ marginBottom: 20 }}>
        Reports
      </h1>
      {parsed.length === 0 ? (
        <div className="card">
          <Empty title="No final headcounts yet">Closed events and their reports appear here.</Empty>
        </div>
      ) : (
        <>
          <div className="grid g3">
            <div className="card">
              <div className="eyebrow">Headcounts delivered</div>
              <div className="stat">{parsed.length}</div>
            </div>
            <div className="card">
              <div className="eyebrow">Seats filled / capacity</div>
              <div className="stat">
                {totals.seats}
                <span className="sub" style={{ fontSize: 22 }}> / {totals.cap}</span>
              </div>
            </div>
            <div className="card">
              <div className="eyebrow">Guests who answered</div>
              <div className="stat">{totals.guests ? Math.round((totals.replied / totals.guests) * 100) : 0}%</div>
            </div>
          </div>
          <div className="spacer" />
          <div className="grid g-main">
            <div className="card">
              <h2 className="display">Final headcounts</h2>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Event</th>
                      <th>Headcount</th>
                      <th>Waitlisted</th>
                      <th>No reply</th>
                      <th>Closed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parsed.map(({ r, p }) => (
                      <tr key={r.id}>
                        <td>
                          <Link href={`/events/${r.id}`}>
                            <b>{r.event_name}</b>
                          </Link>
                          <div className="id">{r.event_id}</div>
                        </td>
                        <td className="num">
                          {p.total}/{r.capacity}
                        </td>
                        <td>{p.waitlisted}</td>
                        <td>{p.noReply}</td>
                        <td className="small">{fmtDateTimeIST(r.closed_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="card">
              <h2 className="display">Dietary needs, all events</h2>
              {Object.keys(diet).length === 0 ? <p className="sub">None recorded.</p> : null}
              <ul className="legend">
                {Object.entries(diet)
                  .sort((a, b) => b[1] - a[1])
                  .map(([k, n]) => (
                    <li key={k}>
                      <span>{k}</span>
                      <b>{n}</b>
                    </li>
                  ))}
              </ul>
            </div>
          </div>
        </>
      )}
    </>
  );
}
