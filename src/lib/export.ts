import * as XLSX from "xlsx";
import { dietText } from "./emails";
import { seat } from "./seating";
import { fmtDateTimeIST } from "./time";
import type { Guest, Run } from "./types";

/** Stops a cell from being run as a formula when the sheet is opened in Excel. */
function safe(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

export interface CatererSheet {
  buffer: Uint8Array;
  fileName: string;
  final: boolean;
  headcount: number;
}

/**
 * The file the host sends to the caterer: headcount, dietary counts and who is coming with how many seats and
 * what meals. No email addresses and nobody who isn't attending. The desk never contacts the caterer itself.
 */
export function buildCatererWorkbook(run: Run, guests: Guest[], now = new Date()): CatererSheet {
  const final = run.status === "closed" && Boolean(run.report_text);
  const result = seat(
    guests.map((g) => (final ? { ...g, state: g.final_status === "ATTENDING" ? ("yes" as const) : g.state === "yes" ? ("pending" as const) : g.state } : g)),
    run.capacity ?? 0,
  );
  const attending = guests
    .filter((g) => (final ? g.final_status === "ATTENDING" : result.decisions.get(g.id)?.status === "ATTENDING"))
    .sort((a, b) => a.row_order - b.row_order)
    .map((g) => ({ g, seats: final ? g.final_seats ?? 1 + g.plus_ones : result.decisions.get(g.id)!.seats }));
  const headcount = attending.reduce((n, x) => n + x.seats, 0);
  // Dietary: from the final report when closed (the exact numbers the host was emailed), else from the live seating.
  const diet: [string, number][] = final
    ? (run.report_text!.split("Dietary requirements:\n")[1] ?? "")
        .split("\n")
        .map((l) => /^(.+): (\d+)$/.exec(l.trim()))
        .filter((m): m is RegExpExecArray => Boolean(m))
        .map((m) => [m[1], Number(m[2])] as [string, number])
    : result.dietary.map((d) => [d.category, d.count] as [string, number]);

  const summary: (string | number)[][] = [
    [final ? "Final headcount for the caterer" : "DRAFT: RSVPs are still open, numbers can change"],
    [],
    ["Event", safe(run.event_name || run.event_id)],
    ["Event ID", safe(run.event_id)],
    ["Venue capacity", run.capacity ?? ""],
    ["Total headcount (guests + plus-ones)", headcount],
    ["Status", final ? `Final, RSVPs closed ${fmtDateTimeIST(run.closed_at)}` : `Draft as of ${fmtDateTimeIST(now)}`],
    [],
    ["Dietary requirements", "People"],
    ...(diet.length ? diet.map(([k, n]) => [k, n]) : [["None", 0]]),
    [],
    ["Counted per person, plus-ones included, attending guests only."],
    ["Prepared by the Basil & Brass RSVP Desk. The desk never contacts the caterer: the host checks this and sends it."],
  ];
  const rows: (string | number)[][] = [
    ["Guest ID", "Name", "Seats", "Dietary requirements"],
    ...attending.map(({ g, seats }) => [safe(g.guest_id), safe(g.name || "(no name)"), seats, safe(dietText(g.dietary) || "None")]),
    [],
    ["", "Total", headcount, ""],
  ];

  const wb = XLSX.utils.book_new();
  const s1 = XLSX.utils.aoa_to_sheet(summary);
  s1["!cols"] = [{ wch: 40 }, { wch: 46 }];
  const s2 = XLSX.utils.aoa_to_sheet(rows);
  s2["!cols"] = [{ wch: 10 }, { wch: 28 }, { wch: 8 }, { wch: 40 }];
  XLSX.utils.book_append_sheet(wb, s1, "Summary");
  XLSX.utils.book_append_sheet(wb, s2, "Attending guests");
  const buffer = new Uint8Array(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
  const base = (run.event_id || "event").replace(/[^A-Za-z0-9_-]/g, "_");
  return { buffer, fileName: `${base}_${final ? "final" : "DRAFT"}_headcount_for_caterer.xlsx`, final, headcount };
}
