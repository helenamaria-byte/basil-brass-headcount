"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * A scripted, self-playing walkthrough with a moving cursor: the whole flow, front and back.
 * Host uploads -> desk emails through Gmail -> guest's inbox -> RSVP page / free-text reply -> desk reads and records
 * -> live summary -> close, escalation, final report -> Excel -> host emails the caterer.
 * Runs entirely in the browser: no server, no waiting, nothing is sent.
 */
interface S {
  scene: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  file: boolean;
  confirm: boolean;
  sent: boolean;
  mailIn: boolean;
  open: boolean;
  plus: number;
  veg: boolean;
  answered: boolean;
  k: 0 | 1 | 2 | 3 | 4 | 5;
  rem: boolean;
  seats: number;
  esc: boolean;
  hostMail: boolean;
  fopen: boolean;
  xl: boolean;
  comp: boolean;
  csent: boolean;
}
const INIT: S = { scene: 1, file: false, confirm: false, sent: false, mailIn: false, open: false, plus: 0, veg: false, answered: false, k: 0, rem: false, seats: 0, esc: false, hostMail: false, fopen: false, xl: false, comp: false, csent: false };

type Step = { m: string } | { c: true } | { w: number } | { set: Partial<S> };

const SCRIPT: Step[] = [
  // 1 · host uploads, desk checks, host confirms
  { w: 500 }, { m: "choose" }, { c: true }, { set: { file: true } }, { w: 600 }, { set: { confirm: true } }, { w: 1300 },
  { m: "send" }, { c: true }, { set: { sent: true } }, { w: 900 },
  // 2 · the desk sends through Gmail; the guest's inbox
  { set: { scene: 2 } }, { w: 700 }, { set: { mailIn: true } }, { w: 1300 }, { m: "row" }, { c: true }, { set: { open: true } }, { w: 900 },
  { m: "yes" }, { c: true }, { w: 300 },
  // 3 · the guest chooses everything on one page and sends once
  { set: { scene: 3 } }, { w: 600 }, { m: "plus" }, { c: true }, { set: { plus: 1 } }, { w: 200 }, { m: "plus" }, { c: true }, { set: { plus: 2 } }, { w: 250 },
  { m: "veg" }, { c: true }, { set: { veg: true } }, { w: 400 }, { m: "submit" }, { c: true }, { set: { answered: true } }, { w: 1600 },
  // 4 · or replies in their own words; the desk reads it over IMAP
  { set: { scene: 4 } }, { w: 600 }, { set: { k: 1 } }, { w: 900 }, { m: "ksend" }, { c: true }, { set: { k: 2 } }, { w: 1500 }, { set: { k: 3 } }, { w: 1400 },
  { set: { k: 4 } }, { w: 700 }, { m: "ksend" }, { c: true }, { set: { k: 5 } }, { w: 1500 },
  // 5 · everything recorded, live
  { set: { scene: 5 } }, { w: 700 }, { set: { rem: true } }, { w: 1600 },
  // 6 · RSVPs close: seat, escalate, final report to the host's inbox
  { set: { scene: 6 } }, { w: 400 }, { set: { seats: 1 } }, { w: 300 }, { set: { seats: 2 } }, { w: 300 }, { set: { seats: 3 } }, { w: 600 },
  { set: { esc: true } }, { w: 900 }, { set: { hostMail: true } }, { w: 900 }, { m: "final" }, { c: true }, { set: { fopen: true } }, { w: 1800 },
  // 7 · Excel, then the host (not the desk) emails the caterer
  { set: { scene: 7 } }, { w: 500 }, { m: "excel" }, { c: true }, { set: { xl: true } }, { w: 900 }, { set: { comp: true } }, { w: 1300 },
  { m: "csend" }, { c: true }, { set: { csent: true } }, { w: 1500 },
  // 8 · end
  { set: { scene: 8 } }, { w: 500 },
];

const TITLES: Record<number, string> = {
  1: "1 · Upload the guest list. The desk checks it. You confirm.",
  2: "2 · The desk emails every guest through Gmail. Here's Neha's inbox.",
  3: "3 · Neha chooses everything on one page and sends once.",
  4: "4 · Kavya just replies in her own words. The desk reads it automatically.",
  5: "5 · Every answer is recorded and summarised live.",
  6: "6 · RSVPs close: seating, VIP escalation, final headcount email.",
  7 : "7 · Excel for the caterer. You send it; the desk never contacts the caterer.",
  8: "That's the whole flow.",
};

