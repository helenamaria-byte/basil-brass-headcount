import { describe, expect, it } from "vitest";
import * as E from "../src/lib/emails";
import { classifyWith } from "../src/lib/classify";
import type { Guest, Run } from "../src/lib/types";

const run = { id: "r", event_id: "EV-01", event_name: "Annual Client Dinner", closes_at: "2026-12-01T16:55:00Z" } as Run;
const guest = { name: "Aastha" } as Guest;

describe("branded email card with tap-to-reply buttons", () => {
  it("has the card header, info table, buttons, companion and dietary chips", () => {
    E.setDeskAddress("Desk@Agency.in");
    const c = E.reminder(run, guest, 2);
    expect(c.subject).toBe("[EV-01] You're invited: Annual Client Dinner"); // subject rule unchanged
    expect(c.html).toContain("Reminder 2 of 2");
    expect(c.html).toContain("Annual Client Dinner");
    expect(c.html).toContain("Replies close");
    expect(c.html).toContain("EV-01");
    expect(c.html).toContain("Dear Aastha,");
    expect(c.html).toContain("this is the last time we will ask");
    expect(c.html).toContain("Yes, I&#39;ll be there".replace("&#39;", "'")); // button label
    expect(c.html).toContain("Sorry, I can't make it");
    for (const d of ["Vegetarian", "Vegan", "Jain", "Gluten-free", "Nut allergy", "Dairy-free", "Halal", "Other"]) expect(c.html).toContain(d);
    expect(c.html).toContain("A single line in reply is more than enough");
    expect(c.text).toMatch(/reminder/i); // plain-text part still there
  });

  it("buttons are mailto links to the desk with a pre-filled threaded reply", () => {
    E.setDeskAddress("desk@agency.in");
    const hrefs = [...E.invite(run, guest).html.matchAll(/href="(mailto:[^"]+)"/g)].map((m) => m[1]);
    expect(hrefs.length).toBeGreaterThanOrEqual(14); // yes, no, 4 companion chips, 8 dietary chips
    for (const h of hrefs) {
      const u = new URL(h);
      expect(u.pathname).toBe("desk@agency.in");
      expect(decodeURIComponent(u.searchParams.get("subject")!)).toBe("Re: [EV-01] You're invited: Annual Client Dinner");
    }
    const bodies = hrefs.map((h) => decodeURIComponent(new URL(h).searchParams.get("body")!));
    expect(bodies).toContain("Sorry, I can't make it.");
    expect(bodies).toContain("Yes, I'll be there. I'm bringing 2 guests.");
    expect(bodies).toContain("Yes, I'll be there. Dietary requirement: Jain.");
  });

  it("every pre-filled reply is read correctly by the classifier (rules fallback)", async () => {
    E.setDeskAddress("desk@agency.in");
    const bodies = [...E.invite(run, guest).html.matchAll(/href="(mailto:[^"]+)"/g)].map((m) => decodeURIComponent(new URL(m[1]).searchParams.get("body")!));
    for (const b of bodies) {
      const c = await classifyWith(b, "", null);
      if (/can't make it/.test(b)) expect(c.intent).toBe("no");
      else expect(c.intent).toBe("yes");
      const m = /bringing (\d) guest/.exec(b);
      if (m) expect(c.plus_ones).toBe(Number(m[1]));
      const d = /Dietary requirement: ([A-Za-z -]+)\./.exec(b);
      if (d && d[1] !== "Other") expect(c.dietary.map((x) => x.category)).toContain(d[1]);
    }
  });

  it("without a desk address the buttons are left out and the email still works", () => {
    E.setDeskAddress("");
    const c = E.invite(run, guest);
    expect(c.html).not.toContain("mailto:");
    expect(c.html).toContain("Annual Client Dinner");
  });
});
