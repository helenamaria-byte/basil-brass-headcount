import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { buildCatererWorkbook } from "../src/lib/export";
import { parseWorkbook } from "../src/lib/parse";
import { startRun, tick } from "../src/lib/engine";
import { harness, makeFile } from "./helpers";

function read(buf: Uint8Array) {
  const wb = XLSX.read(buf, { type: "buffer" });
  return { names: wb.SheetNames, summary: XLSX.utils.sheet_to_json<any[]>(wb.Sheets["Summary"], { header: 1 }), guests: XLSX.utils.sheet_to_json<any[]>(wb.Sheets["Attending guests"], { header: 1 }) };
}

describe("Excel for the caterer", () => {
  it("final file: headcount, dietary counts, attending guests with seats and meals, no emails, no one else", async () => {
    const h = harness();
    const r = parseWorkbook(makeFile([["G001", "Neha", "neha@x.in", "Yes"], ["G002", "Arjun", "arjun@x.in", "No"], ["G003", "Kavya", "kavya@x.in", "No"], ["G004", "=HYPERLINK(1)", "evil@x.in", "No"]], { venue_capacity: 3 }));
    if (!r.ok) throw new Error("bad file");
    const { run } = await startRun(h.deps, r, null);
    await tick(h.deps);
    const reply = (to: string, text: string) => {
      const last = [...h.mailer.sent].reverse().find((m) => m.to === to)!;
      h.inbox.push({ from: to, text, subject: `Re: ${last.subject}`, inReplyTo: last.messageId, references: [last.messageId] });
    };
    reply("neha@x.in", "Yes, bringing my husband, both vegetarian");
    reply("arjun@x.in", "Can't make it");
    reply("kavya@x.in", "Yes please, Jain");
    reply("evil@x.in", "yes");
    await tick(h.deps);
    h.advance(46);
    await tick(h.deps);
    const closed = (await h.store.getRun(run.id))!;
    const out = buildCatererWorkbook(closed, await h.store.getGuests(run.id));
    expect(out.final).toBe(true);
    expect(out.fileName).toBe("EV-01_final_headcount_for_caterer.xlsx");
    const x = read(out.buffer);
    expect(x.names).toEqual(["Summary", "Attending guests"]);
    expect(x.summary[0][0]).toBe("Final headcount for the caterer");
    const flat = x.summary.map((r) => r.join("|"));
    expect(flat).toContain("Total headcount (guests + plus-ones)|3");
    expect(flat).toContain("Vegetarian|2");
    expect(flat).toContain("Jain|1");
    // attending: Neha (2 seats) + Kavya (1); capacity 3 so the next yes is waitlisted and left out; Arjun declined
    const names = x.guests.map((r) => r[1]);
    expect(names).toContain("Neha");
    expect(names).toContain("Kavya");
    expect(names).not.toContain("Arjun");
    expect(names).not.toContain("'=HYPERLINK(1)");
    expect(JSON.stringify(x)).not.toMatch(/@x\.in/); // no email addresses anywhere in the file
    expect(x.guests.find((r) => r[1] === "Neha")![2]).toBe(2);
  });

  it("while RSVPs are open it is clearly a DRAFT", async () => {
    const h = harness();
    const r = parseWorkbook(makeFile([["G001", "Neha", "neha@x.in", "No"]]));
    if (!r.ok) throw new Error("bad file");
    const { run } = await startRun(h.deps, r, null);
    await tick(h.deps);
    const out = buildCatererWorkbook((await h.store.getRun(run.id))!, await h.store.getGuests(run.id));
    expect(out.final).toBe(false);
    expect(out.fileName).toMatch(/DRAFT/);
    expect(read(out.buffer).summary[0][0]).toMatch(/DRAFT/);
  });
});
