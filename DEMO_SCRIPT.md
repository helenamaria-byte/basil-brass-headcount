# Demo script (3–4 minutes)

Read this aloud while you share your screen. Text in *italics* is what you do. Plain text is what you say.

**Before you record (5 minutes of setup)**

1. Make a demo file from the template with 4 guests whose emails are plus-addresses of your own Gmail, so every email lands in your inbox:
   - `G001 · Neha Joshi · you+neha@… · Yes`
   - `G002 · Arjun Rao · you+arjun@… · No`
   - `G003 · Kavya Iyer · you+kavya@… · No`
   - `G004 · Rohan Mehta · you+rohan@… · Yes` (the VIP who will stay silent)
   - Event sheet: `EV-DEMO · Annual Client Dinner · 3 · <your Gmail> · 2 · 6` (capacity 3, reminder after 2 min, window 6 min).
2. Make a second, broken copy: delete Rohan's email and clear the host_email cell.
3. Open three tabs: the live site, your Gmail inbox, and the GitHub repo.

---

## 1. The problem (20 s)

Basil & Brass runs about fifteen client dinners a month. Today someone emails every guest, chases the people who don't answer, decodes replies like "will bring my wife" or "maybe, let me check", and keeps a spreadsheet. One event in three ends with the wrong number, and the caterer over-orders: forty to sixty thousand rupees each time.

This is the Headcount Desk. The host uploads the guest list, and nobody on the team chases anyone again.

## 2. Upload (30 s)

*Click "+ New event". Drag the demo file onto the drop zone.*

The desk checks the whole file first. It's valid, so there's no "Send" button: invitations go out straight away, and I land on the live event.

*Point at the countdown, the stepper and the guest table.*

The window closes in six minutes. Every guest has an invitation (*switch to Gmail and show one*): the subject starts with the event ID in brackets, it greets them by name and asks three things: are you coming, are you bringing anyone, any dietary needs.

## 3. Live replies and the desk's answers (60 s)

*In Gmail, reply to Neha's invitation:* "Yes! Bringing my husband, we're both vegetarian."
*Reply to Kavya's:* "maybe, let me check"
*Reply to Arjun's:* "Sorry, can't make it."

*Back on the live page (it refreshes itself within a minute).*

The one AI step is reading these replies. Neha's reply is understood as attending, two seats, two vegetarian, and she's already had an answer in the same thread: "Noted: 2 seats." Kavya was unclear, so she got exactly one clarifying question. Arjun declined, so the desk will never email him again, not even a reply.

*Reply to Kavya's clarifying email:* "Yes, just me."

Now she's attending. The conversation panel shows every message and what the desk understood from it.

Rohan is a VIP and hasn't answered. He's on the watch list, and after two minutes he gets a reminder, never more than two. *(Point at the activity feed.)* Everything the desk does is logged here.

## 4. Close, report and escalation (45 s)

*Wait for the countdown to hit zero (or cut the video and come back).*

The window has closed. *Show the final headcount view.* Capacity is three: VIPs first, then by reply time, and parties are never split. Neha's party of two and Kavya fill the three seats.

*Switch to Gmail.* The host got two emails: first, a separate **ESCALATION [G004]**, because Rohan is a VIP who never replied. He isn't counted, and it's the host's call. Then the **Final headcount**: one line per guest, exactly in this format, the total, and the dietary counts. *(Show the email next to the "host's email" panel: they're identical, and so is the /report API.)*

Guests who got seats received a confirmation; anyone who didn't fit would be told clearly they're on the waitlist.

## 5. An invalid file (25 s)

*Upload the broken copy.*

If the file doesn't make sense, nothing goes out to guests. The desk lists every problem at once: where it is, why it matters and how to fix it. Here there's no host email, so it can't email anyone and shows the list on screen. When the host email is valid, the host also gets the list by email.

## 6. Why the host stays the human gate (20 s)

The owner wanted the number sent straight to the caterer. The brief says no, and I agree: the desk talks to guests and the host only. It never contacts the caterer. The host checks the number, then uses **Copy for caterer** to pass it on. Automation does the chasing; a person signs off on the order.

## 7. Under the hood (10 s, optional)

*Show the GitHub repo and `/api/health`.*

The repo is public, every push is tested and deployed to Vercel automatically, and the health endpoint shows the exact commit that's live. A scheduler runs every minute so reminders and the report go out on time even when nobody has the page open.
