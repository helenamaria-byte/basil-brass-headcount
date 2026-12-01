import { startRun, type Deps } from "./engine";
import { isValidEmail } from "./parse";
import type { Run } from "./types";

/**
 * "Start the demo": three guests, three cases, about a minute.
 *  - Neha says yes with her husband (both vegetarian).
 *  - Kavya says "maybe", is asked once to confirm, then says yes.
 *  - Rohan (VIP) never replies: two reminders, then an escalation at close.
 *
 * If DEMO_GUEST_EMAILS (three addresses) and DEMO_HOST_EMAIL are set (private server settings, never in the
 * repo), the emails are REAL: the desk emails those inboxes through Gmail, and the guests' replies come back
 * as real emails into the desk mailbox (sent from it as stand-ins, since we can't send as their accounts)
 * and are read over IMAP like any reply. Without them, it uses example.com test addresses and sends nothing.
 */
import { DEMO_EVENT_ID } from "./emails";
export { DEMO_EVENT_ID };

export function isDemo(run: Pick<Run, "event_id">): boolean {
  return run.event_id === DEMO_EVENT_ID;
}

const NAMES: [string, string, boolean][] = [
  ["G001", "Neha Joshi", false],
  ["G002", "Kavya Iyer", false],
  ["G003", "Rohan Mehta", true],
];
const FALLBACK = ["neha.joshi@example.com", "kavya.iyer@example.com", "rohan.mehta@example.com"];

/** [guest, seconds after start, what they write]. Rohan never replies. */
const SCRIPT: [string, number, string][] = [
  ["G001", 4, "Yes! Bringing my husband, we're both vegetarian."],
  ["G002", 6, "maybe, let me check"],
  // Delivered only once the desk has answered Kavya's "maybe" (see processDemoReplies).
  ["G002", 8, "Yes, just me!"],
];

/** Gap and window are in minutes: a reminder every 12 s, RSVPs close after 40 s. */
export const DEMO = { capacity: 3, gap: 0.2, window: 2 / 3, totalSeconds: 40 };

export function demoTargets(): { real: boolean; guests: string[]; host: string } {
  const list = (process.env.DEMO_GUEST_EMAILS ?? "").split(/[,\s;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const host = (process.env.DEMO_HOST_EMAIL ?? "").trim().toLowerCase();
  if (list.length >= 3 && list.slice(0, 3).every(isValidEmail) && new Set(list.slice(0, 3)).size === 3 && isValidEmail(host)) return { real: true, guests: list.slice(0, 3), host };
  return { real: false, guests: FALLBACK, host: "host@example.com" };
}

export async function createDemo(deps: Deps) {
  const t = demoTargets();
  // Keep the database tidy: older finished demo runs are removed (only the latest few stay).
  const old = (await deps.store.listRuns(100)).filter((r) => isDemo(r) && (r.status === "closed" || r.status === "superseded" || r.status === "rejected"));
  for (const r of old.slice(2)) await deps.store.deleteRun(r.id).catch(() => {});
  const { run, guests } = await startRun(
    deps,
    {
      event: {
        event_id: DEMO_EVENT_ID,
        event_name: "Demo dinner (not a real event)",
        venue_capacity: DEMO.capacity,
        host_email: t.host,
        reminder_gap_minutes: DEMO.gap,
        rsvp_window_minutes: DEMO.window,
      },
      guests: NAMES.map(([guest_id, name, vip], i) => ({ guest_id, name, email: t.guests[i], vip, row: i + 2, row_order: i })),
      warnings: [
        t.real
          ? "Demo: emails go only to three sandbox test inboxes set up by the owner, and every one is marked DEMO. The guests' replies are emailed from the desk's own mailbox as stand-ins and read back over IMAP."
          : "Sample event: guests use test addresses and their replies are simulated, so no real email is sent.",
      ],
    },
    "sample (built in)",
  );
  const t0 = new Date(run.started_at!).getTime();
  await deps.store.insertDemoReplies(SCRIPT.map(([guest_id, s, body]) => ({ run_id: run.id, guest_id, body, due_at: new Date(t0 + s * 1000).toISOString() })));
  return { run, guests, real: t.real };
}
