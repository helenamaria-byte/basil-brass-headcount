import Link from "next/link";
import { AutoRefresh } from "@/components/client";
import { SetupNeeded } from "@/components/ui";
import { commitSha, getStore, kickTick, setupStatus } from "@/lib/runtime";
import { fmtDateTimeIST, fmtTimeIST } from "@/lib/time";

export const dynamic = "force-dynamic";
export const metadata = { title: "Activity · Basil & Brass" };

export default async function Status() {
  const setup = setupStatus();
  if (!setup.db) return <SetupNeeded />;
  const store = getStore();
  kickTick();
  const [logs, lastTick, runs] = await Promise.all([store.getLogs(null, 300), store.lastTickAt(), store.listRuns(200)]);
  const names = new Map(runs.map((r) => [r.id, r.event_id]));
  const age = lastTick ? Math.round((Date.now() - new Date(lastTick).getTime()) / 1000) : null;
  return (
    <>
      <AutoRefresh seconds={10} />
      <h1 className="display" style={{ marginBottom: 20 }}>
        Activity &amp; scheduler
      </h1>
      <div className="grid g3">
        <div className="card">
          <div className="eyebrow">Last scheduler tick</div>
          <div className="stat" style={{ fontSize: 34 }}>{age === null ? "never" : age < 90 ? `${age}s ago` : fmtTimeIST(lastTick)}</div>
          <div className="sub small">pg_cron every minute · GitHub Actions every 5 min · plus a nudge on every page view</div>
        </div>
        <div className="card">
          <div className="eyebrow">Connections</div>
          <ul className="check small" style={{ marginTop: 8 }}>
            <li className={setup.db ? "" : "bad"}>Database</li>
            <li className={setup.mail ? "" : "bad"}>Gmail (send + read replies)</li>
            <li className={setup.llm ? "" : "warn"}>Gemini reply reader {setup.llm ? "" : "(rule fallback only)"}</li>
          </ul>
        </div>
        <div className="card">
          <div className="eyebrow">Deployed commit</div>
          <div className="mono" style={{ fontSize: 18, marginTop: 8, wordBreak: "break-all" }}>{commitSha().slice(0, 12)}</div>
          <div className="sub small">
            <Link href="/api/health">/api/health</Link>
          </div>
        </div>
      </div>
      <div className="spacer" />
      <div className="card">
        <h2 className="display">Every send, receive and decision</h2>
        {logs.length === 0 ? <p className="sub">Nothing has happened yet.</p> : null}
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time (IST)</th>
                <th>Event</th>
                <th>What happened</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="small" style={{ whiteSpace: "nowrap" }}>{fmtDateTimeIST(l.at).replace(" IST", "")}</td>
                  <td className="small">{l.run_id ? <Link href={`/events/${l.run_id}`} className="mono brass">{names.get(l.run_id) ?? "event"}</Link> : <span className="sub">—</span>}</td>
                  <td className="small">
                    <span className="sub mono tiny">{l.type}</span> {l.detail}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
