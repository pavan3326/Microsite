# ROOM workstream: the Deal Room as a prospect meets it

Static analysis only. We read the room app, the shared shell, the room API and its fixture, the design docs, the seed registers and the Deal Room 2.0 UK sample (as text, with python -I). Nothing was run. Every claim below is either observed in code (with file and line), a documented requirement (with its source), or our heuristic opinion, and we say which.

## How we walked it

Invitation link, then /invite, then the room shell and home (DR-ROOM-01), then every built page (DR-ROOM-02 to 13), then signed-out, session-expired and not-available. On the server we traced every guest endpoint: RoomController (published content), RoomWorkspaceController (workflow document pages) and the publisher that builds what guests read.

A note for the coordinator: the seed summary lists DR-ROOM-02 to 13 as "not routed". They are routed. The routes are built at run time from BUILT_SCREENS (app.routes.ts lines 42 to 52, core/built-screens.ts). Only DR-ROOM-14 and 15 are unrouted, by design (consoles.ts lines 6 to 9).

## First impression and purpose

Observed. The invitation page is good. A bad link gets one plain sentence that names the person who invited them ("This link expired on 6 Jan 2027. Ask Sam Okafor for a new one."). Expiry reads as routine. The token is removed from the address bar once read. Home greets the guest by first name, shows a note from the deal lead, what we heard with numbered priorities, the team, and cards for the pages this guest can open, with "For you to do" on their own work. Purpose is clear on every page: each has a title and a one-line intro in the second person.

Gaps. Home has no "why now", no commitment line and no stage tracker, which the scope item and the sample both show (F-ROOM-014). IT and procurement get no next step at all, because the next step comes from the plan and they cannot open it.

## Trust and branding

Observed. The room never wears the prospect's brand. The brand page saves colours and a logo and previews them, and the toast says "saved and applied", but nothing else reads them (F-ROOM-008). The invite page and shell show the eMACH.ai Deal Room mark.

The bigger trust issue is personalisation that is not real. Any room other than the demo room is seeded by copying the demo room and renaming only the bank and brand. The NDA terms, document file names, proposal reference and summary, capability map and sandbox logins all still name the demo prospect (F-ROOM-002). The publisher goes out of its way to hold back any line that names another client; this path undoes that.

## What the prospect can do, and what really happens

Observed. Choose features, set brand, choose hosting, accept the NDA, download documents, ask questions, tick plan steps, request a change or accept the proposal, and start a sandbox session. Server-side policy checks every write, and concurrent edits are handled with a friendly "a colleague changed this" reload (S-ROOM-005).

Three of these do not do what they say (F-ROOM-003). "Start guided session" records a launch and shows "Session started", but nothing opens. The sandbox is always ready at 100 percent. Downloads save a four-line text file under a name and size that suggest a full pack. None of these pages say they are previews. The known placeholder for IT sandbox access keys is not stated on the page either.

## Governance: what reaches the prospect

We traced every guest response.

Published content (home, journeys, requirements, features, questions, plan) is built by an allowlist in RoomPublisher. Only signed-off text is shared. Lines naming another client are held back. Our fit code, cost, days, owners, sources, flags and review state never leave (S-ROOM-001). Questions return only the posted answer, never drafts. The next step is sent only to roles that may open the plan, and IT gets only technical requirements, both enforced on the server (S-ROOM-008). Staff routes live on /deal-rooms and guest routes on /rooms; the staff interceptor excludes only guest paths (S-ROOM-002). We found no SEL-only field, internal note or internal fit score in any guest DTO.

Two weaker spots. First, the HOME, JOURNEY, FEATURE and GROUPS parts are passed through whole (deepCopy) rather than field by field. Today only the seed writes them and they hold nothing internal, so this is a latent risk, not a leak. An allowlist like the requirement one would close it. Second, and real: seven pages are served from a mutable workflow document, not the approved snapshot (F-ROOM-007). Their content never passes the named approval the product promises.

Pricing is the most serious governance finding (F-ROOM-001). The proposal is priced on every read from rates written into the service. It overwrites version 2's stored total with the live one. After the sponsor accepts, the IT evaluator can still change hosting and the totals on the accepted proposal move. EV-COM-04 says an approved version reaches the room and a changed price needs a new approved version. The sample runs "submit the proposal, Intellect approval". Our room does neither. Commercials are shown to every role that can open the page, whereas the policy says IT sees cost "once shared".

Accept is one click with no confirmation, and the NDA stores whatever name is typed rather than the signed-in guest (F-ROOM-010). Validity is shown but not enforced (F-ROOM-011).

Privacy: every visit, click and download is recorded with the guest's name and email for the studio. The room shows no notice. The design asks for role-level interest and recorded consent (F-ROOM-009).

Small leaks of internal wording: the help panel prints screen ids such as DR-ROOM-04, and after an assisted change the sponsor reads "Sam Okafor (assisted) picks the features" (F-ROOM-012, F-ROOM-013).

## Sign-in, sign-out and production readiness

Observed. Link sign-in exists only in the demo auth provider. The production build binds the staff single sign-on stub, and the invite page then calls it, so no invite link can open a room in production (F-ROOM-004). This is separate from the known single sign-on placeholder: prospects never hold staff accounts.

When a 12-hour session ends, the room says "Sign in again". In the live build that leads to the demo directory with the shared demo password; Switch user in the header leads there too. The right message is "open the room again from your invitation email" (F-ROOM-005).

## Region and language

Language is a strength. A guest-copy layer rewrites every screen and role in the second person, and a test fails if a screen lacks guest wording (S-ROOM-003). Sentences are short and warm. We saw one abbreviation ("22w") in version history.

Region is a gap (F-ROOM-006). Regions, residency advice, currency, sample data and the brand preview are fixed to a UK private bank. A non-UK prospect choosing their own region is told to "switch to UK London to meet your UK data residency policy".

## Mobile, empty and error states

Observed. Room pages collapse at 959, 899 and 599 px, honour reduced motion, and the phone gets a bottom bar of four areas plus More. Most grids use min(100%, X); sandbox-try and capabilities do not and may overflow at 390 px (F-ROOM-016, low confidence, needs a render). On a phone the proposal's decision box sits below the whole document; acceptable, but a sticky "Your decision" link would help.

Every page has a skeleton, an error with Try again, and the data pages have empty states that say when content will appear (S-ROOM-006).

## Navigation

Heuristic. The rail shows an area only where the guest works. Procurement works only in Questions, so the rail shows Home and Questions, while their real job is the proposal and documents (F-ROOM-015). Section tabs and home cards do reach them. This follows the documented menu rule, so we class it as optional.

## Against the reference sample

The sample themes the whole room in the prospect's brand, shows a six-step tracker on home, lets the prospect upload their RFP, and sends the proposal to Intellect for approval before deployment. It also shows a source document beside each answer. Our build is stronger on governance of requirement text, guest copy, refusals and concurrency. It is weaker on brand, the home tracker, honest sandbox state and the approval step on price. RFP upload in the room (P3) is not built; we note it but do not raise it, as the scope places fit sharpening with presales first.

## Scores

We did not score screens numerically. Runtime evidence (performance, rendered contrast, interaction) is missing, so a weighted score would rest on too little. The screen review CSV records purpose clarity, task, issues and strengths per screen.

## What we did not assess

Rendered layout at 390 and 1440 px; keyboard and screen reader behaviour; real performance; the Oracle path; whether the mock engine exposes Reset demo data in the live build; DR-ROOM-14 and 15 (not built).
