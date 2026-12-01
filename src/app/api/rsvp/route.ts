import { errorJson, handler, json } from "@/lib/api";
import { makeDeps } from "@/lib/runtime";
import { submitRsvp, tokenOk } from "@/lib/rsvp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Takes the answer a guest chose on their personal RSVP page (signed link, no login). */
export const POST = handler(async (req: Request) => {
  let b: any;
  try {
    b = await req.json();
  } catch {
    return errorJson(400, "Couldn't read that answer. Please try again.");
  }
  const gid = String(b?.gid ?? "");
  if (!tokenOk(gid, String(b?.t ?? ""))) return errorJson(403, "This link isn't valid. Please use the button in your invitation email.");
  const deps = makeDeps();
  try {
    const r = await submitRsvp(deps, gid, { answer: b.answer, plus: Number(b.plus) || 0, diet: Array.isArray(b.diet) ? b.diet.slice(0, 8) : [] });
    if (!r.ok) return errorJson(r.status, r.error);
    return json({ ok: true, seats: r.seats, summary: r.summary });
  } finally {
    await deps.mailer.close?.().catch(() => {});
  }
});
