import Link from "next/link";
import { config } from "@/lib/config";

export const metadata = { title: "How it works · Basil & Brass" };

const RULES: [string, string][] = [
  ["Upload", "A valid file starts straight away: no Send button. The RSVP window opens the moment the file is accepted."],
  ["Bad file", "Nothing goes to any guest. Every problem is listed at once with its sheet, row and how to fix it, and the host is emailed the same list if the host address works."],
  ["Invitation", "One email per guest, greeting them by name and asking: coming? bringing anyone? any dietary needs? Every subject starts with the event ID, like [EV-01]."],
  ["Reminders", `Only guests who haven't replied at all. Reminder 1 after the gap, reminder 2 after twice the gap, never more than ${config.MAX_REMINDERS}, and never after RSVPs close. If the gap is as long as the window, there are none.`],
  ["Clear yes", "Seats and dietary needs are noted and the guest gets an answer in the same thread. Their seat is confirmed when RSVPs close."],
  ["Clear no", "Marked declined. The desk never emails them again, not even a reply."],
  ["Stop emailing me", "Contact stops for good. Counted as declined, unless the same message clearly says they're coming."],
  ["Maybe / unclear", "One clarifying email, and no more reminders. Still unclear after that → counted as not attending. Never answered the clarifying email → no reply."],
  ["Changes of mind", "The latest clear answer wins. Seat order uses the time of the reply that made them a yes."],
  ["Out-of-office", "Ignored: it isn't an answer, so reminders carry on."],
  ["Reply after close", "Logged, not counted, nothing sent."],
  ["Seating", "VIP parties first, then everyone else in the order they said yes. A party is never split, and smaller parties further down still fill free seats. Capacity is never exceeded."],
  ["Didn't fit", "Told clearly they're on the waitlist and don't have a seat."],
  ["Silent VIP", "Not counted. The host gets a separate ESCALATION email the moment RSVPs close, before the final report."],
  ["Same event uploaded again", "The newer upload takes over; the older one stops emailing."],
  ["Caterer", "Never contacted. The host checks the number and passes it on (Copy for caterer)."],
];

export default function How() {
  return (
    <div className="col">
      <div className="intro">
        <Link href="/" className="back">
          ← Home
        </Link>
        <h1 className="display">How the desk works</h1>
        <p className="lead">You upload one list. The desk does four jobs, then hands you one number.</p>
      </div>

      <section className="how" aria-label="The four jobs">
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
            A VIP who never replied (like G004) also gets you a separate <span className="mono">ESCALATION [G004]</span> email first.
          </p>
        </figure>
      </section>

      <section>
        <h2 className="section-title">Every rule, in plain words</h2>
        <div className="card" style={{ padding: 0 }}>
          <table>
            <tbody>
              {RULES.map(([k, v]) => (
                <tr key={k}>
                  <td style={{ width: "28%", fontWeight: 600 }}>{k}</td>
                  <td className="small" style={{ color: "var(--ink-2)" }}>
                    {v}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="section-title">The file</h2>
        <p className="small" style={{ color: "var(--ink-2)" }}>
          Sheet <b>Guests</b>: guest_id, name, email, vip. Sheet <b>Event</b> (one row): event_id, event_name, venue_capacity, host_email, reminder_gap_minutes, rsvp_window_minutes. Up to{" "}
          {config.MAX_GUESTS} guests and 5 MB.{" "}
          <a className="brass" href="/BasilBrass_Input_Template.xlsx" download>
            Download the template
          </a>
        </p>
      </section>
    </div>
  );
}
