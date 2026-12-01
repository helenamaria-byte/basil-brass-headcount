import { config } from "./config";

/** "6:45 pm" in IST */
export function fmtTimeIST(iso: string | Date | null | undefined): string {
  if (!iso) return "";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return d
    .toLocaleTimeString("en-IN", { timeZone: config.TIMEZONE, hour: "numeric", minute: "2-digit", hour12: true })
    .replace(/\s?(AM|PM|am|pm)$/, (m) => " " + m.trim().toLowerCase());
}

/** "Tue 1 Dec, 6:45 pm IST" */
export function fmtDateTimeIST(iso: string | Date | null | undefined): string {
  if (!iso) return "";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  const day = d.toLocaleDateString("en-IN", { timeZone: config.TIMEZONE, weekday: "short", day: "numeric", month: "short" });
  return `${day}, ${fmtTimeIST(d)} IST`;
}

export function addMinutes(iso: string | Date, minutes: number): Date {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Date(d.getTime() + minutes * 60_000);
}
