import Link from "next/link";
import { Empty, SetupNeeded, StatusPill, Vip } from "@/components/ui";
import { getStore, kickTick, setupStatus } from "@/lib/runtime";
import { guestLabel } from "@/lib/views";
import { isDemo } from "@/lib/demo";
import type { Run } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Guests · Basil & Brass" };

export default async function Guests({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  if (!setupStatus().db) return <SetupNeeded />;
  const { q = "" } = await searchParams;
  const store = getStore();
  kickTick();
  const runs = (await store.listRuns(60)).filter((r) => r.status !== "rejected" && r.status !== "superseded" && !isDemo(r)).slice(0, 30);
  const byRun = new Map<string, Run>(runs.map((r) => [r.id, r]));
  const all = (await Promise.all(runs.map((r) => store.getGuests(r.id)))).flat();
  const needle = q.trim().toLowerCase();
  const rows = needle ? all.filter((g) => [g.name, g.email, g.guest_id].some((s) => s.toLowerCase().includes(needle))) : all;
  return (
    <>
      <h1 className="display" style={{ marginBottom: 6 }}>
        Guests
      </h1>
      <p className="sub" style={{ marginTop: 0 }}>
        Everyone across your recent events, with where each conversation stands.
      </p>
      <form className="row" style={{ margin: "12px 0 20px" }}>
        <input
          name="q"
          defaultValue={q}
          placeholder="Search name, email or ID"
          aria-label="Search guests"
          style={{ flex: 1, maxWidth: 420, padding: "10px 14px", borderRadius: 999, border: "1px solid var(--line-2)", background: "var(--bg-2)", color: "var(--ink)" }}
        />
        <button className="btn ghost small" type="submit">
          Search
        </button>
      </form>
      {rows.length === 0 ? (
        <div className="card">
          <Empty title={needle ? "No guest matches that search" : "No guests yet"} action={needle ? undefined : { href: "/new", label: "Upload a guest list" }} />
        </div>
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Guest</th>
                  <th>Event</th>
                  <th>Status</th>
                  <th>Seats</th>
                  <th>Latest words</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 500).map((g) => {
                  const r = byRun.get(g.run_id)!;
                  const label = guestLabel(g, r);
                  return (
                    <tr key={g.id}>
                      <td>
                        <b>{g.name || "(no name)"}</b> {g.vip ? <Vip /> : null}
                        <div className="id">
                          {g.guest_id} · {g.email}
                        </div>
                      </td>
                      <td>
                        <Link href={`/events/${r.id}?guest=${encodeURIComponent(g.guest_id)}`}>{r.event_name}</Link>
                        <div className="id">{r.event_id}</div>
                      </td>
                      <td>
                        <StatusPill label={label} />
                      </td>
                      <td className="num">{label === "Attending" ? g.final_seats ?? 1 + g.plus_ones : 0}</td>
                      <td className="words">{g.last_reply_text ? `“${g.last_reply_text.slice(0, 120)}”` : <span className="sub">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
