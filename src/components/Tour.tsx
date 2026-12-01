"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

/** A scripted, self-playing walkthrough with a moving cursor. No server, no waiting, nothing is sent. */
interface S {
  scene: 1 | 2 | 3 | 4 | 5;
  file: boolean;
  confirm: boolean;
  sent: boolean;
  rsvp: boolean;
  plus: number;
  veg: boolean;
  answered: boolean;
  kav: 0 | 1 | 2 | 3;
  rem: boolean;
  seats: number;
  esc: boolean;
  report: boolean;
  xl: boolean;
}
const INIT: S = { scene: 1, file: false, confirm: false, sent: false, rsvp: false, plus: 0, veg: false, answered: false, kav: 0, rem: false, seats: 0, esc: false, report: false, xl: false };

type Step = { m: string } | { c: true } | { w: number } | { set: Partial<S> };

const SCRIPT: Step[] = [
  // 1 · upload, check, confirm
  { w: 600 }, { m: "choose" }, { c: true }, { set: { file: true } }, { w: 700 }, { set: { confirm: true } }, { w: 1300 },
  { m: "send" }, { c: true }, { set: { sent: true } }, { w: 1000 },
  // 2 · a guest answers everything on one page
  { set: { scene: 2 } }, { w: 700 }, { m: "yes" }, { c: true }, { set: { rsvp: true } }, { w: 700 },
  { m: "plus" }, { c: true }, { set: { plus: 1 } }, { w: 250 }, { m: "plus" }, { c: true }, { set: { plus: 2 } }, { w: 300 },
  { m: "veg" }, { c: true }, { set: { veg: true } }, { w: 500 }, { m: "submit" }, { c: true }, { set: { answered: true } }, { w: 1100 },
  // 3 · free-text replies, understood
  { set: { scene: 3 } }, { w: 700 }, { m: "kavreply" }, { c: true }, { set: { kav: 1 } }, { w: 1100 }, { set: { kav: 2 } }, { w: 1200 },
  { m: "kavreply" }, { c: true }, { set: { kav: 3 } }, { w: 900 }, { set: { rem: true } }, { w: 1100 },
  // 4 · close: seating, escalation, final report, Excel
  { set: { scene: 4 } }, { w: 500 }, { set: { seats: 1 } }, { w: 350 }, { set: { seats: 2 } }, { w: 350 }, { set: { seats: 3 } }, { w: 700 },
  { set: { esc: true } }, { w: 1300 }, { set: { report: true } }, { w: 1500 }, { m: "excel" }, { c: true }, { set: { xl: true } }, { w: 1400 },
  // 5 · end
  { set: { scene: 5 } }, { w: 600 },
];

