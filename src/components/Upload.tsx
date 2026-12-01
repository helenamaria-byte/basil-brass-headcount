"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { ValidationIssue } from "@/lib/types";

const MAX = 5 * 1024 * 1024;

interface Summary {
  eventId: string;
  eventName: string;
  hostEmail: string;
  capacity: number;
  guests: number;
  vips: number;
  gapMinutes: number;
  windowMinutes: number;
  closesAt: string;
  reminders: string[];
  testAddresses: number;
  sample: { id: string; name: string; email: string; vip: boolean }[];
  replaces: { name: string; startedAt: string | null } | null;
}

type State =
  | { kind: "idle" }
  | { kind: "checking"; name: string }
  | { kind: "confirm"; file: File; summary: Summary; warnings: string[] }
  | { kind: "blocked"; name: string; errors: ValidationIssue[]; hostNotified: boolean }
  | { kind: "started"; runId: string; name: string; guests: number; capacity: number; closesAt: string; warnings: string[] }
  | { kind: "error"; message: string };

function closeTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s?(am|pm|AM|PM)$/, (m) => " " + m.trim().toLowerCase());
}

function mins(n: number) {
  return n >= 120 ? `${(n / 60).toFixed(n % 60 ? 1 : 0)} hours` : `${n} min`;
}

