import * as XLSX from "xlsx";
import { MemoryStore } from "../src/lib/store/memory";
import { FakeInbox, FakeMailer } from "../src/lib/mail/fake";
import { RuleClassifier, type Classifier } from "../src/lib/classify";
import type { Deps } from "../src/lib/engine";

export const GUEST_HEADERS = ["guest_id", "name", "email", "vip"];
export const EVENT_HEADERS = ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"];

export type Rows = (string | number | boolean | null)[][];

export function xlsx(sheets: Record<string, Rows>, opts: { merges?: Record<string, XLSX.Range[]>; formulas?: Record<string, Record<string, { f: string; v?: any }>> } = {}): Uint8Array {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    if (opts.merges?.[name]) ws["!merges"] = opts.merges[name];
    for (const [addr, cell] of Object.entries(opts.formulas?.[name] ?? {})) {
      ws[addr] = { t: typeof cell.v === "number" ? "n" : "s", f: cell.f, v: cell.v };
    }
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  return new Uint8Array(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
}

export function eventRow(o: Partial<Record<string, any>> = {}): (string | number | null)[] {
  const d: Record<string, any> = { event_id: "EV-01", event_name: "Annual Client Dinner", venue_capacity: 60, host_email: "host@agency.in", reminder_gap_minutes: 15, rsvp_window_minutes: 45, ...o };
  return EVENT_HEADERS.map((h) => d[h]);
}

export function makeFile(guests: Rows, event: Partial<Record<string, any>> = {}) {
  return xlsx({ Guests: [GUEST_HEADERS, ...guests], Event: [EVENT_HEADERS, eventRow(event)] });
}

export function harness(start = Date.parse("2026-12-01T12:00:00Z"), classifier: Classifier = new RuleClassifier()) {
  let t = start;
  const now = () => new Date(t);
  const store = new MemoryStore(now);
  const mailer = new FakeMailer(now);
  const inbox = new FakeInbox(now);
  const deps: Deps = { store, mailer, inbox, classifier, now, deskAddress: "desk@agency.in", sleep: async () => {} };
  return {
    deps,
    store,
    mailer,
    inbox,
    now,
    advance(min: number) {
      t += min * 60_000;
    },
    set(ms: number) {
      t = ms;
    },
  };
}
