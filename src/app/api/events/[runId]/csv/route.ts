import { errorJson, handler } from "@/lib/api";
import { getStore } from "@/lib/runtime";
import { loadRunView } from "@/lib/views";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function cell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // no formula injection when opened in Excel
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const GET = handler(async (_req: Request, ctx: { params: Promise<{ runId: string }> }) => {
  const { runId } = await ctx.params;
  const v = await loadRunView(getStore(), runId);
  if (!v) return errorJson(404, `No event run with id '${runId}'.`);
  const header = ["guest_id", "name", "email", "vip", "status", "seats", "dietary", "their_words"];
  const lines = [header.join(",")];
  for (const g of v.guests) lines.push([g.guest_id, g.name, g.email, g.vip ? "Yes" : "No", g.label, g.seats, g.diet, g.words ?? ""].map(cell).join(","));
  const name = `${v.run.event_id.replace(/[^A-Za-z0-9_-]/g, "_")}_headcount.csv`;
  return new Response("﻿" + lines.join("\r\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" },
  });
});
