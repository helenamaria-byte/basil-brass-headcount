import { config, type DietaryCategory } from "./config";
import type { FinalStatus, Guest } from "./types";

export type SeatInput = Pick<Guest, "id" | "guest_id" | "vip" | "row_order" | "state" | "plus_ones" | "clear_yes_at" | "dietary">;

export interface SeatDecision {
  status: FinalStatus;
  seats: number;
}

export interface SeatingResult {
  decisions: Map<string, SeatDecision>;
  total: number;
  /** Guests (sheet IDs) to escalate: VIPs whose final status is NO_REPLY. */
  escalate: string[];
  dietary: { category: DietaryCategory; count: number }[];
}

export function partySize(g: Pick<Guest, "plus_ones">): number {
  return 1 + Math.max(0, Math.min(config.MAX_PLUS_ONES, Math.floor(g.plus_ones || 0)));
}

/**
 * Seating at close:
 * VIP parties first (by time of their clear yes), then everyone else (by time of clear yes).
 * Walk in order: a party that fits is ATTENDING, otherwise WAITLISTED. Parties are never split,
 * and the walk continues so smaller later parties can still fill free seats.
 */
export function seat(guests: SeatInput[], capacity: number): SeatingResult {
  const decisions = new Map<string, SeatDecision>();
  const yes = guests.filter((g) => g.state === "yes");
  const t = (g: SeatInput) => (g.clear_yes_at ? new Date(g.clear_yes_at).getTime() : Number.MAX_SAFE_INTEGER);
  yes.sort((a, b) => {
    if (a.vip !== b.vip) return a.vip ? -1 : 1;
    const d = t(a) - t(b);
    if (d !== 0) return d;
    return a.row_order - b.row_order;
  });
  let left = Math.max(0, Math.floor(capacity));
  for (const g of yes) {
    const size = partySize(g);
    if (size <= left) {
      decisions.set(g.id, { status: "ATTENDING", seats: size });
      left -= size;
    } else {
      decisions.set(g.id, { status: "WAITLISTED", seats: 0 });
    }
  }
  for (const g of guests) {
    if (decisions.has(g.id)) continue;
    let status: FinalStatus;
    switch (g.state) {
      case "no":
        status = "DECLINED";
        break;
      case "unclear_final":
        status = config.UNCLEAR_AFTER_CLARIFY_STATUS;
        break;
      default: // pending, clarifying
        status = "NO_REPLY";
    }
    decisions.set(g.id, { status, seats: 0 });
  }

  const escalate = [...guests]
    .sort((a, b) => a.row_order - b.row_order)
    .filter((g) => g.vip && decisions.get(g.id)!.status === "NO_REPLY")
    .map((g) => g.guest_id);

  const diet = new Map<DietaryCategory, number>();
  for (const g of guests) {
    const d = decisions.get(g.id)!;
    if (d.status !== "ATTENDING") continue;
    for (const item of g.dietary ?? []) {
      if (!config.DIETARY_CATEGORIES.includes(item.category)) continue;
      const n = Math.max(0, Math.min(d.seats, Math.floor(item.count || 0)));
      if (n > 0) diet.set(item.category, (diet.get(item.category) ?? 0) + n);
    }
  }
  const dietary = config.DIETARY_CATEGORIES.filter((c) => (diet.get(c) ?? 0) > 0).map((c) => ({ category: c, count: diet.get(c)! }));
  const total = [...decisions.values()].reduce((s, d) => s + (d.status === "ATTENDING" ? d.seats : 0), 0);
  return { decisions, total, escalate, dietary };
}

/** The exact host report body. Same text in the email, GET /report and the UI. */
export function formatReport(
  guests: Pick<Guest, "id" | "guest_id" | "row_order">[],
  result: Pick<SeatingResult, "decisions" | "total" | "dietary">,
): string {
  const lines = [...guests]
    .sort((a, b) => a.row_order - b.row_order)
    .map((g) => {
      const d = result.decisions.get(g.id)!;
      return `${g.guest_id} | ${d.status} | ${d.status === "ATTENDING" ? d.seats : 0}`;
    });
  const diet = result.dietary.length ? result.dietary.map((d) => `${d.category}: ${d.count}`).join("\n") : "None";
  return `${lines.join("\n")}\n\nTotal headcount: ${result.total}\n\nDietary requirements:\n${diet}`;
}
