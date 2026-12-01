"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Problems } from "@/components/Problems";
import type { ValidationIssue } from "@/lib/types";

const MAX = 5 * 1024 * 1024;

type State =
  | { kind: "idle" }
  | { kind: "uploading"; name: string }
  | { kind: "rejected"; name: string; errors: ValidationIssue[]; warnings: string[]; hostNotified: boolean }
  | { kind: "accepted"; name: string; runId: string; guests: number; closesAt: string; warnings: string[] }
  | { kind: "error"; message: string };

export function Upload() {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  async function send(file: File) {
    if (file.size > MAX) {
      setState({ kind: "rejected", name: file.name, hostNotified: false, warnings: [], errors: [{ sheet: "File", row: null, field: "file", message: `The file is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is 5 MB.`, fix: "Remove images or extra sheets, or split the guest list." }] });
      return;
    }
    setState({ kind: "uploading", name: file.name });
    try {
      const fd = new FormData();
      fd.append("file", file, file.name);
      const res = await fetch("/api/events", { method: "POST", body: fd });
      let body: any = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      if (res.status === 201 && body?.runId) {
        setState({ kind: "accepted", name: file.name, runId: body.runId, guests: body.guests, closesAt: body.closesAt, warnings: body.warnings ?? [] });
        router.push(`/events/${body.runId}`);
        return;
      }
      if (body?.status === "rejected") {
        setState({ kind: "rejected", name: file.name, errors: body.errors ?? [], warnings: body.warnings ?? [], hostNotified: Boolean(body.hostNotified) });
        return;
      }
      if (res.status === 413) {
        setState({ kind: "rejected", name: file.name, hostNotified: false, warnings: [], errors: [{ sheet: "File", row: null, field: "file", message: "The file is too large to upload.", fix: "Keep it under 5 MB." }] });
        return;
      }
      setState({ kind: "error", message: body?.error ?? `The server answered ${res.status}. Please try again.` });
    } catch {
      setState({ kind: "error", message: "Could not reach the desk. Check your connection and try again." });
    }
  }

  function pick(files: FileList | null) {
    const f = files?.[0];
    if (f) void send(f);
    if (input.current) input.current.value = "";
  }

  return (
    <div className="stack">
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
        <div className="display" style={{ fontSize: 26 }}>
          {state.kind === "uploading" ? `Checking ${state.name}…` : "Drop the guest list here"}
        </div>
        <p className="sub">or click to choose an .xlsx file · one file per event · up to 1,000 guests</p>
        <span className="btn brass" style={{ pointerEvents: "none" }}>
          Choose file
        </span>
      </label>

      {state.kind === "accepted" ? (
        <div className="card alert">
          <b className="green">✓ File checked.</b> Invitations are going out to {state.guests} guest{state.guests === 1 ? "" : "s"} now. Opening the live event…
        </div>
      ) : null}

      {state.kind === "error" ? <div className="card danger coral">{state.message}</div> : null}

      {state.kind === "rejected" ? (
        <div className="card danger">
          <div className="eyebrow coral">File blocked · {state.name}</div>
          <h2 className="display" style={{ margin: "6px 0 4px" }}>
            Paused before anything went out
          </h2>
          <p className="sub" style={{ marginTop: 0 }}>
            No guest has been emailed. Fix {state.errors.length === 1 ? "this problem" : `these ${state.errors.length} problems`} and upload the file again.
            {state.hostNotified ? " The host has been emailed the same list." : " There is no valid host email in the file, so this list is shown here only."}
          </p>
          <Problems errors={state.errors} warnings={state.warnings} />
          <div style={{ marginTop: 16 }}>
            <button className="btn brass" type="button" onClick={() => input.current?.click()}>
              Upload a fixed file
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
