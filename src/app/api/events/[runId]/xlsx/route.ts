import { errorJson, handler } from "@/lib/api";
import { buildCatererWorkbook } from "@/lib/export";
import { getStore } from "@/lib/runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Excel summary for the caterer: headcount, dietary counts, attending guests (no emails). Draft until RSVPs close. */
export const GET = handler(async (_req: Request, ctx: { params: Promise<{ runId: string }> }) => {
  const { runId } = await ctx.params;
  const store = getStore();
  const run = await store.getRun(runId);
  if (!run) return errorJson(404, `No event run with id '${runId}'.`);
  if (run.status === "rejected") return errorJson(409, "This upload was rejected, so there is nothing to export.");
  const out = buildCatererWorkbook(run, await store.getGuests(run.id));
  return new Response(out.buffer as BodyInit, {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${out.fileName}"`,
      "cache-control": "no-store",
    },
  });
});
