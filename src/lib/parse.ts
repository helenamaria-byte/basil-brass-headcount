import * as XLSX from "xlsx";
import { config } from "./config";
import type { ValidationIssue } from "./types";

export interface ParsedGuest {
  guest_id: string;
  name: string;
  email: string;
  vip: boolean;
  row: number; // Excel row number
  row_order: number; // 0-based order in file
}

export interface ParsedEvent {
  event_id: string;
  event_name: string;
  venue_capacity: number;
  host_email: string;
  reminder_gap_minutes: number;
  rsvp_window_minutes: number;
}

export type ParseResult =
  | { ok: true; event: ParsedEvent; guests: ParsedGuest[]; warnings: string[] }
  | {
      ok: false;
      errors: ValidationIssue[];
      warnings: string[];
      /** Best-effort values so the host can still be told what's wrong. */
      eventId: string | null;
      eventName: string | null;
      hostEmail: string | null;
    };

type Cell = string | number | boolean | Date | null;

const EMAIL_RE =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/;

export function isValidEmail(s: string): boolean {
  if (!s || s.length > 254) return false;
  if (!EMAIL_RE.test(s)) return false;
  const [local] = s.split("@");
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;
  return true;
}

/** Lenient email cleanup: trims, strips "mailto:", takes the address out of "Name <a@b.c>", lowercases. */
export function cleanEmail(raw: Cell): string {
  let s = cellText(raw);
  if (!s) return "";
  s = s.replace(/^mailto:/i, "").trim();
  const m = s.match(/<([^>]+)>/);
  if (m) s = m[1].trim();
  return s.toLowerCase();
}

/** RFC 2606 / 6761 names that can never receive mail. */
export function isReservedDomain(email: string): boolean {
  const domain = (email.split("@")[1] ?? "").toLowerCase();
  if (/(^|\.)example\.(com|net|org)$/.test(domain)) return true;
  return ["example", "test", "invalid", "localhost"].includes(domain.split(".").pop() ?? "");
}

function cellText(v: Cell): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return "";
    return Number.isInteger(v) ? String(v) : String(v);
  }
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (v instanceof Date) return v.toISOString();
  // collapse inner whitespace including non-breaking spaces
  return String(v).replace(/[  -​﻿]/g, " ").replace(/\s+/g, " ").trim();
}

function cellNumber(v: Cell): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "boolean") return null;
  const s = cellText(v).replace(/,/g, "");
  if (!s) return null;
  if (!/^[-+]?\d*\.?\d+$/.test(s)) return NaN;
  return Number(s);
}

