import { errorJson, handler, json } from "@/lib/api";
import { reminderDueTimes } from "@/lib/engine";
import { parseWorkbook } from "@/lib/parse";
import { getStore } from "@/lib/runtime";
import { addMinutes } from "@/lib/time";
import { readUpload } from "@/lib/upload";
import { isReservedDomain } from "@/lib/parse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Dry run for the upload screen: checks the file and says what WOULD happen. It records nothing and emails
 * nobody. (POST /api/events is unchanged: it still starts immediately, because scripts have no "Send" click.)
 */
export const POST = handler(async (req: Request) => {
  const up = await readUpload(req);
  if ("error" in up) return json({ ok: false, status: "rejected", errors: [{ sheet: "File", row: null, field: "file", message: up.error }], warnings: [] }, up.status === 413 ? 413 : 400);
  const parsed = parseWorkbook(up.bytes);
  if (!parsed.ok) return json({ ok: false, status: "rejected", errors: parsed.errors, warnings: parsed.warnings, eventId: parsed.eventId, hostEmail: parsed.hostEmail }, 400);

  const { event, guests, warnings } = parsed;
  const now = new Date();
  const closes = addMinutes(now, event.rsvp_window_minutes);
  const reminders = reminderDueTimes({ started_at: now.toISOString(), closes_at: closes.toISOString(), gap_min: event.reminder_gap_minutes }).map((d) => d.toISOString());
  let replaces: { name: string; startedAt: string | null } | null = null;
  try {
    const live = (await getStore().liveRuns()).find((r) => r.event_id === event.event_id && r.status === "active");
    if (live) replaces = { name: live.event_name, startedAt: live.started_at };
  } catch {
    // preview still works without the database
  }
  return json({
    ok: true,
    fileName: up.fileName,
    summary: {
      eventId: event.event_id,
      eventName: event.event_name,
      hostEmail: event.host_email,
      capacity: event.venue_capacity,
      guests: guests.length,
      vips: guests.filter((g) => g.vip).length,
      gapMinutes: event.reminder_gap_minutes,
      windowMinutes: event.rsvp_window_minutes,
      closesAt: closes.toISOString(),
      reminders,
      testAddresses: guests.filter((g) => isReservedDomain(g.email)).length,
      sample: guests.slice(0, 5).map((g) => ({ id: g.guest_id, name: g.name, email: g.email, vip: g.vip })),
      replaces,
    },
    warnings,
  });
});

export const GET = handler(async () => errorJson(405, "POST the Excel file (field 'file') to preview what an upload would do."));
