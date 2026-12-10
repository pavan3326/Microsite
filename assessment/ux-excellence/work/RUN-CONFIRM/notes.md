# RUN-CONFIRM: runtime confirmation of static findings

Environment: the disposable H2 stack only (API 8431, Studio 4320, Deal Room 4321), business date pinned at 11 Jan 2027, no mail. We drove the real UI with Playwright (Chromium, headless, one browser at a time) and read the API only through the browser's own network log. All names we typed were made up ("Northwind Test Bank", "Test Guest One", "RC Test ..."). Finding ids use the prefix F-RUNC so they do not clash with other runtime workstreams.

Scripts: `work/RUN-CONFIRM/scripts/`. Raw results: `evidence/runtime/`. Screenshots: `evidence/screenshots/run-confirm/` (names follow screen_persona_width_theme).

Timings are machine times with no human think time. "Cold" means a fresh browser context that signs in by URL first.

## Verdicts at a glance

| Item | Finding | Verdict |
|---|---|---|
| 1 Quick room to guest | F-DISC-001, F-PER-006 | Confirmed. New: the follow-on link leads to another client's room (F-RUNC-001) |
| 2 Expired saved sign-in | F-TECH-001 | Confirmed in both apps |
| 3 BUH types a leadership URL | F-PER-001 | Confirmed. The challenge's no-access guess is refuted: the pages open |
| 4 Undo window | F-INT-007 | Confirmed: Undo still showing 4.8 s after the send; tab close loses the accept |
| 5 Reachability, 10 Read grants | F-PER-002 | Confirmed: 1 of 10 reachable by clicking |
| 6 Readiness fix links | F-DISC-002 | Partly. The knowledge fix link works; the line lists do not match; status text is wrong |
| 7 Proposal accept | F-ROOM-010 | Confirmed, and worse: the accepted figure changes afterwards (F-RUNC-002) |
| 8 Conflict and validation | F-TECH-003, F-A11Y-004 | Confirmed: toasts gone at about 6 s, fields never marked, own change dropped |

## 1. Quick room to a guest

We made a room as SEL on New room: name, made-up site, Extract brand preview, two Continue clicks, Generate. That is 4 clicks and 2 fields. It landed on Check and send with the room RM-NEW-101. Mark verified and Submit moved it to In approval. As FAP we pressed Approve & publish. There was no confirmation step. The room showed "Published demo private link" with a demo.deal-studio.example address under an honest notice: "Approval creates a reserved demo link, not a live external room."

Then we pressed Manage buying-team access as SEL. It opened Room access for Ashcombe & Hale Private Bank, the one seeded guest room. The list of guest rooms (GET /deal-rooms) holds only that room. There is no room picker, and adding ?room=RM-NEW-101 changed nothing.

We went on and invited a made-up person with a northwind-test.example address. The invite was created in the Ashcombe & Hale room. Opening the personal link on 4321 showed the Ashcombe & Hale room home, with that bank's needs, plan and Intellect team, to the new guest. The published slug address on 4321 gave "This page isn't available to you".

So the journey ends at Check and send. No prospect can ever open the Northwind room. The blocker stands. The follow-on link also creates a real cross-client exposure path today. The challenge called F-ROOM-002 latent; we showed a Sales lead can reach it by following the obvious link (F-RUNC-001).

## 2. Expired saved sign-in

The sign-in token sits only in sessionStorage (ds.demo.auth.v1 in the studio, dr.demo.auth.v1 in the room). There is no auth cookie. We changed the token's last characters, which makes the server reject it the same way as an expired token, and reloaded.

Both apps stayed on the boot skeleton ("Loading Deal Studio", "Loading the deal room", aria-busy true) for as long as we watched: 16.1 s in the studio, 15.4 s in the room. No message, no way out except clearing storage.

We also raised the in-app banner ("Your session has ended. Sign in again to carry on.") by making the API answer 401. Pressing Sign in again reloaded straight into the same skeleton; it was still there after 30 s. Under the banner the studio page also said "We could not load this page. Check your connection and try again", which names the wrong cause (F-RUNC-008).

## 3. BU head and the leadership screens

BUH's rail shows Home, Sales lead workspace and Deal desk. Home says read-only screens open from their deal or bid. No leadership link exists anywhere we looked. Typing /leadership, or any of the three leadership screens, opened the full page. So the screens work, but only for a BU head who knows the address. We also noticed "Buyer Engagement" in a pilot measure title (F-RUNC-010).

## 4. Undo window on bulk accept

As FNL we accepted 4 lines under policy. The Undo toast appeared at 0.35 s. We kept the pointer on it, as a person reaching for Undo would. The approvals went to the server at 10.14 s, but the toast kept offering Undo because it pauses while hovered. We pressed Undo at 15.0 s and got "Too late to undo: the lines are approved." So Undo can be on screen for at least 4.8 s after it stopped being possible.

