# RUN-ROOM: Deal Room runtime sweep

Environment: H2 only. Deal Room live build on 127.0.0.1:4321 (Angular development server), API on 127.0.0.1:8431, business date 11 Jan 2027, synthetic data (the Ashcombe & Hale demo room, ROOM-1001). We did not touch the demo ports. Read-only: we accepted nothing, signed nothing and sent nothing. We did not press Reset demo data, Accept proposal, Request a change, Mark done, Save, Send question or Start guided session.

Scripts: `work/RUN-ROOM/scripts/` (sweep.mjs, edges.mjs, shell.mjs, keyboard.mjs, skip.mjs, gp.mjs, focus_q.mjs, names.mjs, build_csv.py, write_findings.py). Owned table: `work/RUN-ROOM/room_runtime.csv` (158 rows: 120 screen loads plus 38 edge-state loads).

## What we ran

- Every built room page DR-ROOM-01 to 13, as every prospect persona the policy grants (30 screen and persona pairs), at 1440x900 and 390x844, light and dark. 120 loads, each in a fresh browser context.
- Dark mode: the room ignores the OS setting by default. Light is the default; "Dark (beta)" is a saved choice in the user menu (`dr.theme.v1`). We set that saved choice for the dark runs. With OS dark and no saved choice the page stays light (checked).
- Per load: screenshot, console errors, failed calls, axe-core (all rules), timings, horizontal overflow at 390, visible controls with disabled state, banners, an internal-term scan of the page text.
- Edge states at both widths: invite with no token, an unknown token, a JWT-looking expired token, the seeded expired token and the seeded revoked token; login; signed out; no access; an unknown route; six not-granted page and persona pairs; the unbuilt DR-ROOM-14; two area roots.
- Shell: help panel, user menu, the signed-out Sign in target, the G then P shortcut.
- Keyboard-only walk of home, Choose features, Hosting, Questions and Proposal (70 Tab presses each), the skip link from a fresh load, and the help panel by keyboard.

## Headline results

- 120 of 120 loads rendered the right page with its heading. Zero console errors on any built page.
- Failed calls: 20 of 120 loads logged an aborted sign-in or session call during boot. The page still rendered every time (F-RUN-ROOM-010).
- axe: no critical violations anywhere. Serious (colour contrast) on DR-ROOM-03, 06, 07 and 12 only. The DR-ROOM-07 hit is a false positive (label on a dark panel, clearly readable). Moderate: "region" on every page, and side panels nested in main on 06, 07 and 11.
- Overflow at 390: none, on all 60 phone loads. F-ROOM-016 (grids at 260 and 290 px minimum) is refuted at runtime.
- Load times (fresh context, development server): domcontentloaded median 3,748 ms; network idle median 4,588 ms, range 3,358 to 9,448. Phone and desktop are the same. Not a production figure (F-RUN-ROOM-009).
- Internal data shown to guests: no internal notes, internal scores, "(assisted)" tags or staff codes in any page body. We did see staff items in the shell: the screen id in Help, a random REF and the raw address with demoUser on the not-available page, "Business date" in the user menu, and "Reset demo data (Development only)" plus "Switch user" in every guest's user menu (F-RUN-ROOM-001, 008). The word "score" on Your requirements is the bank's own scoring scale and is correct for prospects.

## Per page, as each prospect meets it

| Page | Who | What they can do | Notes |
|---|---|---|---|
| Home DR-ROOM-01 | PBE PSP PIT PPR | Read the note, what we heard, team; page cards tagged "For you to do" | PBE and PSP see "Next step: Agree your evaluation dates, by 8 Jan 2027, Due 8 Jan 2027" three days after the date with no past-due cue. PIT and PPR get no next step (F-ROOM-014 confirmed). |
| How it works 02 | PBE PSP | Read | Not in PSP's rail; reached from home. |
| Capability map 03 | PBE | Layer filter chips | Gold link 3.57:1; dark chips fail contrast. |
| Your requirements 04 | PBE PIT PSP | Filter, search, expand answers | PIT sees technical lines only and the area filter is hidden. |
| Choose features 05 | PBE work, PSP read | PBE toggles features | PSP: checkboxes disabled, banner "Harriet Cole picks the features. You see the choice here." |
| Your brand 06 | PBE | Palettes, name, colours, logo, Save | Hex text fields have no accessible name (F-A11Y-010 confirmed). Preview button 2.71:1 (F-DSY-006 confirmed). |
| Hosting 07 | PIT work, PSP read | PIT picks six decisions and sees the live estimate | PSP: all choices disabled with a reason. UK London, FCA and GBP only (F-ROOM-006 confirmed). Selection shown by border colour. |
| Documents 08 | PIT work, PPR read | PIT types a name to enable Accept NDA; 3 downloads open, 3 locked | PPR: locked downloads disabled, banner says the IT lead signs. "1 downloads" (F-A11Y-008 confirmed). |
| Questions 09 | all four | Topic, question box (2000 limit shown), filters | Clear team-visibility line. |
| Our plan 10 | PSP work, PBE read | PSP marks our-side steps done | PBE sees "Your sponsor ticks your side's steps." |
| Proposal 11 | PSP work, PIT PPR read | PSP: Accept enabled at once; Request a change disabled until text is typed, with no stated reason | Shows "Ready for your review" while the plan says the proposal is shared by 22 Jan (F-RUN-ROOM-002). At 390 the decision box sits below the whole document. |
| Your sandbox 12 | PBE PIT | Read | "Ready to use 100%" while the plan says by 20 Jan (F-DISC-003 cluster confirmed at runtime). Milestones expose no done state to screen readers (F-A11Y-005 confirmed). |
| Try the sandbox 13 | PBE PIT | Three Start guided session buttons | Address is plain text. Not clicked. |