const TITLES: Record<number, string> = {
  1: "Upload the guest list. Check it. Confirm.",
  2: "A guest answers everything on one page.",
  3: "Or replies in their own words. The desk understands.",
  4: "RSVPs close: seat, escalate, report, Excel for the caterer.",
  5: "That's the whole flow.",
};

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
          await sleep(850);
        } else {
          setCur((c) => ({ ...c, click: c.click + 1 }));
          await sleep(260);
        }
      }
    })();
    return () => {
      alive.current = false;
    };
  }, [run, move]);

  const done = s.scene === 5;
  return (
    <div>
      <div className="tour-title" aria-live="polite">
        <span className="tour-step">{s.scene} / 5</span> {TITLES[s.scene]}
      </div>
      <div className="tour-stage" ref={stage}>
        {s.scene === 1 ? (
          <div className="tour-pane">
            <div className="tour-drop">
              <div className="tour-h">Drop your guest list here</div>
              <div className="tour-mut">One Excel file per event</div>
              {!s.file ? (
                <span className="tour-btn brass" data-t="choose">
                  Choose file
                </span>
              ) : (
                <span className="tour-file">📄 annual_dinner_guests.xlsx</span>
              )}
            </div>
            {s.confirm ? (
              <div className="tour-card gold">
                <div className="tour-eyebrow">Check before anything is sent</div>
                <div className="tour-h2">Annual Client Dinner · EV-01</div>
                <div className="tour-rows">
                  <span>Guests</span><b>3 (1 VIP)</b>
                  <span>Capacity</span><b>60 seats</b>
                  <span>Host report to</span><b>host@company.com</b>
                  <span>Reminders</span><b>after 15 and 30 min</b>
                </div>
                {s.sent ? (
                  <div className="tour-ok">✓ 3 invitations sent</div>
                ) : (
                  <span className="tour-btn brass" data-t="send">
                    Send 3 invitations now
                  </span>
                )}
              </div>
            ) : null}
          </div>
        ) : null}

        {s.scene === 2 ? (
          <div className="tour-pane tour-two">
            <div className="tour-mail">
              <div className="tour-eyebrow">BASIL &amp; BRASS EVENTS · INVITATION</div>
              <div className="tour-serif">Annual Client Dinner</div>
              <div className="tour-mut">Dear Neha, will you be joining us?</div>
              <div className="tour-yn">
                <span className="tour-btn green" data-t="yes">Yes, I'll be there</span>
                <span className="tour-btn light">Sorry, I can't make it</span>
              </div>
            </div>
            {s.rsvp ? (
              <div className="tour-card">
                {!s.answered ? (
                  <>
                    <div className="tour-eyebrow">RSVP · one page, one send</div>
                    <div className="tour-line">
                      Guests with me:
                      <span className="tour-btn mini" data-t="plus">+</span>
                      <b>{s.plus}</b>
                    </div>
                    <div className="tour-line">
                      Dietary: <span className={`tour-chip ${s.veg ? "on" : ""}`} data-t="veg">{s.veg ? "✓ " : ""}Vegetarian</span>
                      <span className="tour-chip">Vegan</span>
                      <span className="tour-chip">Jain</span>
                    </div>
                    <div className="tour-sum">Coming · {1 + s.plus} seat{s.plus === 0 ? "" : "s"}{s.veg ? " · Vegetarian" : ""}</div>
                    <span className="tour-btn green wide" data-t="submit">Send my answer</span>
                  </>
                ) : (
                  <div className="tour-ok">✓ Answer in: Coming · 3 seats · Vegetarian</div>
                )}
              </div>
            ) : null}
          </div>
        ) : null}

        {s.scene === 3 ? (
          <div className="tour-pane tour-two">
            <div className="tour-card">
              <div className="tour-eyebrow">Live tracking</div>
              <div className="tour-g"><b>Neha Joshi</b><span className="tour-pill green">Coming · 3 seats</span></div>
              <div className="tour-g">
                <b>Kavya Iyer</b>
                <span className={`tour-pill ${s.kav === 3 ? "green" : s.kav >= 1 ? "blue" : "grey"}`}>{s.kav === 3 ? "Coming · 1 seat" : s.kav >= 1 ? "Asked once to confirm" : "Awaiting"}</span>
              </div>
              <div className="tour-g">
                <b>Rohan Mehta ♛ VIP</b>
                <span className={`tour-pill ${s.rem ? "coral" : "grey"}`}>{s.rem ? "Reminder 1 sent" : "Awaiting"}</span>
              </div>
            </div>
            <div className="tour-card">
              <div className="tour-eyebrow">Kavya's emails</div>
              <div className="tour-bub desk">Invitation sent</div>
              {s.kav >= 1 ? <div className="tour-bub guest">“maybe, let me check”</div> : null}
              {s.kav >= 2 ? <div className="tour-bub desk">Could you confirm yes or no? (asked once)</div> : null}
              {s.kav >= 3 ? <div className="tour-bub guest">“Yes, just me!”</div> : null}
              {s.kav === 0 || s.kav === 2 ? (
                <span className="tour-btn light" data-t="kavreply">✉ Kavya replies</span>
              ) : null}
              {s.kav === 3 ? <div className="tour-ok">✓ Understood: coming · 1 seat</div> : null}
            </div>
          </div>
        ) : null}

        {s.scene === 4 ? (
          <div className="tour-pane tour-two">
            <div className="tour-card">
              <div className="tour-eyebrow">RSVPs closed · seating</div>
              <div className="tour-seats">
                {Array.from({ length: 12 }, (_, i) => (
                  <i key={i} className={i < s.seats * (i < 2 ? 1 : 1) && i < s.seats + (s.seats === 3 ? 0 : 0) ? (i === 0 ? "vip" : "g") : ""} />
                ))}
              </div>
              <div className="tour-mut">VIPs first · never over capacity · overflow told they're waitlisted</div>
              {s.esc ? (
                <div className="tour-alert">♛ ESCALATION [G003]: Rohan (VIP) never replied. Your call.</div>
              ) : null}
            </div>
            {s.report ? (
              <div className="tour-card">
                <div className="tour-eyebrow">[EV-01] Final headcount</div>
                <pre className="tour-pre">{`G001 | ATTENDING | 2
G002 | ATTENDING | 1
G003 | NO_REPLY  | 0

Total headcount: 3
Vegetarian: 2`}</pre>
                {s.xl ? (
                  <div className="tour-ok">⬇ Excel for caterer downloaded (no emails in it)</div>
                ) : (
                  <span className="tour-btn brass" data-t="excel">Download Excel for caterer</span>
                )}
              </div>
            ) : null}
          </div>
        ) : null}

        {s.scene === 5 ? (
          <div className="tour-pane tour-end">
            <div className="tour-serif big">Upload. Confirm. Done.</div>
            <div className="tour-mut">The desk never contacts the caterer: you stay in control.</div>
            <Link className="tour-btn brass" href="/">
              Try it with your own list →
            </Link>
          </div>
        ) : null}

        <div className="tour-cursor" style={{ left: cur.x, top: cur.y }} aria-hidden="true">
          <svg width="22" height="26" viewBox="0 0 22 26">
            <path d="M2 2 L2 20 L7 15.5 L10.5 23 L13.5 21.6 L10 14.5 L17 14.5 Z" fill="#fff" stroke="#0b1711" strokeWidth="1.6" strokeLinejoin="round" />
          </svg>
          {cur.click > 0 ? <span key={cur.click} className="tour-ripple" /> : null}
        </div>
      </div>
      <div className="row" style={{ marginTop: 14, justifyContent: "space-between" }}>
        <span className="sub small">A scripted walkthrough: nothing here is sent to anyone.</span>
        <button className="btn ghost small" type="button" onClick={() => setRun((n) => n + 1)}>
          {done ? "↻ Replay" : "↻ Restart"}
        </button>
      </div>
    </div>
  );
}
