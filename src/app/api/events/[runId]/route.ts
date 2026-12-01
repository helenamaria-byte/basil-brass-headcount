import { errorJson, handler, json } from "@/lib/api";
import { getStore, kickTick } from "@/lib/runtime";
import { loadRunView, runJson } from "@/lib/views";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = handler(async (_req: Request, ctx: { params: Promise<{ runId: string }> }) => {
  const { runId } = await ctx.params;
  const v = await loadRunView(getStore(), runId);
  kickTick();
  if (!v) return errorJson(404, `No event run with id '${runId}'.`);
  return json(runJson(v));
});
