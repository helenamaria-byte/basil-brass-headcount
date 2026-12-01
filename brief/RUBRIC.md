# RUBRIC: Basil & Brass Headcount Desk

This is the contract. The build is done only when every **MUST** below passes on the **deployed** URL, not just locally. At the end, print this checklist with ✅/❌ and evidence (a command, test name or URL) for each line.

Marks follow the instructor's grading. "Auto" means the instructor's script checks it; "Manual" means a person does.

---

## A. Link opens: 10 marks (Auto)

- [ ] MUST: The production URL returns 200 for `/` with no cookies, no login, and no Vercel authentication page (prove with `curl -sI`).
- [ ] MUST: `/api/health` returns `{"ok":true}`.
- [ ] MUST: The home page renders with an empty database (no crash, a friendly empty state).
- [ ] MUST: No console errors on first load. No hard dependency on a third-party script that could fail.

## B. Case tests pass: 20 marks (Auto)

The script submits new files in the template format and runs them to completion.

- [ ] MUST: `POST /api/events` (multipart `file`) accepts the sample template and returns 201 JSON with `runId`, `eventId`, `closesAt`.
- [ ] MUST: The upload page accepts the same file by drag-and-drop or file picker, and processing **starts automatically** (no extra click).
- [ ] MUST: Invitations go to every guest's real address within about 1 minute of upload, each subject starting `[EVENT_ID]`.
- [ ] MUST: Guest replies sent by email are picked up within about 1 minute (IMAP plus a tick every minute from `pg_cron`).
- [ ] MUST: Every reply from a guest who hasn't declined or opted out gets a threaded reply from the desk, with the subject still starting `[EVENT_ID]`.
- [ ] MUST: Reminders go out at `gap` and `2 × gap` only to non-repliers, never more than 2, never after close.
- [ ] MUST: The window closes at `start + rsvp_window_minutes` (± 1 tick). The final report and any escalations are sent then.
- [ ] MUST: Works with any `event_id`, guest count (1–1,000) and timings (minutes), not just the sample.
- [ ] MUST: Re-uploading the same `event_id` works (new run; the old one is superseded and stops emailing).
- [ ] MUST: Several events can run at the same time without cross-talk.

## C. Output as expected: 15 marks (Auto)

- [ ] MUST: The host gets exactly one email with subject `[EVENT_ID] Final headcount`.
- [ ] MUST: One line per guest, in file order, exactly `GUEST_ID | STATUS | N`, with STATUS in {`ATTENDING`,`DECLINED`,`WAITLISTED`,`NO_REPLY`}.
- [ ] MUST: N = 1 + plus-ones for ATTENDING, and 0 otherwise.
- [ ] MUST: `Total headcount: X` equals the sum of the ATTENDING seats and is ≤ `venue_capacity`.
- [ ] MUST: Dietary counts per category, covering attending people only (plus-ones included if stated).
- [ ] MUST: Seating puts VIPs first, then others by the time of their clear yes. Parties are never split. Later smaller parties still fill free seats. Everyone who doesn't fit is `WAITLISTED` and gets a `[EVENT_ID] You're on the waitlist` email.
- [ ] MUST: Each VIP with no reply gets `NO_REPLY | 0` plus a separate `[EVENT_ID] ESCALATION [GUEST_ID]` email to the host at close.
- [ ] MUST: `GET /api/events/:runId/report` returns the same text as the email.

## D. Exceptions as expected: 15 marks (Auto)

Each case returns a clear error (HTTP 400 JSON plus an on-screen message), **sends zero guest emails**, emails the host the error list when the host email is valid, and leaves the app running.

| # | Input | Expected |
|---|---|---|
| D1 | `Guests` sheet missing | Rejected: "Sheet 'Guests' is missing" |
| D2 | `Event` sheet missing | Rejected |
| D3 | Guest list empty (headers only) | Rejected: "Guest list is empty" |
| D4 | A guest with no email | Rejected, naming the row and guest ID |
| D5 | A malformed guest email | Rejected, naming the row |
| D6 | No host email | Rejected. No email can be sent, so the UI/JSON error only |
| D7 | Malformed host email | Rejected |
| D8 | Duplicate guest IDs / duplicate emails | Rejected, naming both rows |
| D9 | Capacity / gap / window missing, text, 0 or negative | Rejected, naming the field |
| D10 | Not an Excel file, 0 bytes, corrupt, > 5 MB | Rejected cleanly |
| D11 | Several problems at once | **All** listed, not just the first |
| D12 | Gap ≥ window | Accepted with a warning; no reminders sent |
| D13 | VIP column missing or odd values | Accepted, VIP defaults to No, with a warning |

Runtime edge cases (must not crash, must behave as specified):

- [ ] E1 "maybe" → exactly one clarifying email → a clear answer updates the status.
- [ ] E2 Still unclear after clarification → `DECLINED | 0` (config flag documented).
- [ ] E3 Decline → no further emails of any kind.
- [ ] E4 "Stop emailing me" → no further emails of any kind.
- [ ] E5 Changes mind before close → latest clear answer wins.
- [ ] E6 Reply after close → ignored and logged.
- [ ] E7 Reply from an unknown sender, an auto-reply, a bounce or an empty body → handled, no crash.
- [ ] E8 Prompt-injection reply → no VIP change, plus-ones clamped, safe outcome.
- [ ] E9 LLM down or timing out → rule fallback, else clarify. The event still completes.
- [ ] E10 Overlapping ticks → no duplicate emails (unique constraints proven by a test).

## E. Demo video: 20 marks (Manual, recorded by the student)

- [ ] MUST: `DEMO_SCRIPT.md` exists: a 3–4 minute narrated flow covering the problem, upload, live replies and reverts, close, report and escalation, invalid file, and why the host stays the human gate.
- [ ] MUST: The app has a smooth demo path (short timings work, the activity feed shows each step live).

## F. GitHub repository: 10 marks (Manual)

- [ ] MUST: The repo is **public**, has the complete code, no secrets (scan for keys), and a `.env.example`.
- [ ] MUST: The README covers the live URL, API contract, rules and assumptions table, the architecture (scheduler layers), and how to run the tests.

## G. Vercel deployment: 10 marks (Manual)

- [ ] MUST: Production runs the latest `main` commit (deployed by the GitHub Action on push; show the commit SHA on `/api/health`).
- [ ] MUST: All env vars are set in Vercel production; none are hardcoded.

---

## Quality bars (not graded directly, but they protect the marks above)

- Reply eval: ≥ 40 cases, 0 false "yes" on no / maybe / opt-out cases, ≥ 90% overall.
- Simulation suite covers every rule in `CLAUDE.md` section 4.
- The UI follows the Direction A reference in spirit (see `CLAUDE.md` section 13); exact pixel matching is not required.
- Real emails only ever go to addresses from an uploaded file, or to `SMOKE_TEST_INBOX` during the smoke test. Never to `example.com` or invented addresses.

## Definition of done

Every MUST is ✅ on the deployed URL. All tests are green in CI. The live smoke test has passed end to end. The student has received the live URL, repo URL, `DEMO_SCRIPT.md`, and the list of config flags they may need to flip after confirming with Mihirr.
