import { authorizedCron, errorJson, handler, json } from "@/lib/api";
import { runTick } from "@/lib/runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Scheduler entry: pg_cron every minute, GitHub Actions every 5 minutes. Needs the x-cron-secret header. */
const run = handler(async (req: Request) => {
  if (!authorizedCron(req)) return errorJson(401, "Missing or wrong x-cron-secret header.");
  const summary = await runTick({ lazy: false });
  return json({ ok: true, ...summary });
});

export const POST = run;
export const GET = run;
