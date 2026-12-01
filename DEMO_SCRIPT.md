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
3. Open two tabs: the live site and your Gmail inbox.

---

## 1. The problem (20 s)

Basil & Brass runs about fifteen client dinners a month. Today someone emails every guest, chases the people who don't answer, decodes replies like "will bring my wife" or "maybe, let me check", and keeps a spreadsheet. One event in three ends with the wrong number, and the caterer over-orders: forty to sixty thousand rupees each time.

This is the Headcount Desk. The host does one thing, upload the list, and gets one thing back: the right number.

## 2. Upload (25 s)

*On the home page, drag the demo file onto "Drop your guest list here".*

The desk checks the whole file first and shows a summary: how many guests and VIPs, the capacity, where the host report goes, when RSVPs close and when reminders go. Nothing has been sent yet; this is the moment to catch a wrong file. *(Click "Send 4 invitations now".)*

*Click "Open event".*

One big number and one sentence: how many seats are taken, who hasn't replied, and when RSVPs close. *(Switch to Gmail and show an invitation: the subject starts with the event ID, it greets the guest by name and asks three things.)*

## 3. Replies (60 s)

*In Gmail, reply to Neha's invitation:* "Yes! Bringing my husband, we're both vegetarian."
*Reply to Kavya's:* "maybe, let me check"
*Reply to Arjun's:* "Sorry, can't make it."

*Back on the event page (it updates itself within a minute).*

The top still answers the only question that matters: how many seats are taken. The depth sits in the tabs below.

*Open the Guests tab.* One line per guest: what they said, and what the desk did. Neha: noted 2 seats, 2 Vegetarian. Kavya: asked once to confirm. Arjun: declined, won't be emailed again.

*Click Neha's name (opens Conversations).* The whole thread: our invitation, her reply, what the desk understood (and that Gemini read it), and the answer it sent back in the same thread. Reading free text is the only AI step; everything else is plain rules.

*Reply to Kavya's clarifying email:* "Yes, just me." *(Her status flips to Coming.)*

*Open Overview.* Rohan is a VIP and hasn't replied, so he's flagged at the top. The panel shows the desk's next step, a reminder with a countdown, and never more than two. *Open the Report tab:* this is exactly the email I'd get if RSVPs closed right now.

## 4. The result (45 s)

*Wait for the countdown to reach zero, or cut and come back.*

RSVPs closed and the page turned into the answer: **3 attending** out of 3 seats, dietary needs underneath. VIPs get seats first, then guests in the order they replied, and parties are never split.

*Switch to Gmail.* I got two emails: first a separate **ESCALATION [G004]**, because Rohan is a VIP who never replied. He isn't counted; it's my call. Then the **Final headcount**: one line per guest in the exact format, the total, and the dietary counts. *(Back on the site, open "Details": the same email text is there.)*

## 5. A bad file (25 s)

*Drop the broken copy on the home page.*

If the file is wrong, nothing goes out. The desk lists every problem in plain words, here a guest with no email and no host email, and says how to fix each. If the host email had been valid, the host would get this list by email too.

## 6. Why the host stays the human check (20 s)

The owner wanted the number sent straight to the caterer. The desk never does that: it talks to guests and the host only. *(Click "Copy for caterer".)* I check the number, then I pass it on. The software does the chasing; a person signs off on the order.

## Short on time? Use the demo instead of steps 2–4

*On Home, click "▶ Start the demo", then don't touch anything.* It plays by itself in under a minute with real email both ways: three guests and three cases. Everything but the guests' words is the real desk. The page narrates each step as it happens, tracks the three guests live, and scrolls on its own. You'll see:
1. **Neha** reply "Yes! Bringing my husband, we're both vegetarian": understood as 2 seats, 2 vegetarian, answered in the same thread.
2. **Kavya** reply "maybe, let me check": the desk asks her once to confirm; she answers "Yes, just me!" and is counted.
3. **Rohan** (VIP) never replies: reminders, then at close a separate ESCALATION email and the final headcount.

Talk over it, step by step, and open your inbox mid-demo to show the real emails arriving (the host report goes to the main address). Say plainly that the guests' replies are sent from the desk's own mailbox as stand-ins, since it can't send as their accounts. Everything after that is the genuine pipeline.

## 7. Under the hood (10 s, optional)

*Show the GitHub repo and `/api/health`.*

The repo is public, every push is tested and deployed automatically, and the health page shows the exact commit that's live. A scheduler runs every minute, so reminders and the report go out on time even when nobody has the page open.