function normHeader(v: Cell): string {
  return cellText(v)
    .toLowerCase()
    .replace(/[\s\-./]+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .replace(/^_+|_+$/g, "");
}

const GUEST_ALIASES: Record<string, string[]> = {
  guest_id: ["guest_id", "guestid", "id", "guest_code"],
  name: ["name", "guest_name", "full_name"],
  email: ["email", "email_address", "e_mail", "guest_email", "email_id"],
  vip: ["vip", "is_vip", "vip_status"],
};

const EVENT_ALIASES: Record<string, string[]> = {
  event_id: ["event_id", "eventid", "event_code"],
  event_name: ["event_name", "name", "event", "eventname"],
  venue_capacity: ["venue_capacity", "capacity", "venuecapacity"],
  host_email: ["host_email", "host", "hostemail", "host_email_address"],
  reminder_gap_minutes: ["reminder_gap_minutes", "reminder_gap", "gap_minutes", "reminder_gap_mins", "reminder_gap_min"],
  rsvp_window_minutes: ["rsvp_window_minutes", "rsvp_window", "window_minutes", "rsvp_window_mins", "rsvp_window_min"],
};

interface Grid {
  rows: Cell[][];
  firstRow: number; // Excel row number of rows[0]
}

const MAX_SCAN_ROWS = 5000;
const MAX_SCAN_COLS = 60;

function readGrid(ws: XLSX.WorkSheet): Grid {
  const ref = ws["!ref"];
  if (!ref) return { rows: [], firstRow: 1 };
  const range = XLSX.utils.decode_range(ref);
  const lastRow = Math.min(range.e.r, range.s.r + MAX_SCAN_ROWS);
  const lastCol = Math.min(range.e.c, range.s.c + MAX_SCAN_COLS);
  const rows: Cell[][] = [];
  const merges = ws["!merges"] ?? [];
  for (let r = range.s.r; r <= lastRow; r++) {
    const row: Cell[] = [];
    for (let c = 0; c <= lastCol; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
      let v: Cell = null;
      if (cell && cell.t !== "e" && cell.t !== "z" && cell.v !== undefined) v = cell.v as Cell;
      row.push(v);
    }
    rows.push(row);
  }
  // Fill merged cells with their top-left value so merged header cells read correctly.
  for (const m of merges) {
    const tl = ws[XLSX.utils.encode_cell(m.s)] as XLSX.CellObject | undefined;
    const v = tl && tl.t !== "e" ? (tl.v as Cell) : null;
    for (let r = m.s.r; r <= Math.min(m.e.r, lastRow); r++)
      for (let c = m.s.c; c <= Math.min(m.e.c, lastCol); c++) {
        const ri = r - range.s.r;
        if (rows[ri] && rows[ri][c] === null) rows[ri][c] = v;
      }
  }
  return { rows, firstRow: range.s.r + 1 };
}

function isBlankRow(row: Cell[]): boolean {
  return row.every((v) => cellText(v) === "");
}

/** Finds the header row (first row in the top 15 that contains the key column) and maps fields to column indexes. */
function findHeader(
  grid: Grid,
  aliases: Record<string, string[]>,
  keyField: string,
): { headerIndex: number; cols: Record<string, number> } | null {
  const limit = Math.min(grid.rows.length, 15);
  for (let i = 0; i < limit; i++) {
    const normed = grid.rows[i].map(normHeader);
    const cols: Record<string, number> = {};
    for (const [field, names] of Object.entries(aliases)) {
      // exact field name wins over aliases
      let idx = normed.indexOf(field);
      if (idx < 0) idx = normed.findIndex((h) => names.includes(h));
      if (idx >= 0) cols[field] = idx;
    }
    if (cols[keyField] !== undefined) return { headerIndex: i, cols };
  }
  return null;
}

function parseVip(v: Cell): { vip: boolean; odd: boolean } {
  if (typeof v === "boolean") return { vip: v, odd: false };
  if (typeof v === "number") return { vip: v === 1, odd: v !== 0 && v !== 1 };
  const s = cellText(v).toLowerCase();
  if (["yes", "y", "true", "1", "vip", "x", "✓", "✔"].includes(s)) return { vip: true, odd: false };
  if (["", "no", "n", "false", "0", "-", "none"].includes(s)) return { vip: false, odd: false };
  return { vip: false, odd: true };
}

function detectFormat(buf: Uint8Array): "xlsx" | "xls" | null {
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) return "xlsx";
  if (buf.length >= 8 && buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0) return "xls";
  return null;
}