/** The one action a host takes: drop the guest list. The file is checked in place. */
export function Upload() {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  /** Step 1: check the file and show what would happen. Nothing is recorded and nobody is emailed. */
  async function review(file: File) {
    if (file.size > MAX) return send(file); // shows the size problem through the normal blocked flow
    setState({ kind: "checking", name: file.name });
    try {
      const fd = new FormData();
      fd.append("file", file, file.name);
      const res = await fetch("/api/events/preview", { method: "POST", body: fd });
      const body: any = await res.json().catch(() => null);
      if (res.ok && body?.ok) {
        setState({ kind: "confirm", file, summary: body.summary, warnings: body.warnings ?? [] });
        return;
      }
      // Not a valid file: the normal flow records the problem and emails the host the list. Guests get nothing.
      await send(file);
    } catch {
      setState({ kind: "error", message: "Couldn't reach the desk. Check your connection and try again." });
    }
  }

  /** Step 2: the host confirmed. Now the invitations really go out. */
  async function send(file: File) {
    if (file.size > MAX) {
      setState({ kind: "blocked", name: file.name, hostNotified: false, errors: [{ sheet: "File", row: null, field: "file", message: `The file is ${(file.size / 1024 / 1024).toFixed(1)} MB; the limit is 5 MB.`, fix: "Remove images or extra sheets." }] });
      return;
    }
    setState({ kind: "checking", name: file.name });
    try {
      const fd = new FormData();
      fd.append("file", file, file.name);
      const res = await fetch("/api/events", { method: "POST", body: fd });
      const body: any = await res.json().catch(() => null);
      if (res.status === 201 && body?.runId) {
        setState({ kind: "started", runId: body.runId, name: body.eventName ?? file.name, guests: body.guests, capacity: body.capacity, closesAt: body.closesAt, warnings: body.warnings ?? [] });
        router.refresh();
      } else if (body?.status === "rejected") {
        setState({ kind: "blocked", name: file.name, errors: body.errors ?? [], hostNotified: Boolean(body.hostNotified) });
        router.refresh();
      } else if (res.status === 413) {
        setState({ kind: "blocked", name: file.name, hostNotified: false, errors: [{ sheet: "File", row: null, field: "file", message: "The file is too large to upload.", fix: "Keep it under 5 MB." }] });
      } else {
        setState({ kind: "error", message: body?.error ?? `Something went wrong (${res.status}). Please try again.` });
      }
    } catch {
      setState({ kind: "error", message: "Couldn't reach the desk. Check your connection and try again." });
    }
  }

  function pick(files: FileList | null) {
    const f = files?.[0];
    if (f) void review(f);
    if (input.current) input.current.value = "";
  }

  return (
    <div className="stack" id="upload">
      <label
        className={`drop ${over ? "over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          pick(e.dataTransfer.files);
        }}
      >
        <input ref={input} type="file" accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" onChange={(e) => pick(e.target.files)} />
        <div className="display" style={{ fontSize: 28 }}>{state.kind === "checking" ? `Checking ${state.name}…` : "Drop your guest list here"}</div>
        <p className="sub" style={{ margin: "6px 0 16px" }}>
          One Excel file per event. We check it and show you a summary; nothing is sent until you confirm.
        </p>
        <span className="btn brass" style={{ pointerEvents: "none" }}>
          Choose file
        </span>
        <p className="tiny sub" style={{ marginBottom: 0 }}>
          Need the format?{" "}
          <a href="/BasilBrass_Input_Template.xlsx" download onClick={(e) => e.stopPropagation()} className="brass">
            Download the template
          </a>
        </p>
      </label>

      {state.kind === "confirm" ? (
        <div className="confirm" role="region" aria-label="Check before sending">
          <div className="eyebrow brass">Check before anything is sent</div>
          <h2 className="display" style={{ fontSize: 26, margin: "4px 0 0" }}>
            {state.summary.eventName} <span className="mono tiny sub">{state.summary.eventId}</span>
          </h2>
          <dl>
            <dt>Guests</dt>
            <dd>
              <b>{state.summary.guests}</b> will each get an invitation ({state.summary.vips} VIP{state.summary.vips === 1 ? "" : "s"})
            </dd>
            <dt>Venue capacity</dt>
            <dd>
              <b>{state.summary.capacity}</b> seats, plus-ones included
            </dd>
            <dt>Host report goes to</dt>
            <dd>
              <b>{state.summary.hostEmail}</b>
            </dd>
            <dt>RSVPs close</dt>
            <dd>
              {mins(state.summary.windowMinutes)} after you confirm, at about <b>{closeTime(state.summary.closesAt)}</b> IST
            </dd>
            <dt>Reminders</dt>
            <dd>
              {state.summary.reminders.length
                ? `${state.summary.reminders.length} (at ${state.summary.reminders.map(closeTime).join(" and ")}), only to guests who haven't replied`
                : `none: the ${mins(state.summary.gapMinutes)} gap doesn't fit inside the ${mins(state.summary.windowMinutes)} window`}
            </dd>
          </dl>
          <div className="small sub" style={{ marginBottom: 6 }}>
            First guests in the file:
          </div>
          <ul className="guest-prev">
            {state.summary.sample.map((g) => (
              <li key={g.id}>
                {g.name || "(no name)"} {g.vip ? "♛ " : ""}· {g.email}
              </li>
            ))}
            {state.summary.guests > state.summary.sample.length ? <li>…and {state.summary.guests - state.summary.sample.length} more</li> : null}
          </ul>
          {state.summary.replaces ? (
            <div className="notice" style={{ marginBottom: 12 }}>
              <b>This replaces a live event.</b> {state.summary.replaces.name} ({state.summary.eventId}) is still collecting RSVPs. Confirming stops it and starts this one.
            </div>
          ) : null}
          {state.summary.testAddresses > 0 ? (
            <div className="notice" style={{ marginBottom: 12 }}>
              {state.summary.testAddresses} guest address(es) use a test domain such as example.com that can't receive mail, so the desk will record but not send those.
            </div>
          ) : null}
          {state.warnings.length ? (
            <ul className="small sub" style={{ paddingLeft: 18 }}>
              {state.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          ) : null}
          <div className="row">
            <button className="btn brass" type="button" onClick={() => void send(state.file)}>
              Send {state.summary.guests} invitation{state.summary.guests === 1 ? "" : "s"} now
            </button>
            <button className="btn ghost" type="button" onClick={() => setState({ kind: "idle" })}>
              Cancel: nothing was sent
            </button>
          </div>
          <p className="tiny sub" style={{ marginBottom: 0 }}>
            Wrong file? Cancel and pick another. Once you confirm, guests are emailed straight away.
          </p>
        </div>
      ) : null}

      {state.kind === "started" ? (
        <div className="result ok">
          <div>
            <b>✓ Looks good.</b> {state.guests} guest{state.guests === 1 ? "" : "s"}, {state.capacity} seats. Invitations are going out now, and RSVPs close at {closeTime(state.closesAt)}.
            {state.warnings.length ? <div className="tiny sub" style={{ marginTop: 6 }}>{state.warnings.map((w, i) => <div key={i}>Note: {w}</div>)}</div> : null}
          </div>
          <Link className="btn brass" href={`/events/${state.runId}`}>
            Open event →
          </Link>
        </div>
      ) : null}

      {state.kind === "blocked" ? (
        <div className="result bad">
          <div style={{ width: "100%" }}>
            <b>✋ Nothing was sent.</b> Fix {state.errors.length === 1 ? "this" : `these ${state.errors.length} things`} and drop the file again:
            <ul className="fixes">
              {state.errors.map((e, i) => (
                <li key={i}>
                  {e.message}
                  {e.fix ? <span className="sub"> {e.fix}</span> : null}
                </li>
              ))}
            </ul>
            <div className="tiny sub">{state.hostNotified ? "We've also emailed this list to the host." : "There's no valid host email in the file, so this list is shown here only."}</div>
          </div>
        </div>
      ) : null}

      {state.kind === "error" ? <div className="result bad">{state.message}</div> : null}
    </div>
  );
}