/** The "behind the scenes" strip: what the backend is doing at this moment. */
function Pipe({ steps, on }: { steps: string[]; on: number }) {
  return (
    <div className="tour-pipe" aria-label="Behind the scenes">
      <span className="tour-pipe-l">Behind the scenes</span>
      {steps.map((t, i) => (
        <span key={t} className={`tour-node ${i < on ? "done" : i === on ? "now" : ""}`}>
          {t}
        </span>
      ))}
    </div>
  );
}

function Gmail({ who, children }: { who: string; children: ReactNode }) {
  return (
    <div className="gm">
      <div className="gm-bar">
        <b>
          <span style={{ color: "#ea4335" }}>M</span> Gmail
        </b>
        <span>{who}</span>
      </div>
      {children}
    </div>
  );
}

export function Tour() {
  const [s, setS] = useState<S>(INIT);
  const [cur, setCur] = useState({ x: 40, y: 40, click: 0 });
  const [run, setRun] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const alive = useRef(true);

  const move = useCallback((id: string) => {
    const st = stage.current;
    const el = st?.querySelector<HTMLElement>(`[data-t="${id}"]`);
    if (!st || !el) return;
    const a = st.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    setCur((c) => ({ ...c, x: b.left - a.left + b.width / 2, y: b.top - a.top + b.height / 2 }));
  }, []);

  useEffect(() => {
    alive.current = true;
    setS(INIT);
    setCur({ x: 40, y: 40, click: 0 });
    (async () => {
      const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
      for (const step of SCRIPT) {
        if (!alive.current) return;
        if ("w" in step) await sleep(step.w);
        else if ("set" in step) {
          setS((p) => ({ ...p, ...step.set }));
          await sleep(60);
        } else if ("m" in step) {
          move(step.m);
          await sleep(800);
        } else {
          setCur((c) => ({ ...c, click: c.click + 1 }));
          await sleep(240);
        }
      }
    })();
    return () => {
      alive.current = false;
    };
  }, [run, move]);

  const done = s.scene === 8;
  return (
    <div>
      <div className="tour-title" aria-live="polite">
        {TITLES[s.scene]}
      </div>
      <div className="tour-stage" ref={stage}>
        {/* 1 · HOST: upload, check, confirm */}
        {s.scene === 1 ? (
          <div className="tour-pane">
            <div className="tour-drop">
              <div className="tour-h">Drop your guest list here</div>
              <div className="tour-mut">One Excel file per event</div>
              {!s.file ? (
                <span className="tour-btn brass" data-t="choose">Choose file</span>
              ) : (
                <span className="tour-file">📄 annual_dinner_guests.xlsx</span>
              )}
            </div>
            {s.confirm ? (
              <div className="tour-card gold">
                <div className="tour-eyebrow">The desk checked the file: check before anything is sent</div>
                <div className="tour-h2">Annual Client Dinner · EV-01</div>
                <div className="tour-rows">
                  <span>Guests</span><b>3 (1 VIP)</b>
                  <span>Capacity</span><b>60 seats</b>
                  <span>Host report to</span><b>host@company.com</b>
                  <span>Reminders</span><b>after 15 and 30 min</b>
                </div>
                {s.sent ? <div className="tour-ok">✓ Confirmed. Sending 3 invitations through Gmail…</div> : <span className="tour-btn brass" data-t="send">Send 3 invitations now</span>}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* 2 · the email goes out through Gmail; guest's inbox */}
        {s.scene === 2 ? (
          <div className="tour-pane">
            <Pipe steps={["Desk builds the email", "Sent via Gmail (SMTP)", "Lands in Neha's inbox"]} on={s.mailIn ? 3 : 1} />
            <Gmail who="neha@gmail.com">
              {!s.open ? (
                <div>
                  {s.mailIn ? (
                    <div className="gm-row new" data-t="row">
                      <b>Basil &amp; Brass RSVP Desk</b>
                      <span>[EV-01] You're invited: Annual Client Dinner</span>
                      <i>just now</i>
                    </div>
                  ) : null}
                  <div className="gm-row"><b>LinkedIn</b><span>3 people viewed your profile</span><i>9:12</i></div>
                  <div className="gm-row"><b>Swiggy</b><span>Your order is on the way</span><i>8:40</i></div>
                </div>
              ) : (
                <div className="tour-mail light">
                  <div className="tour-eyebrow">BASIL &amp; BRASS EVENTS · INVITATION</div>
                  <div className="tour-serif">Annual Client Dinner</div>
                  <div className="tour-rows dark"><span>Replies close</span><b>8:15 pm IST</b><span>Reference</span><b>EV-01</b></div>
                  <div className="tour-q">Will you be joining us?</div>
                  <div className="tour-yn">
                    <span className="tour-btn green" data-t="yes">Yes, I'll be there</span>
                    <span className="tour-btn white">Sorry, I can't make it</span>
                  </div>
                  <div className="tour-hint">Tap Yes: she picks everything on one page, nothing is sent until she presses send.</div>
                </div>
              )}
            </Gmail>
          </div>
        ) : null}

        {/* 3 · RSVP page: everything together, one send */}
        {s.scene === 3 ? (
          <div className="tour-pane tour-two">
            <div className="tour-mail light">
              <div className="tour-eyebrow">RSVP · one page, one send</div>
              {!s.answered ? (
                <>
                  <div className="tour-q">Yes, I'll be there ✓</div>
                  <div className="tour-line">Guests with me: <span className="tour-btn mini" data-t="plus">+</span> <b>{s.plus}</b></div>
                  <div className="tour-line">
                    Dietary: <span className={`tour-chip ${s.veg ? "on" : ""}`} data-t="veg">{s.veg ? "✓ " : ""}Vegetarian</span>
                    <span className="tour-chip">Vegan</span><span className="tour-chip">Jain</span><span className="tour-chip">Halal</span>
                  </div>
                  <div className="tour-sum">Your answer: Coming · {1 + s.plus} seat{s.plus === 0 ? "" : "s"}{s.veg ? " · Vegetarian" : ""}</div>
                  <span className="tour-btn green wide" data-t="submit">Send my answer</span>
                </>
              ) : (
                <div className="tour-ok dark">✓ Your answer is in: Coming · 3 seats · Vegetarian</div>
              )}
            </div>
            <div className="tour-stack">
              <Pipe steps={["Answer saved", "Seat + diet recorded", "Confirmation emailed"]} on={s.answered ? 3 : 0} />
              {s.answered ? (
                <Gmail who="neha@gmail.com">
                  <div className="gm-row new"><b>Basil &amp; Brass RSVP Desk</b><span>Thanks Neha! Noted: 3 seats, 2 Vegetarian</span><i>just now</i></div>
                </Gmail>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* 4 · free-text reply, read automatically */}
        {s.scene === 4 ? (
          <div className="tour-pane tour-two">
            <Gmail who="kavya@gmail.com">
              {s.k === 1 || s.k === 4 ? (
                <div className="gm-compose">
                  <div className="gm-to">To: Basil &amp; Brass RSVP Desk · Re: [EV-01] You're invited</div>
                  <div className="gm-body">{s.k === 1 ? "maybe, let me check" : "Yes, just me!"}</div>
                  <span className="tour-btn blue" data-t="ksend">Send</span>
                </div>
              ) : (
                <div>
                  <div className="gm-row"><b>You</b><span>{s.k >= 5 ? "Yes, just me!" : "maybe, let me check"}</span><i>sent</i></div>
                  {s.k >= 3 ? <div className="gm-row new"><b>Basil &amp; Brass RSVP Desk</b><span>Could you confirm yes or no? (we ask once)</span><i>just now</i></div> : null}
                </div>
              )}
            </Gmail>
            <div className="tour-stack">
              <Pipe steps={["Reply arrives in the desk inbox", "Read over IMAP", "Gemini understands it", "Recorded + answered"]} on={s.k >= 5 ? 4 : s.k >= 2 ? 2 : 0} />
              {s.k >= 2 ? <div className="tour-card"><div className="tour-eyebrow">What the desk understood</div><div className="tour-bub guest">“maybe, let me check”</div><div className="tour-chipline">→ not sure yet · asks once to confirm</div></div> : null}
              {s.k >= 5 ? <div className="tour-card"><div className="tour-bub guest">“Yes, just me!”</div><div className="tour-ok">✓ Understood: coming · 1 seat</div></div> : null}
            </div>
          </div>
        ) : null}

        {/* 5 · live recorded summary */}
        {s.scene === 5 ? (
          <div className="tour-pane">
            <div className="tour-card">
              <div className="tour-eyebrow">Live summary · Annual Client Dinner</div>
              <div className="tour-stats">
                <div><b>3</b><span>invited</span></div>
                <div><b>2</b><span>replied</span></div>
                <div><b>3</b><span>seats of 60</span></div>
                <div><b>2</b><span>vegetarian</span></div>
              </div>
              <div className="tour-g"><b>Neha Joshi</b><span className="tour-pill green">Coming · 3 seats</span></div>
              <div className="tour-g"><b>Kavya Iyer</b><span className="tour-pill green">Coming · 1 seat</span></div>
              <div className="tour-g"><b>Rohan Mehta ♛ VIP</b><span className={`tour-pill ${s.rem ? "coral" : "grey"}`}>{s.rem ? "Reminder 1 sent" : "Awaiting"}</span></div>
              <div className="tour-mut">Declined or opted-out guests are never emailed again. Reminders: two at most.</div>
            </div>
          </div>
        ) : null}

        {/* 6 · close */}
        {s.scene === 6 ? (
          <div className="tour-pane tour-two">
            <div className="tour-card">
              <div className="tour-eyebrow">RSVPs closed · seating</div>
              <div className="tour-seats">{Array.from({ length: 12 }, (_, i) => <i key={i} className={i < s.seats ? "g" : ""} />)}</div>
              <div className="tour-mut">VIPs first · never over capacity · overflow is told they're waitlisted</div>
              {s.esc ? <div className="tour-alert">♛ ESCALATION [G003]: Rohan (VIP) never replied. Your call.</div> : null}
            </div>
            <div className="tour-stack">
              {s.hostMail ? (
                <Gmail who="host@company.com">
                  {!s.fopen ? (
                    <div>
                      <div className="gm-row new"><b>Basil &amp; Brass RSVP Desk</b><span>[EV-01] Final headcount</span><i data-t="final">just now</i></div>
                      <div className="gm-row new"><b>Basil &amp; Brass RSVP Desk</b><span>[EV-01] ESCALATION [G003]</span><i>just now</i></div>
                    </div>
                  ) : (
                    <div className="tour-mail light">
                      <div className="tour-eyebrow">[EV-01] Final headcount</div>
                      <pre className="tour-pre dark">{`G001 | ATTENDING | 2
G002 | ATTENDING | 1
G003 | NO_REPLY  | 0

Total headcount: 3
Vegetarian: 2`}</pre>
                    </div>
                  )}
                </Gmail>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* 7 · Excel, host emails the caterer */}
        {s.scene === 7 ? (
          <div className="tour-pane tour-two">
            <div className="tour-card">
              <div className="tour-eyebrow">Final headcount · Annual Client Dinner</div>
              <div className="tour-h">3 attending · Vegetarian 2</div>
              {s.xl ? <div className="tour-file">📊 EV-01_final_headcount_for_caterer.xlsx<br /><small>headcount, dietary counts, attending guests · no email addresses</small></div> : <span className="tour-btn brass" data-t="excel">Download Excel for caterer</span>}
              <div className="tour-mut">The desk never contacts the caterer. You do.</div>
            </div>
            {s.comp ? (
              <Gmail who="host@company.com">
                <div className="gm-compose">
                  <div className="gm-to">To: orders@kitchenco.example</div>
                  <div className="gm-to">Subject: Headcount: Annual Client Dinner</div>
                  <div className="gm-body">Hi, final headcount attached: 3 guests, 2 vegetarian. Thanks!</div>
                  <div className="tour-file">📎 EV-01_final_headcount_for_caterer.xlsx</div>
                  {s.csent ? <div className="tour-ok dark">✓ Sent by you to the caterer</div> : <span className="tour-btn blue" data-t="csend">Send</span>}
                </div>
              </Gmail>
            ) : null}
          </div>
        ) : null}

        {s.scene === 8 ? (
          <div className="tour-pane tour-end">
            <div className="tour-serif big">Upload. Confirm. Done.</div>
            <div className="tour-mut">Real emails out, replies read automatically, one clean headcount for the caterer.</div>
            <Link className="tour-btn brass" href="/">Try it with your own list →</Link>
          </div>
        ) : null}

        <div className="tour-cursor" style={{ left: cur.x, top: cur.y }} aria-hidden="true">
          <svg width="22" height="26" viewBox="0 0 22 26"><path d="M2 2 L2 20 L7 15.5 L10.5 23 L13.5 21.6 L10 14.5 L17 14.5 Z" fill="#fff" stroke="#0b1711" strokeWidth="1.6" strokeLinejoin="round" /></svg>
          {cur.click > 0 ? <span key={cur.click} className="tour-ripple" /> : null}
        </div>
      </div>
      <div className="row" style={{ marginTop: 14, justifyContent: "space-between" }}>
        <span className="sub small">A scripted walkthrough with made-up people: nothing here is sent to anyone.</span>
        <button className="btn ghost small" type="button" onClick={() => setRun((n) => n + 1)}>{done ? "↻ Replay" : "↻ Restart"}</button>
      </div>
    </div>
  );
}
