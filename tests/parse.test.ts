import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseWorkbook } from "../src/lib/parse";
import { EVENT_HEADERS, GUEST_HEADERS, eventRow, makeFile, xlsx } from "./helpers";

const ok = (r: ReturnType<typeof parseWorkbook>) => {
  if (!r.ok) throw new Error("expected ok, got " + JSON.stringify(r.errors));
  return r;
};
const bad = (r: ReturnType<typeof parseWorkbook>) => {
  if (r.ok) throw new Error("expected rejection");
  return r;
};

describe("official template", () => {
  it("parses the sample template", () => {
    const buf = readFileSync(path.join(__dirname, "../public/BasilBrass_Input_Template.xlsx"));
    const r = ok(parseWorkbook(new Uint8Array(buf)));
    expect(r.event).toEqual({ event_id: "EV-01", event_name: "Annual Client Dinner", venue_capacity: 60, host_email: "host@example.com", reminder_gap_minutes: 15, rsvp_window_minutes: 45 });
    expect(r.guests).toHaveLength(1);
    expect(r.guests[0]).toMatchObject({ guest_id: "G001", name: "Neha Joshi", email: "neha.joshi@example.com", vip: true });
    expect(r.warnings.join(" ")).toMatch(/reserved test domain/);
  });
});

describe("rejections (D1-D11)", () => {
  it("D1 Guests sheet missing", () => {
    const r = bad(parseWorkbook(xlsx({ Event: [EVENT_HEADERS, eventRow()] })));
    expect(r.errors.map((e) => e.message)).toContain("Sheet 'Guests' is missing");
    expect(r.hostEmail).toBe("host@agency.in");
  });
  it("D2 Event sheet missing", () => {
    const r = bad(parseWorkbook(xlsx({ Guests: [GUEST_HEADERS, ["G001", "A", "a@x.com", "No"]] })));
    expect(r.errors.map((e) => e.message)).toContain("Sheet 'Event' is missing");
    expect(r.hostEmail).toBeNull();
  });
  it("D3 empty guest list", () => {
    const r = bad(parseWorkbook(makeFile([])));
    expect(r.errors[0].message).toBe("Guest list is empty");
  });
  it("D3 headers only with blank rows", () => {
    const r = bad(parseWorkbook(makeFile([[null, null, null, null], ["", " ", "", ""]])));
    expect(r.errors[0].message).toBe("Guest list is empty");
  });
  it("D4 guest with no email names the row and ID", () => {
    const r = bad(parseWorkbook(makeFile([["G001", "A", "a@x.com", "No"], ["G002", "B", "", "No"]])));
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toMatchObject({ sheet: "Guests", row: 3, field: "email" });
    expect(r.errors[0].message).toMatch(/G002/);
  });
  it("D5 malformed guest email", () => {
    const r = bad(parseWorkbook(makeFile([["G001", "A", "not-an-email", "No"], ["G002", "B", "b@@x.com", "No"], ["G003", "C", "c@x", "No"]])));
    expect(r.errors.map((e) => e.row)).toEqual([2, 3, 4]);
  });
  it("D6 no host email", () => {
    const r = bad(parseWorkbook(makeFile([["G001", "A", "a@x.com", "No"]], { host_email: "" })));
    expect(r.errors[0]).toMatchObject({ field: "host_email" });
    expect(r.hostEmail).toBeNull();
  });
  it("D7 malformed host email", () => {
    const r = bad(parseWorkbook(makeFile([["G001", "A", "a@x.com", "No"]], { host_email: "host at agency" })));
    expect(r.errors[0]).toMatchObject({ field: "host_email" });
    expect(r.hostEmail).toBeNull();
  });
  it("D8 duplicate guest IDs and emails name both rows", () => {
    const r = bad(parseWorkbook(makeFile([["G001", "A", "a@x.com", "No"], ["G001", "B", "b@x.com", "No"], ["G003", "C", "A@X.com", "No"]])));
    const msgs = r.errors.map((e) => e.message);
    expect(msgs).toContain("Duplicate guest_id 'G001' in rows 2 and 3.");
    expect(msgs).toContain("Duplicate email 'a@x.com' in rows 2 and 4.");
  });
  it.each([
    ["venue_capacity", null, /missing/],
    ["venue_capacity", "sixty", /not a number/],
    ["venue_capacity", 0, /greater than 0/],
    ["venue_capacity", -5, /greater than 0/],
    ["venue_capacity", 12.5, /whole number/],
    ["reminder_gap_minutes", "", /missing/],
    ["reminder_gap_minutes", "abc", /not a number/],
    ["rsvp_window_minutes", 0, /greater than 0/],
    ["rsvp_window_minutes", -1, /greater than 0/],
  ])("D9 %s = %s", (field, value, re) => {
    const r = bad(parseWorkbook(makeFile([["G001", "A", "a@x.com", "No"]], { [field]: value })));
    expect(r.errors[0].field).toBe(field);
    expect(r.errors[0].message).toMatch(re);
  });
  it("D10 not an Excel file", () => {
    const r = bad(parseWorkbook(new TextEncoder().encode("guest_id,name,email\nG001,A,a@x.com")));
    expect(r.errors[0].message).toMatch(/not an Excel file/);
  });
  it("D10 zero bytes", () => {
    expect(bad(parseWorkbook(new Uint8Array(0))).errors[0].message).toMatch(/empty/);
  });
  it("D10 corrupt zip", () => {
    const buf = new Uint8Array(200);
    buf.set([0x50, 0x4b, 0x03, 0x04]);
    const r = bad(parseWorkbook(buf));
    expect(r.errors[0].sheet).toBe("File");
  });
  it("D10 over 5 MB", () => {
    const buf = new Uint8Array(5 * 1024 * 1024 + 1);
    buf.set([0x50, 0x4b, 0x03, 0x04]);
    expect(bad(parseWorkbook(buf)).errors[0].message).toMatch(/limit is 5 MB/);
  });
  it("D10 more than 1000 guests", () => {
    const rows = Array.from({ length: 1001 }, (_, i) => [`G${i}`, `Guest ${i}`, `g${i}@x.com`, "No"]);
    expect(bad(parseWorkbook(makeFile(rows))).errors[0].message).toMatch(/1001 guests; the limit is 1000/);
  });
  it("D11 several problems are all listed", () => {
    const r = bad(
      parseWorkbook(makeFile([["G001", "A", "", "No"], ["", "B", "b@x.com", "No"], ["G003", "C", "bad", "No"]], { host_email: "", venue_capacity: "x", rsvp_window_minutes: 0 })),
    );
    expect(r.errors.length).toBeGreaterThanOrEqual(6);
    const fields = r.errors.map((e) => e.field);
    expect(fields).toEqual(expect.arrayContaining(["host_email", "venue_capacity", "rsvp_window_minutes", "email", "guest_id"]));
    expect(r.errors.every((e) => e.fix)).toBe(true);
  });
  it("Event sheet with two rows", () => {
    const r = bad(parseWorkbook(xlsx({ Guests: [GUEST_HEADERS, ["G1", "A", "a@x.com", ""]], Event: [EVENT_HEADERS, eventRow(), eventRow({ event_id: "EV-02" })] })));
    expect(r.errors[0].message).toMatch(/2 event rows/);
  });
  it("Event sheet with no data row", () => {
    const r = bad(parseWorkbook(xlsx({ Guests: [GUEST_HEADERS, ["G1", "A", "a@x.com", ""]], Event: [EVENT_HEADERS] })));
    expect(r.errors[0].message).toMatch(/no event row/);
  });
  it("missing required columns", () => {
    const r = bad(parseWorkbook(xlsx({ Guests: [["guest_id", "name"], ["G1", "A"]], Event: [EVENT_HEADERS, eventRow()] })));
    expect(r.errors[0].message).toMatch(/missing the column 'email'/);
  });
  it("event_id SAMPLE is reserved for the built-in demo", () => {
    const r = bad(parseWorkbook(makeFile([["G1", "A", "a@x.com", ""]], { event_id: "sample" })));
    expect(r.errors[0].message).toMatch(/reserved for the built-in demo/);
  });
  it("empty event_id", () => {
    const r = bad(parseWorkbook(makeFile([["G1", "A", "a@x.com", ""]], { event_id: "" })));
    expect(r.errors[0].field).toBe("event_id");
    expect(r.eventId).toBeNull();
  });
});

