import { describe, expect, it } from "vitest";
import { formatReport, seat, type SeatInput } from "../src/lib/seating";
import { reminderDueTimes } from "../src/lib/engine";

let n = 0;
function g(o: Partial<SeatInput> & { guest_id: string }): SeatInput {
  return { id: `id-${o.guest_id}`, vip: false, row_order: n++, state: "pending", plus_ones: 0, clear_yes_at: null, dietary: [], ...o };
}
const at = (m: number) => new Date(Date.UTC(2026, 11, 1, 12, m)).toISOString();

describe("seating", () => {
  it("never exceeds capacity, VIPs first, then by time of clear yes", () => {
    n = 0;
    const guests = [
      g({ guest_id: "G001", state: "yes", plus_ones: 1, clear_yes_at: at(10) }),
      g({ guest_id: "G002", state: "yes", plus_ones: 0, clear_yes_at: at(1) }),
      g({ guest_id: "G003", state: "yes", vip: true, plus_ones: 1, clear_yes_at: at(30) }),
      g({ guest_id: "G004", state: "yes", plus_ones: 0, clear_yes_at: at(5) }),
    ];
    const r = seat(guests, 4);
    expect(r.decisions.get("id-G003")).toEqual({ status: "ATTENDING", seats: 2 }); // VIP first
    expect(r.decisions.get("id-G002")).toEqual({ status: "ATTENDING", seats: 1 }); // earliest yes
    expect(r.decisions.get("id-G004")).toEqual({ status: "ATTENDING", seats: 1 });
    expect(r.decisions.get("id-G001")).toEqual({ status: "WAITLISTED", seats: 0 }); // party of 2 does not fit
    expect(r.total).toBe(4);
  });
  it("never splits a party and keeps walking so a smaller later party fills free seats", () => {
    n = 0;
    const guests = [
      g({ guest_id: "A", state: "yes", plus_ones: 2, clear_yes_at: at(1) }), // 3
      g({ guest_id: "B", state: "yes", plus_ones: 3, clear_yes_at: at(2) }), // 4 → doesn't fit in 2 left
      g({ guest_id: "C", state: "yes", plus_ones: 1, clear_yes_at: at(3) }), // 2 → fits
    ];
    const r = seat(guests, 5);
    expect(r.decisions.get("id-A")!.status).toBe("ATTENDING");
    expect(r.decisions.get("id-B")!.status).toBe("WAITLISTED");
    expect(r.decisions.get("id-C")).toEqual({ status: "ATTENDING", seats: 2 });
    expect(r.total).toBe(5);
  });
  it("capacity exactly met; capacity 1 with party of 2", () => {
    n = 0;
    expect(seat([g({ guest_id: "A", state: "yes", plus_ones: 1, clear_yes_at: at(1) })], 2).total).toBe(2);
    n = 0;
    const r = seat([g({ guest_id: "A", state: "yes", plus_ones: 1, clear_yes_at: at(1) })], 1);
    expect(r.decisions.get("id-A")!.status).toBe("WAITLISTED");
    expect(r.total).toBe(0);
  });
  it("statuses for non-yes states and VIP escalation list", () => {
    n = 0;
    const guests = [
      g({ guest_id: "G1", state: "no" }),
      g({ guest_id: "G2", state: "unclear_final" }),
      g({ guest_id: "G3", state: "clarifying", vip: true }),
      g({ guest_id: "G4", state: "pending", vip: true }),
      g({ guest_id: "G5", state: "pending" }),
      g({ guest_id: "G6", state: "no", vip: true }),
    ];
    const r = seat(guests, 10);
    expect([...r.decisions.values()].map((d) => d.status)).toEqual(["DECLINED", "DECLINED", "NO_REPLY", "NO_REPLY", "NO_REPLY", "DECLINED"]);
    expect(r.escalate).toEqual(["G3", "G4"]);
  });
  it("dietary counts only attending seats, clamped to party size", () => {
    n = 0;
    const guests = [
      g({ guest_id: "A", state: "yes", plus_ones: 2, clear_yes_at: at(1), dietary: [{ category: "Jain", count: 1 }, { category: "Vegetarian", count: 9 }] }),
      g({ guest_id: "B", state: "yes", plus_ones: 0, clear_yes_at: at(2), dietary: [{ category: "Vegan", count: 1 }] }), // waitlisted
    ];
    const r = seat(guests, 3);
    expect(r.dietary).toEqual([
      { category: "Vegetarian", count: 3 },
      { category: "Jain", count: 1 },
    ]);
  });
});

describe("report format (byte-exact)", () => {
  it("matches the brief's format", () => {
    n = 0;
    const guests = [
      g({ guest_id: "G001", state: "yes", plus_ones: 1, clear_yes_at: at(1), dietary: [{ category: "Vegetarian", count: 2 }] }),
      g({ guest_id: "G002", state: "no" }),
      g({ guest_id: "G003", state: "yes", plus_ones: 0, clear_yes_at: at(9) }),
      g({ guest_id: "G004", state: "pending", vip: true }),
    ];
    const text = formatReport(guests, seat(guests, 2));
    expect(text).toBe("G001 | ATTENDING | 2\nG002 | DECLINED | 0\nG003 | WAITLISTED | 0\nG004 | NO_REPLY | 0\n\nTotal headcount: 2\n\nDietary requirements:\nVegetarian: 2");
  });
  it("writes None when there are no dietary needs, and keeps file order", () => {
    n = 0;
    const guests = [g({ guest_id: "Z9", state: "no" }), g({ guest_id: "A1", state: "yes", clear_yes_at: at(1) })];
    expect(formatReport(guests, seat(guests, 5))).toBe("Z9 | DECLINED | 0\nA1 | ATTENDING | 1\n\nTotal headcount: 1\n\nDietary requirements:\nNone");
  });
});

describe("reminder schedule", () => {
  const run = (gap: number, window: number) => ({ started_at: at(0), closes_at: new Date(Date.parse(at(0)) + window * 60000).toISOString(), gap_min: gap });
  it("two reminders when they fit", () => expect(reminderDueTimes(run(15, 45)).map((d) => d.toISOString())).toEqual([at(15), at(30)]));
  it("one reminder when only the first fits", () => expect(reminderDueTimes(run(20, 40))).toHaveLength(1));
  it("none when gap >= window", () => {
    expect(reminderDueTimes(run(45, 45))).toHaveLength(0);
    expect(reminderDueTimes(run(60, 45))).toHaveLength(0);
  });
  it("never more than two", () => expect(reminderDueTimes(run(1, 100))).toHaveLength(2));
});
