import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as E from "../src/lib/emails";
import { parseWorkbook } from "../src/lib/parse";
import { startRun, tick } from "../src/lib/engine";
import { submitRsvp, tokenOk } from "../src/lib/rsvp";
import { harness, makeFile } from "./helpers";

beforeEach(() => {
  process.env.ADMIN_SECRET = "test-secret-123";
  process.env.APP_URL = "https://app.example.test";
});
afterEach(() => {
  delete process.env.ADMIN_SECRET;
  delete process.env.APP_URL;
  E.setDeskAddress("");
});

async function setup() {
  const h = harness();
  const r = parseWorkbook(makeFile([["G001", "Aastha", "aastha@guests.in", "No"], ["G002", "Bo", "bo@guests.in", "Yes"]], { venue_capacity: 5 }));
  if (!r.ok) throw new Error("bad file");
  const { run, guests } = await startRun(h.deps, r, null);
  await tick(h.deps);
  return { h, run, guests };
}

describe("RSVP page", () => {
  it("links are signed per guest", () => {
    const u = E.rsvpUrl("abc", "yes")!;
    const t = new URL(u).searchParams.get("t")!;
    expect(u.startsWith("https://app.example.test/rsvp/abc?t=")).toBe(true);
    expect(tokenOk("abc", t)).toBe(true);
    expect(tokenOk("abd", t)).toBe(false); // another guest's id
    expect(tokenOk("abc", t.slice(0, -1) + (t.endsWith("0") ? "1" : "0"))).toBe(false); // tampered
    expect(tokenOk("abc", "")).toBe(false);
  });

  it("invitation buttons open the page (yes / no), not an email draft", async () => {
    const { h, guests } = await setup();
    E.setDeskAddress("desk@agency.in");
    const html = h.mailer.to("aastha@guests.in")[0].html;
    const yes = new RegExp(`href="https://app\\.example\\.test/rsvp/${guests[0].id}\\?t=[0-9a-f]{32}&amp;a=yes"|href="https://app\\.example\\.test/rsvp/${guests[0].id}\\?t=[0-9a-f]{32}&a=yes"`);
    expect(html).toMatch(yes);
    expect(html).toContain("a=no");
    expect(html).toContain("Send my answer");
    expect(html).not.toContain("mailto:");
  });

  it("everything chosen together arrives as ONE answer: yes + 2 guests + vegetarian x2", async () => {
    const { h, run, guests } = await setup();
    const r = await submitRsvp(h.deps, guests[0].id, { answer: "yes", plus: 2, diet: [{ category: "Vegetarian", count: 2 }, { category: "Jain", count: 1 }] });
    expect(r).toMatchObject({ ok: true, seats: 3 });
    const g = (await h.store.getGuests(run.id))[0];
    expect(g.state).toBe("yes");
    expect(g.plus_ones).toBe(2);
    expect(g.dietary).toEqual([{ category: "Vegetarian", count: 2 }, { category: "Jain", count: 1 }]);
    // one acknowledgement, saying seats and diet, and the answer is on record as coming from the form
    const acks = h.mailer.to("aastha@guests.in").filter((m) => /Noted: 3 seats/.test(m.text));
    expect(acks).toHaveLength(1);
    expect(acks[0].text).toMatch(/2 Vegetarian, 1 Jain/);
    const inbound = h.store.messages.find((m) => m.direction === "in" && m.guest_id === "G001")!;
    expect((inbound.parsed as any).source).toBe("form");
  });

  it("a 'no' sends no reply, and later seats the right people", async () => {
    const { h, run, guests } = await setup();
    const before = h.mailer.to("bo@guests.in").length;
    expect(await submitRsvp(h.deps, guests[1].id, { answer: "no", plus: 5, diet: [{ category: "Halal", count: 1 }] })).toMatchObject({ ok: true, seats: 0 });
    expect(h.mailer.to("bo@guests.in")).toHaveLength(before); // declined guests are never emailed again
    const g = (await h.store.getGuests(run.id))[1];
    expect(g.state).toBe("no");
    expect(g.plus_ones).toBe(0);
    expect(g.dietary).toEqual([]);
  });

  it("changing the answer before close works; plus-ones and diet counts are clamped; closed is refused", async () => {
    const { h, run, guests } = await setup();
    await submitRsvp(h.deps, guests[0].id, { answer: "no", plus: 0, diet: [] });
    const r = await submitRsvp(h.deps, guests[0].id, { answer: "yes", plus: 99, diet: [{ category: "Vegan", count: 50 }, { category: "Not-a-category", count: 1 }] });
    expect(r).toMatchObject({ ok: true, seats: 11 });
    const g = (await h.store.getGuests(run.id))[0];
    expect(g.plus_ones).toBe(10);
    expect(g.dietary).toEqual([{ category: "Vegan", count: 11 }]);
    h.advance(46);
    await tick(h.deps);
    expect(await submitRsvp(h.deps, guests[0].id, { answer: "yes", plus: 0, diet: [] })).toMatchObject({ ok: false, status: 409 });
    expect(await submitRsvp(h.deps, "00000000-0000-0000-0000-000000000000", { answer: "yes", plus: 0, diet: [] })).toMatchObject({ ok: false, status: 404 });
  });
});
