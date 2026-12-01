import Link from "next/link";
import type { ReactNode } from "react";
import type { GuestLabel } from "@/lib/views";

export function Ring({ value, max, size = 140, stroke = 14, color = "var(--brass)", children }: { value: number; max: number; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const frac = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${c * frac} ${c}`} />
      </svg>
      <div className="center">{children}</div>
    </div>
  );
}

const LABEL_CLASS: Record<GuestLabel, string> = {
  Attending: "green",
  Awaiting: "coral",
  Clarifying: "blue",
  Declined: "grey",
  "Opted out": "grey",
  "Not counted": "grey",
  Waitlisted: "brass",
  "No reply": "coral",
  Bounced: "coral",
};

export function StatusPill({ label }: { label: GuestLabel }) {
  return <span className={`pill ${LABEL_CLASS[label]}`}>{label}</span>;
}

export function RunStatusPill({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    active: ["green", "Collecting RSVPs"],
    closing: ["brass", "Closing"],
    closed: ["blue", "Headcount sent"],
    superseded: ["grey", "Replaced by newer upload"],
    rejected: ["coral", "File blocked"],
  };
  const [cls, text] = map[status] ?? ["grey", status];
  return (
    <span className={`pill ${cls}`}>
      <span className="dot" />
      {text}
    </span>
  );
}

export function Vip() {
  return <span className="vip">♛ VIP</span>;
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: { href: string; label: string } }) {
  return (
    <div className="empty">
      <h2 className="display">{title}</h2>
      {children ? <p>{children}</p> : null}
      {action ? (
        <p>
          <Link className="btn brass" href={action.href}>
            {action.label}
          </Link>
        </p>
      ) : null}
    </div>
  );
}

export function SetupNeeded() {
  return (
    <div className="card danger">
      <h2 className="display">The desk isn't connected to its database yet</h2>
      <p className="sub">SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not set on this deployment. Uploads will start working as soon as they are.</p>
    </div>
  );
}