describe("accepted with warnings (D12-D13) and leniency", () => {
  it("D12 gap >= window warns, not errors", () => {
    const r = ok(parseWorkbook(makeFile([["G1", "A", "a@x.com", "Yes"]], { reminder_gap_minutes: 45, rsvp_window_minutes: 45 })));
    expect(r.warnings.join(" ")).toMatch(/no reminders will be sent/);
  });
  it("D13 missing VIP column", () => {
    const r = ok(parseWorkbook(xlsx({ Guests: [["guest_id", "name", "email"], ["G1", "A", "a@x.com"]], Event: [EVENT_HEADERS, eventRow()] })));
    expect(r.guests[0].vip).toBe(false);
    expect(r.warnings.join(" ")).toMatch(/no 'vip' column/);
  });
  it("D13 odd VIP values default to No with a warning; known values parse", () => {
    const r = ok(
      parseWorkbook(
        makeFile([
          ["G1", "A", "a@x.com", "Yes"],
          ["G2", "B", "b@x.com", "y"],
          ["G3", "C", "c@x.com", true],
          ["G4", "D", "d@x.com", 1],
          ["G5", "E", "e@x.com", "No"],
          ["G6", "F", "f@x.com", ""],
          ["G7", "G", "g@x.com", "Maybe?"],
          ["G8", "H", "h@x.com", 0],
          ["G9", "I", "i@x.com", "FALSE"],
        ]),
      ),
    );
    expect(r.guests.map((g) => g.vip)).toEqual([true, true, true, true, false, false, false, false, false]);
    expect(r.warnings.join(" ")).toMatch(/G7/);
  });
  it("trailing spaces, uppercase emails, numeric IDs, unicode names, sheet names in other case", () => {
    const r = ok(
      parseWorkbook(
        xlsx({
          " guests ": [["Guest ID ", " Name", "EMAIL", "VIP"], [101, "  Zoë Ågren  ", "  ZOE@Example.ORG ", "yes "], [102, "राहुल शर्मा", "Rahul@Mail.co.in", null]],
          EVENT: [EVENT_HEADERS.map((h) => h.toUpperCase()), [" EV-7 ", "Diwali Night", "40", " Host@Agency.IN ", "10", "30"]],
        }),
      ),
    );
    expect(r.event).toMatchObject({ event_id: "EV-7", venue_capacity: 40, host_email: "host@agency.in", reminder_gap_minutes: 10, rsvp_window_minutes: 30 });
    expect(r.guests.map((g) => [g.guest_id, g.name, g.email, g.vip])).toEqual([
      ["101", "Zoë Ågren", "zoe@example.org", true],
      ["102", "राहुल शर्मा", "rahul@mail.co.in", false],
    ]);
  });
  it("merged title row above the headers", () => {
    const r = ok(
      parseWorkbook(
        xlsx(
          { Guests: [["Guest list for the dinner", null, null, null], GUEST_HEADERS, ["G1", "A", "a@x.com", "Yes"]], Event: [EVENT_HEADERS, eventRow()] },
          { merges: { Guests: [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }] } },
        ),
      ),
    );
    expect(r.guests).toHaveLength(1);
    expect(r.guests[0].row).toBe(3);
  });
  it("formulas in cells use their computed values", () => {
    const r = ok(
      parseWorkbook(
        xlsx(
          { Guests: [GUEST_HEADERS, ["G1", "A", "a@x.com", "Yes"]], Event: [EVENT_HEADERS, eventRow()] },
          { formulas: { Event: { C2: { f: "30*2", v: 60 }, A2: { f: 'CONCAT("EV-","09")', v: "EV-09" } } } },
        ),
      ),
    );
    expect(r.event.venue_capacity).toBe(60);
    expect(r.event.event_id).toBe("EV-09");
  });
  it("missing names greet with Hello (warning)", () => {
    const r = ok(parseWorkbook(makeFile([["G1", "", "a@x.com", "No"]])));
    expect(r.guests[0].name).toBe("");
    expect(r.warnings.join(" ")).toMatch(/Hello/);
  });
  it("extra columns are ignored, mailto: and Name <addr> are cleaned", () => {
    const r = ok(
      parseWorkbook(
        xlsx({ Guests: [["notes", ...GUEST_HEADERS, "table"], ["x", "G1", "A", "mailto:a@x.com", "No", 4], ["", "G2", "B", "Bee <b@x.com>", "No", 5]], Event: [EVENT_HEADERS, eventRow()] }),
      ),
    );
    expect(r.guests.map((g) => g.email)).toEqual(["a@x.com", "b@x.com"]);
  });
});