Closing the tab 3 s after accepting sent nothing and gave no leave warning. On reopening, the two lines were still waiting. Leaving inside the app (clicking Home) did send the approvals at once. So only the tab close loses the decision.

## 5. Reachability of Read grants

We took 10 Read grants across six personas and crawled from Home through every in-app link (5 to 31 pages each), also scanning buttons for the screen's name. Only 1 of 10 was reachable by clicking: FNL reaches Import the RFP from Scale, then the Bid plan link. The other 9 have no way in. A Sales lead has no presales, deal desk, sandbox or knowledge entry at all, so Submission, Sandbox lifetime, Discounts and Proof are unreachable for them. This supports the static count; our sample rate (90 percent unreachable) is in line with 60 of 74.

## 6. Readiness check and its fix links

As PLA on Wealth the check showed 5 of 6, with a Knowledge gap. The "Fix on Knowledge upload" link opened the upload screen with the line already chosen. We recorded a batch and re-ran: 6 of 6. So this fix link does clear its check, which refutes part of F-DISC-002.

Three problems remain, all observed:
- The "upload" is a typed file name and typed row counts. Typing 0 rejected clears the check (F-RUNC-005).
- The status line says "Ready to publish" at 5, 4 and even 3 of 6. The PLP view correctly hides Publish with "The line opens once every check passes", so the card contradicts itself (F-RUNC-004).
- The product lines have three sets of names: readiness uses iGCB / Wealth, iGTB / Corporate Liquidity and eMACH.ai Core; the admin product lines screen (the registration fix target) lists eMACH.ai Custody, Lending and Wealth; New room offers Intellect Wealth, Digital Core and GTB. So registering a line on the admin screen cannot help the check, as DISC said. New room offers templates for lines that fail readiness, with no cue (F-RUNC-006).

We did not complete a new line registration as ADM; our script closed the custom pickers. The list mismatch is direct evidence on its own.

## 7. Accepting the proposal as the sponsor

Accept proposal acts on one click. No dialog, no summary, no "subject to contract". The banner then reads "Accepted by Jonathan Reeve on 10 Dec 2026, 1:37pm". That is the real clock; the business date is 11 Jan 2027 and the accepted version is dated 8 Jan 2027 (F-RUNC-003).

Then, as the evaluator, we ticked one extra feature. The proposal still said Accepted, same reference, but now showed 9 features, 23 weeks and a Year 1 total of 610,600 instead of 578,600. No new version was added to the history. When we removed the feature it went back. The accepted figure is not fixed (F-RUNC-002). The narrower NDA point from the challenge was not retested.

## 8. Errors and conflicts

Conflict: two browser contexts as the evaluator on Choose features. The second save got a 412. The person saw "A colleague changed the selection. We have loaded the latest." in a toast that was gone between 5.3 and 6.3 s. Their own tick was dropped and nothing marked it (F-RUNC-007).

Validation: on Your brand, an empty display name and a bad colour each got a 422 that names the field. The screen showed only a toast, gone at about 6 s, with no aria-invalid and no inline message. The studio invite does better: Preview email stays disabled with "Fill in name, email and role."

We restored the brand values afterwards ("Ashcombe & Hale", #1D4A33, #BF9659). The palette id now reads "custom" instead of "forest-gold".

## Journeys timed

See journey_timings.csv.
- RFP import to first approved answer: 5 clicks, 1 field (the file), 2 screens. Upload to 3 lines created took 0.95 s; most of the 8.8 s total was the second person's cold sign-in and load (7.7 s). Bid set-up beforehand took 28 clicks and 14 fields.
- Bid readiness to submission: the final approver needs 2 clicks (tick, Approve and lock). Cold loads were 7.9 s and 7.5 s. We did not measure the time from Approve to locked; our wait matched text already on the page. The reload confirmed the bid was locked.
- Knowledge readiness to publish: 2 clicks and 1 field across two people; the check took 0.16 s and publish about 13 ms. The published tag jumped from v2027.5 to v2027.7 because running the check also bumps the version.

## Dark mode and small screens

With the OS set to dark at 390 px, all three spot-checked screens stayed light. The app ships light by default, with a theme choice (System, Light, Dark (beta)) in the user menu. No sideways scroll at 390 px on those three screens. We did not audit dark mode further; it was not in this brief.

## State we changed on the shared H2 stack

Room RM-NEW-101 (published); guest "Test Guest One" in ROOM-1001; bulk accepts on BID-2027-001 and BID-2027-002; BID-2027-002 submitted and locked; new bids BID-2027-003 and BID-2027-004 (synthetic 3-line CSV); knowledge batch UPL-2 and two line publishes for iGCB / Wealth; proposal PROP-AH-2027-02 accepted; brand saved twice and restored. Other workstreams reading these records should expect them.
