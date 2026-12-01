import { handler, json } from "@/lib/api";
import { createDemo, DEMO_EVENT_ID } from "@/lib/demo";
import { getStore, kickTick, makeDeps } from "@/lib/runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Starts the built-in sample event (test addresses, simulated replies, nothing really emailed).
 * Only one runs at a time: if one is live, you get that one back.
 */
export const POST = handler(async () => {
  const store = getStore();
  const live = (await store.liveRuns()).find((r) => r.event_id === DEMO_EVENT_ID);
  if (live) return json({ runId: live.id, eventId: live.event_id, status: live.status, closesAt: live.closes_at, reused: true });
  const { run, guests } = await createDemo(makeDeps());
  kickTick({ lazy: false, retryIfBusy: true });
  return json({ runId: run.id, eventId: run.event_id, status: "active", closesAt: run.closes_at, guests: guests.length, reused: false }, 201);
});
