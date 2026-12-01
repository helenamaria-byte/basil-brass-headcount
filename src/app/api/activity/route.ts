import { handler, json } from "@/lib/api";
import { getStore, kickTick } from "@/lib/runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Every send, receive and decision across all events, newest first. */
export const GET = handler(async (req: Request) => {
  const store = getStore();
  const limit = Math.min(500, Math.max(1, Number(new URL(req.url).searchParams.get("limit") ?? 200) || 200));
  const [logs, lastTick] = await Promise.all([store.getLogs(null, limit), store.lastTickAt()]);
  kickTick();
  return json({ lastTickAt: lastTick, activity: logs });
});
