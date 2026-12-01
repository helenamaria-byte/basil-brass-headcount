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
      <Link className={on("/tour")} href="/tour">▶ Tour</Link>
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