Not-granted pages (PPR on 03 and 13, PIT and PSP on 06, PBE on 07 and 11) and the unbuilt DR-ROOM-14 all give the same "This page isn't available to you" page. Area roots send a guest to their first page (PPR on /technical lands on Documents; PIT on /fit lands on Your requirements). Rails: PBE sees Home, Fit, Technical, Questions; PSP Home, Proposal, Questions; PIT Home, Technical, Questions; PPR Home and Questions only (F-ROOM-015 confirmed).

## Invite, login, signed out

- /invite with no token: "Open the room from your email". No call is made.
- Unknown token and a JWT-looking expired token: "We cannot open the room from this link" (API 404 NOT-FOUND).
- Seeded expired token: "You need a new link. This link expired on 6 Jan 2027. Ask Sam Okafor for a new one." (403 ROOM-INVITE-EXPIRED). Revoked: same heading, "no longer opens the room" (403).
- The token leaves the address bar in every case. No page offers a button or contact (F-RUN-ROOM-003).
- /home signed out goes to /login?returnUrl=%2Fhome, the demo picker. It is honest ("Demo sign-in. Guests arrive by their invite link ... It is not real security"), but lists four guests, usernames and a demo password hint.
- /signed-out says "Sign in again to continue where you left off". Its Sign in button opens the demo picker (F-ROOM-005 confirmed). The page has no main landmark.

## Keyboard

- Home: first Tab is "Skip to main content"; Enter moves focus to main; next Tab is the first card link. Order runs header, rail, main, in reading order.
- Choose features, Hosting, Questions: from a fresh load the first Tab lands on the next section tab, and Enter opens that page (F-RUN-ROOM-007).
- Focus visible on all 335 stops walked. The question box shows its ring on the field wrapper (gold border), which our script first read as missing; the screenshot shows it clearly.
- Help opens as a non-modal side panel, focus stays put, Escape does not close it; Close Help does.
- No modal dialogs exist on these pages for guests. Proposal accept has no dialog (left to RUN-CONFIRM).

## Static findings: runtime verdicts

Confirmed: F-ROOM-005, F-ROOM-006, F-ROOM-012, F-ROOM-014, F-ROOM-015, F-A11Y-005, F-A11Y-008, F-A11Y-010, F-DSY-006 (preview contrast), F-DISC-003 / F-BIZ-011 / F-AI-003 (sandbox always ready), F-ROOM-010 (Accept enabled on first view, no subject-to-contract wording seen; the click itself is RUN-CONFIRM's).
Refuted: F-ROOM-016 (no overflow at 390).
Unable to verify here: F-ROOM-004 (production build not running), F-ROOM-013 (needs a staff assisted write), F-ROOM-008 (the seeded brand colours are close to the room palette, so we cannot tell applied from not applied by eye), F-TECH-001 (expired saved sign-in not simulated).

## Language and tone

Prospect copy is warm, short and in "we" and "you". Good examples: "What we heard", "Ask us anything. We reply here.", "Your whole team can see questions and answers." Technical terms (UAT, SIT, OIDC, OpenAPI, RTO, RPO) appear only on IT-facing pages, where they fit. Staff wording leaks only through the shared shell (F-RUN-ROOM-008, F-RUN-ROOM-001).

## Limits

Timings are from a development server on localhost with a cold cache, so they show relative cost, not production speed. We did no screen-reader pass with a real reader, only axe and the accessibility tree. We ran no write actions, so error and success states after a save are not covered here.
