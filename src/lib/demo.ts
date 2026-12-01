import { startRun, type Deps } from "./engine";
import type { Run } from "./types";

/**
 * "Try a sample event": a short dinner with eight guests on test addresses (example.com),
 * so nothing is ever really emailed. Their replies are scripted and arrive over about two
 * minutes; each one goes through the real pipeline (Gemini reading, clarify, seating, report).
 */
export const DEMO_EVENT_ID = "SAMPLE";

export function isDemo(run: Pick<Run, "event_id">): boolean {
  return run.event_id === DEMO_EVENT_ID;
}

const GUESTS: [string, string, string, boolean][] = [
  ["G001", "Neha Joshi", "neha.joshi@example.com", true],
  ["G002", "Arjun Rao", "arjun.rao@example.com", false],
  ["G003", "Kavya Iyer", "kavya.iyer@example.com", false],
  ["G004", "Rohan Mehta", "rohan.mehta@example.com", true],
  ["G005", "Sana Sheikh", "sana.sheikh@example.com", false],
  ["G006", "Vikram Nair", "vikram.nair@example.com", false],
  ["G007", "Priya Kulkarni", "priya.kulkarni@example.com", false],
  ["G008", "Dev Malhotra", "dev.malhotra@example.com", false],
];

/** [guest, seconds after start, what they write]. Rohan (VIP) never replies. */
const SCRIPT: [string, number, string][] = [
  ["G001", 12, "Yes! Bringing my husband, we're both vegetarian."],
  ["G002", 22, "Sorry, can't make it, I'm travelling that week."],
  ["G003", 30, "maybe, let me check"],
  ["G005", 42, "Me + two colleagues, one of them is Jain."],
  ["G006", 52, "Please stop emailing me."],
  ["G007", 64, "haan aa raha hoon, wife ke saath"],
  ["G008", 74, "I am out of the office until Monday with limited access to email."],
  ["G003", 90, "Yes, just me!"],
];

/** Gap and window are in minutes: 30 s between reminders, RSVPs close after 2 min 30 s. */
export const DEMO = { capacity: 7, gap: 0.5, window: 2.5, totalSeconds: 150 };

export async function createDemo(deps: Deps) {
  const { run, guests } = await startRun(
    deps,
    {
      event: {
        event_id: DEMO_EVENT_ID,
        event_name: "Sample dinner",
        venue_capacity: DEMO.capacity,
        host_email: "host@example.com",
        reminder_gap_minutes: DEMO.gap,
        rsvp_window_minutes: DEMO.window,
      },
      guests: GUESTS.map(([guest_id, name, email, vip], i) => ({ guest_id, name, email, vip, row: i + 2, row_order: i })),
      warnings: ["Sample event: guests use test addresses and their replies are simulated, so no real email is sent."],
    },
    "sample (built in)",
  );
  const t0 = new Date(run.started_at!).getTime();
  await deps.store.insertDemoReplies(SCRIPT.map(([guest_id, s, body]) => ({ run_id: run.id, guest_id, body, due_at: new Date(t0 + s * 1000).toISOString() })));
  return { run, guests };
}
