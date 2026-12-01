import { handler, json } from "@/lib/api";
import { createDemo, DEMO_EVENT_ID } from "@/lib/demo";
import { waitUntil } from "@vercel/functions";
import { getStore, kickTick, makeDeps, runDemoLoop } from "@/lib/runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** A new demo can start at most this often, so a public button can't flood the test inboxes. */
const COOLDOWN_MS = 2 * 60 * 1000;

/**
 * Starts the built-in demo. If one is live, or one started in the last two minutes, you get that one back.
 * With the private DEMO_* settings it sends real emails to those three inboxes; otherwise nothing is sent.
 */
export const POST = handler(async () => {
  const store = getStore();
  const recent = (await store.listRuns(20)).find((r) => r.event_id === DEMO_EVENT_ID && (r.status === "active" || r.status === "closing" || Date.now() - new Date(r.created_at).getTime() < COOLDOWN_MS));
  if (recent) return json({ runId: recent.id, eventId: recent.event_id, status: recent.status, closesAt: recent.closes_at, reused: true });
  const { run, guests, real } = await createDemo(makeDeps());
  // The demo drives itself from here: a tight background loop (about a tick a second) until it closes.
  try {
    waitUntil(runDemoLoop(run.id));
  } catch {
    kickTick({ lazy: false, retryIfBusy: true });
  }
  return json({ runId: run.id, eventId: run.event_id, status: "active", closesAt: run.closes_at, guests: guests.length, realEmails: real, reused: false }, 201);
});
