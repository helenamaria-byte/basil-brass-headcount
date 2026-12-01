import { errorJson, handler, json } from "@/lib/api";
import { getStore, kickTick } from "@/lib/runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The exact final report text (the same bytes as the host email body), as text/plain.
 * Add ?format=json (or Accept: application/json) for {report: "..."}.
 */
export const GET = handler(async (req: Request, ctx: { params: Promise<{ runId: string }> }) => {
  const { runId } = await ctx.params;
  const run = await getStore().getRun(runId);
  kickTick();
  if (!run) return errorJson(404, `No event run with id '${runId}'.`);
  if (run.status === "rejected") return errorJson(409, "This upload was rejected, so there is no report.", { errors: run.errors ?? [] });
  if (!run.report_text) return errorJson(409, "RSVPs have not closed yet; the report is not ready.", { status: run.status, closesAt: run.closes_at });
  const wantsJson = new URL(req.url).searchParams.get("format") === "json" || (req.headers.get("accept") ?? "").includes("application/json");
  if (wantsJson) return json({ runId: run.id, eventId: run.event_id, subject: `[${run.event_id}] Final headcount`, status: run.status, report: run.report_text });
  return new Response(run.report_text, { status: 200, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
});
