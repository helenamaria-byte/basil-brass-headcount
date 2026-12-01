"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/** Guests' RSVP pages are standalone: no host navigation around them. */
export function HideOnRsvp({ children }: { children: React.ReactNode }) {
  const p = usePathname() || "/";
  return p.startsWith("/rsvp") ? null : <>{children}</>;
}

export function Nav() {
  const p = usePathname() || "/";
  const on = (href: string) => ((href === "/" ? p === "/" : p.startsWith(href)) ? "on" : "");
  return (
    <nav className="nav" aria-label="Main">
      <Link className={on("/")} href="/">Home</Link>
      <Link className={on("/events")} href="/events">Events</Link>
      <Link className={on("/guests")} href="/guests">Guests</Link>
      <Link className={on("/reports")} href="/reports">Reports</Link>
      <Link className={on("/how")} href="/how">How it works</Link>
    </nav>
  );
}

/** Re-renders the server page every few seconds while the tab is visible, so live state stays current. */
export function AutoRefresh({ seconds = 12 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return null;
}

function fmt(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

export function Countdown({ to, done = "closing…", className }: { to: string; done?: string; className?: string }) {
  const target = new Date(to).getTime();
  const [now, setNow] = useState<number | null>(null);
  const router = useRouter();
  const fired = useRef(false);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (now !== null && now >= target && !fired.current) {
      fired.current = true;
      setTimeout(() => router.refresh(), 4000);
    }
  }, [now, target, router]);
  if (now === null) return <span className={className}>&nbsp;</span>;
  return (
    <span className={className} suppressHydrationWarning>
      {now >= target ? done : fmt(target - now)}
    </span>
  );
}

/** Demo progress: elapsed / total with a bar, and what the desk is doing right now. */
export function DemoBar({ startedAt, closesAt, done, now: nowText }: { startedAt: string; closesAt: string; done: boolean; now: string }) {
  const start = new Date(startedAt).getTime();
  const end = new Date(closesAt).getTime();
  const [t, setT] = useState<number | null>(null);
  useEffect(() => {
    setT(Date.now());
    const id = setInterval(() => setT(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  const total = Math.max(1, end - start);
  const el = done ? total : Math.min(total, Math.max(0, (t ?? start) - start));
  const m = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
  return (
    <div className="demo-bar" role="status">
      <div className="row between">
        <span>
          <b className="blue">{done ? "Demo finished" : "Demo running"}</b> <span className="sub small">· nothing to click, it plays by itself</span>
        </span>
        <span className="mono small" suppressHydrationWarning>
          {m(el)} / {m(total)}
        </span>
      </div>
      <div className="bar" style={{ margin: "10px 0" }}>
        <i style={{ width: `${(el / total) * 100}%`, background: done ? "var(--blue)" : "var(--green)", transition: "width .5s linear" }} />
      </div>
      <div className="small" style={{ color: "var(--ink-2)" }}>
        {done ? "That was the whole flow: upload, invite, chase, read, answer, seat, report." : `Now: ${nowText}`}
      </div>
    </div>
  );
}

/** Keeps the newest step of the story in view while the demo plays. */
export function AutoScroll({ count, enabled }: { count: number; enabled: boolean }) {
  const end = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (enabled) end.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [count, enabled]);
  return <div ref={end} aria-hidden="true" />;
}

/** Starts (or reopens) the built-in sample event and goes to it. */
export function SampleButton({ className = "btn ghost", label = "Try a sample event" }: { className?: string; label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          try {
            const res = await fetch("/api/demo", { method: "POST" });
            const body = await res.json().catch(() => null);
            if (body?.runId) router.push(`/events/${body.runId}`);
            else setErr(body?.error ?? "Couldn't start the sample. Please try again.");
          } catch {
            setErr("Couldn't reach the desk. Please try again.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Starting…" : label}
      </button>
      {err ? <span className="coral small">{err}</span> : null}
    </>
  );
}

export function CopyButton({ text, label, className = "btn ghost" }: { text: string; label: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          const ta = document.createElement("textarea");
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          try {
            document.execCommand("copy");
          } catch {}
          ta.remove();
        }
        setDone(true);
        setTimeout(() => setDone(false), 2000);
      }}
    >
      {done ? "Copied ✓" : label}
    </button>
  );
}
