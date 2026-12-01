import Link from "next/link";
import { Upload } from "./Upload";

export const metadata = { title: "New event · Basil & Brass" };

export default function NewEvent() {
  return (
    <>
      <Link href="/" className="back">
        ← Home
      </Link>
      <h1 className="display" style={{ marginBottom: 8 }}>
        New event
      </h1>
      <p className="sub" style={{ marginTop: 0, maxWidth: 680 }}>
        Upload the guest list. The desk checks the whole file first. If it's valid, invitations go out straight away; if not, nothing is sent and you see exactly what to fix.
      </p>
      <div className="grid g-main" style={{ marginTop: 20 }}>
        <Upload />
        <div className="stack">
          <div className="card">
            <h2 className="display">What the file needs</h2>
            <ul className="check small">
              <li>
                Sheet <b>Guests</b>: guest_id, name, email, vip (Yes/No)
              </li>
              <li>
                Sheet <b>Event</b> (one row): event_id, event_name, venue_capacity, host_email, reminder_gap_minutes, rsvp_window_minutes
              </li>
              <li>Every guest has a unique ID and their own email address</li>
              <li>Capacity, gap and window are numbers above 0</li>
            </ul>
            <p style={{ marginBottom: 0 }}>
              <a className="btn ghost small" href="/BasilBrass_Input_Template.xlsx" download>
                Download the template
              </a>
            </p>
          </div>
          <div className="card">
            <h2 className="display">What happens next</h2>
            <ol className="small" style={{ paddingLeft: 18, margin: 0, color: "var(--ink-2)", display: "grid", gap: 6 }}>
              <li>Every guest gets one invitation, asking: coming? bringing anyone? dietary needs?</li>
              <li>Non-repliers get up to two reminders. Decliners and opt-outs are never emailed again.</li>
              <li>Every reply gets an answer; unclear ones get one clarifying question.</li>
              <li>When the window closes: VIPs first, then by reply time, never over capacity. Waitlisted guests are told.</li>
              <li>The host gets the final headcount and any VIP escalations. The caterer is never contacted.</li>
            </ol>
          </div>
        </div>
      </div>
    </>
  );
}
