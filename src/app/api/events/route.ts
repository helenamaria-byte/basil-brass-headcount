import { waitUntil } from "@vercel/functions";
import { config } from "@/lib/config";
import { notifyHostOfRejection, rejectUpload, startRun } from "@/lib/engine";
import { errorJson, handler, json } from "@/lib/api";
import { parseWorkbook } from "@/lib/parse";
import { getStore, kickTick, makeDeps } from "@/lib/runtime";
import { runListJson } from "@/lib/views";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function readUpload(req: Request): Promise<{ bytes: Uint8Array; fileName: string | null } | { error: string; status: number }> {
  const ct = req.headers.get("content-type") ?? "";
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > config.MAX_FILE_BYTES + 64 * 1024) return { error: `The file is larger than ${config.MAX_FILE_BYTES / 1024 / 1024} MB.`, status: 413 };
  if (ct.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return { error: "Could not read the upload. Send the file as multipart/form-data in a field named 'file'.", status: 400 };
    }
    const f = form.get("file") ?? [...form.values()].find((v) => typeof v === "object");
    if (!f || typeof f === "string") return { error: "No file found. Send the Excel file in a form field named 'file'.", status: 400 };
    const file = f as File;
    return { bytes: new Uint8Array(await file.arrayBuffer()), fileName: file.name || null };
  }
  const buf = new Uint8Array(await req.arrayBuffer());
  const name = new URL(req.url).searchParams.get("filename") ?? req.headers.get("x-filename");
  return { bytes: buf, fileName: name };
}

export const POST = handler(async (req: Request) => {
  const up = await readUpload(req);
  if ("error" in up) {
    return json({ status: "rejected", errors: [{ sheet: "File", row: null, field: "file", message: up.error }], warnings: [] }, up.status === 413 ? 413 : 400);
  }
  const parsed = parseWorkbook(up.bytes);
  const deps = makeDeps();
  if (!parsed.ok) {
    const run = await rejectUpload(deps, parsed, up.fileName);
    // Tell the host (if the host address itself is valid). Guests are never contacted for a rejected file.
    waitUntil(notifyHostOfRejection(deps, run).catch((e) => console.error("file_error email failed", e)));
    return json(
      {
        status: "rejected",
        runId: run.id,
        eventId: parsed.eventId,
        hostNotified: Boolean(parsed.hostEmail),
        errors: parsed.errors,
        warnings: parsed.warnings,
      },
      400,
    );
  }
  const { run, guests, superseded } = await startRun(deps, parsed, up.fileName);
  // Invitations go out straight away: no "Send" click.
  kickTick({ lazy: false, retryIfBusy: true });
  return json(
    {
      runId: run.id,
      eventId: run.event_id,
      eventName: run.event_name,
      status: "active",
      startedAt: run.started_at,
      closesAt: run.closes_at,
      guests: guests.length,
      capacity: run.capacity,
      warnings: parsed.warnings,
      superseded: superseded.map((r) => r.id),
      links: { page: `/events/${run.id}`, status: `/api/events/${run.id}`, report: `/api/events/${run.id}/report` },
    },
    201,
  );
});

export const GET = handler(async () => {
  const runs = await getStore().listRuns(200);
  kickTick();
  return json({ events: runs.map(runListJson) });
});

export const PUT = handler(async () => errorJson(405, "Use POST to upload a guest list, GET to list events."));