export function parseWorkbook(buf: Uint8Array): ParseResult {
  const errors: ValidationIssue[] = [];
  const warnings: string[] = [];
  const fileFail = (message: string, fix: string): ParseResult => ({
    ok: false,
    errors: [{ sheet: "File", row: null, field: null, message, fix }],
    warnings,
    eventId: null,
    eventName: null,
    hostEmail: null,
  });

  if (!buf || buf.length === 0) return fileFail("The file is empty (0 bytes).", "Upload the filled-in Basil & Brass template (.xlsx).");
  if (buf.length > config.MAX_FILE_BYTES)
    return fileFail(
      `The file is ${(buf.length / 1024 / 1024).toFixed(1)} MB. The limit is ${config.MAX_FILE_BYTES / 1024 / 1024} MB.`,
      "Remove images, extra sheets or formatting, or split the guest list.",
    );
  const fmt = detectFormat(buf);
  if (!fmt)
    return fileFail(
      "This is not an Excel file. The desk reads .xlsx (or .xls) files only.",
      "Save the guest list from Excel or Google Sheets as .xlsx and upload that file.",
    );

  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(buf, { type: "buffer", cellFormula: false, cellHTML: false, cellText: false, cellDates: true, WTF: false });
  } catch {
    return fileFail("The file could not be read as a spreadsheet. It may be corrupt or password-protected.", "Open it in Excel, save a fresh copy as .xlsx and upload again.");
  }
  if (!wb || !Array.isArray(wb.SheetNames) || wb.SheetNames.length === 0)
    return fileFail("The file has no sheets.", "Use the Basil & Brass template with sheets 'Guests' and 'Event'.");

  const findSheet = (names: string[]) => {
    const name = wb.SheetNames.find((n) => names.includes(String(n).trim().toLowerCase()));
    return name ? wb.Sheets[name] : undefined;
  };
  const guestsWs = findSheet(["guests", "guest", "guest list", "guest_list"]);
  const eventWs = findSheet(["event", "events", "event details"]);

  if (!guestsWs)
    errors.push({
      sheet: "Guests",
      row: null,
      field: null,
      message: "Sheet 'Guests' is missing",
      fix: `Add a sheet named 'Guests' with columns guest_id, name, email, vip. Sheets found: ${wb.SheetNames.map((n) => `'${n}'`).join(", ")}.`,
    });
  if (!eventWs)
    errors.push({
      sheet: "Event",
      row: null,
      field: null,
      message: "Sheet 'Event' is missing",
      fix: `Add a sheet named 'Event' with one row: event_id, event_name, venue_capacity, host_email, reminder_gap_minutes, rsvp_window_minutes. Sheets found: ${wb.SheetNames.map((n) => `'${n}'`).join(", ")}.`,
    });

  // ---------- Event sheet ----------
  let event: Partial<ParsedEvent> = {};
  let eventIdForReport: string | null = null;
  let eventNameForReport: string | null = null;
  let hostEmailForReport: string | null = null;

  if (eventWs) {
    const grid = readGrid(eventWs);
    const hdr = findHeader(grid, EVENT_ALIASES, "event_id");
    if (!hdr) {
      errors.push({
        sheet: "Event",
        row: grid.firstRow,
        field: "event_id",
        message: "Sheet 'Event' has no header row with an 'event_id' column.",
        fix: "Row 1 must hold the headers: event_id, event_name, venue_capacity, host_email, reminder_gap_minutes, rsvp_window_minutes.",
      });
    } else {
      const headerRowNo = grid.firstRow + hdr.headerIndex;
      for (const f of Object.keys(EVENT_ALIASES)) {
        if (hdr.cols[f] === undefined && f !== "event_name")
          errors.push({ sheet: "Event", row: headerRowNo, field: f, message: `Sheet 'Event' is missing the column '${f}'.`, fix: `Add a '${f}' column header in row ${headerRowNo}.` });
      }
      if (hdr.cols.event_name === undefined) warnings.push("Event sheet has no 'event_name' column; the event ID is used as its name.");
      const dataRows: { row: Cell[]; rowNo: number }[] = [];
      for (let i = hdr.headerIndex + 1; i < grid.rows.length; i++) {
        if (!isBlankRow(grid.rows[i])) dataRows.push({ row: grid.rows[i], rowNo: grid.firstRow + i });
      }
      if (dataRows.length === 0) {
        errors.push({ sheet: "Event", row: headerRowNo + 1, field: null, message: "Sheet 'Event' has no event row.", fix: `Fill in the event details in row ${headerRowNo + 1}.` });
      } else {
        if (dataRows.length > 1)
          errors.push({
            sheet: "Event",
            row: dataRows[1].rowNo,
            field: null,
            message: `Sheet 'Event' has ${dataRows.length} event rows; it must have exactly one.`,
            fix: "Upload one file per event. Delete the extra rows.",
          });
        const { row, rowNo } = dataRows[0];
        const get = (f: string): Cell => (hdr.cols[f] === undefined ? null : row[hdr.cols[f]] ?? null);

        const eventId = cellText(get("event_id"));
        if (hdr.cols.event_id !== undefined && !eventId)
          errors.push({ sheet: "Event", row: rowNo, field: "event_id", message: "event_id is empty.", fix: "Give the event an ID such as EV-01. It starts every email subject." });
        else if (eventId.length > 40)
          errors.push({ sheet: "Event", row: rowNo, field: "event_id", message: "event_id is longer than 40 characters.", fix: "Use a short ID such as EV-01." });
        else if (eventId.toUpperCase() === "SAMPLE")
          errors.push({ sheet: "Event", row: rowNo, field: "event_id", message: "event_id 'SAMPLE' is reserved for the built-in demo.", fix: "Use your own event ID, such as EV-01." });
        else if (/[\[\]\r\n]/.test(eventId))
          errors.push({ sheet: "Event", row: rowNo, field: "event_id", message: "event_id must not contain brackets or line breaks.", fix: "Use letters, numbers and dashes, such as EV-01." });
        if (eventId) eventIdForReport = eventId.slice(0, 40).replace(/[\[\]\r\n]/g, "");

        const eventName = cellText(get("event_name")) || eventId;
        if (hdr.cols.event_name !== undefined && !cellText(get("event_name")) && eventId) warnings.push("event_name is empty; the event ID is used as its name.");
        eventNameForReport = eventName || null;

        const host = cleanEmail(get("host_email"));
        if (hdr.cols.host_email !== undefined && !host)
          errors.push({ sheet: "Event", row: rowNo, field: "host_email", message: "host_email is empty, so nobody can receive the headcount.", fix: "Add the host's email address. The final report and any alerts go there." });
        else if (host && !isValidEmail(host))
          errors.push({ sheet: "Event", row: rowNo, field: "host_email", message: `host_email '${cellText(get("host_email"))}' is not a valid email address.`, fix: "Correct the host's email address (for example name@company.com)." });
        else if (host) hostEmailForReport = host;

        const num = (f: keyof ParsedEvent, label: string, integer: boolean): number | undefined => {
          if (hdr.cols[f] === undefined) return undefined;
          const raw = get(f);
          const n = cellNumber(raw);
          if (n === null) {
            errors.push({ sheet: "Event", row: rowNo, field: f, message: `${f} is missing.`, fix: `Enter the ${label} as a number greater than 0.` });
            return undefined;
          }
          if (Number.isNaN(n)) {
            errors.push({ sheet: "Event", row: rowNo, field: f, message: `${f} '${cellText(raw)}' is not a number.`, fix: `Enter the ${label} as a plain number, such as 60.` });
            return undefined;
          }
          if (n <= 0) {
            errors.push({ sheet: "Event", row: rowNo, field: f, message: `${f} must be greater than 0 (found ${n}).`, fix: `Enter the ${label} as a number greater than 0.` });
            return undefined;
          }
          if (integer && !Number.isInteger(n)) {
            errors.push({ sheet: "Event", row: rowNo, field: f, message: `${f} must be a whole number (found ${n}).`, fix: `Enter the ${label} as a whole number.` });
            return undefined;
          }
          if (n > 100000) {
            errors.push({ sheet: "Event", row: rowNo, field: f, message: `${f} is unrealistically large (${n}).`, fix: `Check the ${label}.` });
            return undefined;
          }
          return n;
        };
        const capacity = num("venue_capacity", "venue capacity (seats)", true);
        const gap = num("reminder_gap_minutes", "reminder gap in minutes", false);
        const window = num("rsvp_window_minutes", "RSVP window in minutes", false);

        if (gap !== undefined && window !== undefined && gap >= window)
          warnings.push(`Reminder gap (${gap} min) is not shorter than the RSVP window (${window} min), so no reminders will be sent.`);
        if (window !== undefined && window > config.WINDOW_WARN_MINUTES)
          warnings.push(`RSVP window is ${window} minutes; the owner expects the headcount within ${config.WINDOW_WARN_MINUTES} minutes of upload.`);

        event = {
          event_id: eventIdForReport ?? "",
          event_name: eventName,
          venue_capacity: capacity,
          host_email: host,
          reminder_gap_minutes: gap,
          rsvp_window_minutes: window,
        };
      }
    }
  }

  // ---------- Guests sheet ----------
  const guests: ParsedGuest[] = [];
  if (guestsWs) {
    const grid = readGrid(guestsWs);
    const hdr = findHeader(grid, GUEST_ALIASES, "guest_id") ?? findHeader(grid, GUEST_ALIASES, "email");
    if (!hdr) {
      errors.push({
        sheet: "Guests",
        row: grid.firstRow,
        field: "guest_id",
        message: "Sheet 'Guests' has no header row with 'guest_id' and 'email' columns.",
        fix: "Row 1 must hold the headers: guest_id, name, email, vip.",
      });
    } else {
      const headerRowNo = grid.firstRow + hdr.headerIndex;
      for (const f of ["guest_id", "email"])
        if (hdr.cols[f] === undefined)
          errors.push({ sheet: "Guests", row: headerRowNo, field: f, message: `Sheet 'Guests' is missing the column '${f}'.`, fix: `Add a '${f}' column header in row ${headerRowNo}.` });
      if (hdr.cols.name === undefined) warnings.push("Guests sheet has no 'name' column; guests are greeted with 'Hello'.");
      if (hdr.cols.vip === undefined) warnings.push("Guests sheet has no 'vip' column; everyone is treated as non-VIP.");

      const seenIds = new Map<string, number>();
      const seenEmails = new Map<string, number>();
      const oddVip: string[] = [];
      const noName: string[] = [];
      let order = 0;
      for (let i = hdr.headerIndex + 1; i < grid.rows.length; i++) {
        const row = grid.rows[i];
        if (isBlankRow(row)) continue;
        const rowNo = grid.firstRow + i;
        const get = (f: string): Cell => (hdr.cols[f] === undefined ? null : row[hdr.cols[f]] ?? null);
        const gid = cellText(get("guest_id"));
        const name = cellText(get("name"));
        const rawEmail = get("email");
        const email = cleanEmail(rawEmail);
        // A row with no ID, name or email (only stray notes or a VIP mark) is not a guest.
        if (!gid && !name && !email) continue;
        const who = gid ? `guest ${gid}` : name ? `'${name}'` : "this guest";

        if (hdr.cols.guest_id !== undefined && !gid)
          errors.push({ sheet: "Guests", row: rowNo, field: "guest_id", message: `Row ${rowNo}: ${who} has no guest_id.`, fix: "Give every guest a unique ID such as G001." });
        if (hdr.cols.email !== undefined && !email)
          errors.push({ sheet: "Guests", row: rowNo, field: "email", message: `Row ${rowNo}: ${who} has no email address.`, fix: `Add an email address for ${who}, or remove the row.` });
        else if (email && !isValidEmail(email))
          errors.push({ sheet: "Guests", row: rowNo, field: "email", message: `Row ${rowNo}: ${who} has an invalid email '${cellText(rawEmail)}'.`, fix: "Correct the address (for example name@company.com)." });

        if (gid) {
          const key = gid.toUpperCase();
          const prev = seenIds.get(key);
          if (prev !== undefined)
            errors.push({ sheet: "Guests", row: rowNo, field: "guest_id", message: `Duplicate guest_id '${gid}' in rows ${prev} and ${rowNo}.`, fix: "Every guest needs a different guest_id." });
          else seenIds.set(key, rowNo);
          if (gid.length > 40) errors.push({ sheet: "Guests", row: rowNo, field: "guest_id", message: `Row ${rowNo}: guest_id is longer than 40 characters.`, fix: "Use a short ID such as G001." });
        }
        if (email && isValidEmail(email)) {
          const prev = seenEmails.get(email);
          if (prev !== undefined)
            errors.push({ sheet: "Guests", row: rowNo, field: "email", message: `Duplicate email '${email}' in rows ${prev} and ${rowNo}.`, fix: "Each guest needs their own email address. Remove the duplicate or correct it." });
          else seenEmails.set(email, rowNo);
        }
        const { vip, odd } = parseVip(get("vip"));
        if (odd) oddVip.push(`${gid || `row ${rowNo}`} ('${cellText(get("vip"))}')`);
        if (!name && hdr.cols.name !== undefined) noName.push(gid || `row ${rowNo}`);
        guests.push({ guest_id: gid, name, email, vip, row: rowNo, row_order: order++ });
      }
      if (guests.length === 0 && hdr.cols.guest_id !== undefined && hdr.cols.email !== undefined)
        errors.push({ sheet: "Guests", row: headerRowNo + 1, field: null, message: "Guest list is empty", fix: `Add at least one guest below the header row (row ${headerRowNo + 1} onwards).` });
      if (guests.length > config.MAX_GUESTS)
        errors.push({
          sheet: "Guests",
          row: null,
          field: null,
          message: `Guest list has ${guests.length} guests; the limit is ${config.MAX_GUESTS} per event.`,
          fix: "Split the list into separate events or remove extra rows.",
        });
      if (grid.rows.length >= MAX_SCAN_ROWS && guests.length <= config.MAX_GUESTS)
        errors.push({ sheet: "Guests", row: null, field: null, message: `Guests sheet is too large (over ${MAX_SCAN_ROWS} rows).`, fix: `Keep the list under ${config.MAX_GUESTS} guests.` });
      if (oddVip.length) warnings.push(`Unrecognised VIP values treated as No: ${oddVip.slice(0, 10).join(", ")}${oddVip.length > 10 ? "…" : ""}.`);
      if (noName.length) warnings.push(`No name for ${noName.slice(0, 10).join(", ")}${noName.length > 10 ? "…" : ""}; they are greeted with 'Hello'.`);
      const reserved = guests.filter((g) => g.email && isValidEmail(g.email) && isReservedDomain(g.email));
      if (reserved.length && config.SKIP_RESERVED_DOMAINS)
        warnings.push(
          `${reserved.length} guest address(es) use a reserved test domain (such as example.com) that cannot receive mail; the desk will not email them: ${reserved
            .slice(0, 5)
            .map((g) => g.email)
            .join(", ")}${reserved.length > 5 ? "…" : ""}.`,
        );
    }
  }
  if (hostEmailForReport && isReservedDomain(hostEmailForReport) && config.SKIP_RESERVED_DOMAINS)
    warnings.push(`The host address ${hostEmailForReport} uses a reserved test domain and cannot receive mail; the report will be shown here only.`);

  if (errors.length > 0)
    return { ok: false, errors, warnings, eventId: eventIdForReport, eventName: eventNameForReport, hostEmail: hostEmailForReport };

  return { ok: true, event: event as ParsedEvent, guests, warnings };
}
