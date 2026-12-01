"use client";

import { useState } from "react";

const DIET = ["Vegetarian", "Vegan", "Jain", "Gluten-free", "Nut allergy", "Dairy-free", "Halal", "Other"];

interface Props {
  gid: string;
  t: string;
  name: string;
  eventName: string;
  closes: string;
  eventId: string;
  initial: { answer: "yes" | "no" | null; plus: number; diet: Record<string, number> };
}

/** One page, every choice together, one button. Nothing is sent until "Send my answer". */
export function RsvpForm({ gid, t, name, eventName, closes, eventId, initial }: Props) {
  const [answer, setAnswer] = useState<"yes" | "no" | null>(initial.answer);
  const [plus, setPlus] = useState(initial.plus);
  const [diet, setDiet] = useState<Record<string, number>>(initial.diet);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const party = 1 + plus;

  const toggle = (d: string) =>
    setDiet((cur) => {
      const n = { ...cur };
      if (n[d]) delete n[d];
      else n[d] = 1;
      return n;
    });
  const setCount = (d: string, v: number) => setDiet((cur) => ({ ...cur, [d]: Math.max(1, Math.min(party, v)) }));

  const summary =
    answer === "no"
      ? "Not coming"
      : answer === "yes"
        ? `Coming · ${party} seat${party === 1 ? "" : "s"}${Object.keys(diet).length ? ` · ${Object.entries(diet).map(([k, n]) => `${Math.min(n, party)} ${k}`).join(", ")}` : " · no dietary needs"}`
        : "Choose yes or no";

  async function send() {
    if (!answer) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/rsvp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ gid, t, answer, plus: answer === "yes" ? plus : 0, diet: answer === "yes" ? Object.entries(diet).map(([category, count]) => ({ category, count: Math.min(count, party) })) : [] }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.ok) setDone(body.summary);
      else setErr(body?.error ?? "Something went wrong. Please try again.");
    } catch {
      setErr("We couldn't reach the server. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <div className="rs-card">
        <div className="rs-kicker">Basil &amp; Brass Events · Thank you</div>
        <h1 className="rs-title">Your answer is in</h1>
        <p className="rs-sum">{done}</p>
        <p className="rs-p">
          We've noted it{name ? `, ${name}` : ""}, and a confirmation is on its way to your email. You can change your answer on this page until RSVPs close at {closes}.
        </p>
        <button className="rs-btn rs-ghost" type="button" onClick={() => setDone(null)}>
          Change my answer
        </button>
      </div>
    );

  return (
    <div className="rs-card">
      <div className="rs-kicker">Basil &amp; Brass Events · RSVP</div>
      <h1 className="rs-title">{eventName}</h1>
      <div className="rs-rows">
        <div>
          <span>Replies close</span>
          <b>{closes}</b>
        </div>
        <div>
          <span>Reference</span>
          <b>{eventId}</b>
        </div>
      </div>
      <p className="rs-p">{name ? `Dear ${name},` : "Hello,"}</p>
      <p className="rs-q">Will you be joining us?</p>
      <div className="rs-two">
        <button type="button" className={`rs-btn ${answer === "yes" ? "rs-on" : ""}`} aria-pressed={answer === "yes"} onClick={() => setAnswer("yes")}>
          Yes, I'll be there
        </button>
        <button type="button" className={`rs-btn ${answer === "no" ? "rs-on rs-no" : ""}`} aria-pressed={answer === "no"} onClick={() => setAnswer("no")}>
          Sorry, I can't make it
        </button>
      </div>

      {answer === "yes" ? (
        <div className="rs-box">
          <div className="rs-kicker rs-green">Also tell us</div>
          <p className="rs-p">
            <b>Is anyone coming with you?</b> How many are you bringing?
          </p>
          <div className="rs-step" role="group" aria-label="Guests coming with you">
            <button type="button" aria-label="One fewer guest" onClick={() => setPlus(Math.max(0, plus - 1))} disabled={plus === 0}>
              −
            </button>
            <span>
              <b>{plus}</b> {plus === 1 ? "guest" : "guests"} with me
            </span>
            <button type="button" aria-label="One more guest" onClick={() => setPlus(Math.min(10, plus + 1))} disabled={plus === 10}>
              +
            </button>
          </div>
          <p className="rs-p">
            <b>Any dietary requirements</b> for anyone in your party? <span className="rs-mute">(tick all that apply)</span>
          </p>
          <div className="rs-chips">
            {DIET.map((d) => (
              <button key={d} type="button" className={`rs-chip ${diet[d] ? "rs-chip-on" : ""}`} aria-pressed={Boolean(diet[d])} onClick={() => toggle(d)}>
                {diet[d] ? "✓ " : ""}
                {d}
              </button>
            ))}
          </div>
          {party > 1 && Object.keys(diet).length > 0 ? (
            <div className="rs-counts">
              <div className="rs-mute">How many people in your party for each?</div>
              {Object.keys(diet).map((d) => (
                <div key={d} className="rs-step rs-small">
                  <span>{d}</span>
                  <button type="button" aria-label={`Fewer ${d}`} onClick={() => setCount(d, diet[d] - 1)}>
                    −
                  </button>
                  <b>{Math.min(diet[d], party)}</b>
                  <button type="button" aria-label={`More ${d}`} onClick={() => setCount(d, diet[d] + 1)}>
                    +
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="rs-summary" aria-live="polite">
        Your answer: <b>{summary}</b>
      </div>
      {err ? <div className="rs-err">{err}</div> : null}
      <button type="button" className="rs-send" disabled={!answer || busy} onClick={send}>
        {busy ? "Sending…" : "Send my answer"}
      </button>
      <p className="rs-mute rs-foot">Nothing is sent until you press this button. You can change your answer here any time before RSVPs close. Prefer email? Just reply to the invitation in your own words.</p>
      <p className="rs-sign">
        With warm regards,
        <br />
        <b>Basil &amp; Brass Events</b>
      </p>
    </div>
  );
}
