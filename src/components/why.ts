import type { ValidationIssue } from "@/lib/types";

/** "Why it matters" for each kind of file problem, shown next to where it is and how to fix it. */
export function whyItMatters(e: ValidationIssue): string {
  switch (e.field) {
    case "host_email":
      return "The final headcount and any VIP alerts go to the host. Without a working address nobody gets the number.";
    case "email":
      return "Guests are reachable by email only. A missing or broken address means that guest is never invited.";
    case "guest_id":
      return "Every line of the final report starts with the guest ID, so each guest needs a unique one.";
    case "venue_capacity":
      return "Seating never exceeds capacity, so the desk must know how many seats there are.";
    case "reminder_gap_minutes":
      return "Reminders to non-repliers are timed from this gap.";
    case "rsvp_window_minutes":
      return "The window decides when RSVPs close and the host receives the headcount.";
    case "event_id":
      return "Every email subject starts with the event ID so the host and guests can find the thread.";
    case "file":
      return "The desk can only read an Excel file in the Basil & Brass template.";
  }
  if (e.sheet === "File") return "The desk can only read an Excel file in the Basil & Brass template.";
  if (/Guest list is empty/.test(e.message)) return "With no guests there is nobody to invite.";
  if (/missing/i.test(e.message) && e.field === null) return "The desk reads the guests and the event details from these two sheets.";
  if (/event row/.test(e.message)) return "One file is one event: the desk needs exactly one row of event details.";
  return "The desk checks the whole file before anything goes out, so nobody gets a wrong email.";
}

export function where(e: ValidationIssue): string {
  return [e.sheet === "File" ? "File" : `Sheet '${e.sheet}'`, e.row ? `row ${e.row}` : null, e.field ? `column ${e.field}` : null].filter(Boolean).join(" · ");
}
