import { timingSafeEqual } from "node:crypto";
import { config, type DietaryCategory } from "./config";
import { rsvpToken } from "./emails";
import { handleInbound, type Deps } from "./engine";
import type { Classification, DietaryItem } from "./types";

export function tokenOk(gid: string, t: string | null | undefined): boolean {
  const want = rsvpToken(gid);
  if (!want || !t || t.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(t), Buffer.from(want));
}

export interface RsvpAnswer {
  answer: "yes" | "no";
  plus: number;
  diet: { category: string; count: number }[];
}

export type RsvpResult = { ok: true; seats: number; summary: string } | { ok: false; status: number; error: string };

/**
 * An answer chosen on the RSVP page. It is already structured, so it goes into the same pipeline as an
 * emailed reply (recorded, shown in the app, acknowledged by email) without being read by a model.
 */
export async function submitRsvp(deps: Deps, gid: string, a: RsvpAnswer): Promise<RsvpResult> {
  const guest = await deps.store.getGuestById(gid);
  if (!guest) return { ok: false, status: 404, error: "This link isn't valid." };
  const run = await deps.store.getRun(guest.run_id);
  if (!run) return { ok: false, status: 404, error: "This event no longer exists." };
  if (run.status !== "active" || (run.closes_at && deps.now() >= new Date(run.closes_at)))
    return { ok: false, status: 409, error: "RSVPs for this event have closed, so we can't take a new answer." };
  if (a.answer !== "yes" && a.answer !== "no") return { ok: false, status: 400, error: "Please choose yes or no." };

  const plus = a.answer === "yes" ? Math.max(0, Math.min(config.MAX_PLUS_ONES, Math.floor(Number(a.plus) || 0))) : 0;
  const party = 1 + plus;
  const dietary: DietaryItem[] = [];
  if (a.answer === "yes")
    for (const d of a.diet ?? []) {
      const cat = config.DIETARY_CATEGORIES.find((c) => c === d.category) as DietaryCategory | undefined;
      if (!cat || dietary.some((x) => x.category === cat)) continue;
      dietary.push({ category: cat, count: Math.max(1, Math.min(party, Math.floor(Number(d.count) || 1))) });
    }

  const c: Classification = { intent: a.answer, opt_out: false, plus_ones: a.answer === "yes" ? plus : null, dietary, confidence: 1, source: "form" };
  const summary =
    a.answer === "no"
      ? "Not coming"
      : `Coming · ${party} seat${party === 1 ? "" : "s"}${dietary.length ? ` · ${dietary.map((d) => `${d.count} ${d.category}`).join(", ")}` : ""}`;
  const text =
    a.answer === "no"
      ? "Sorry, I can't make it. (sent from the RSVP page)"
      : `Yes, I'll be there. ${plus ? `I'm bringing ${plus} guest${plus === 1 ? "" : "s"}.` : "Just me."} ${
          dietary.length ? `Dietary: ${dietary.map((d) => `${d.count} ${d.category}`).join(", ")}.` : "No dietary requirements."
        } (sent from the RSVP page)`;

  const invite = (await deps.store.getMessages(run.id)).find((m) => m.kind === "invite" && m.guest_id === guest.guest_id);
  const ref = invite?.smtp_message_id ?? null;
  await handleInbound(
    deps,
    null,
    {
      messageId: `<rsvp-${gid}-${deps.now().getTime()}@form.basil-brass.desk>`,
      from: guest.email,
      fromName: guest.name,
      subject: `Re: [${run.event_id}] RSVP page`,
      text,
      date: deps.now(),
      inReplyTo: ref,
      references: ref ? [ref] : [],
      isOwn: false,
      isBounce: false,
      bounceRecipients: [],
    },
    c,
  );
  return { ok: true, seats: a.answer === "yes" ? party : 0, summary };
}
