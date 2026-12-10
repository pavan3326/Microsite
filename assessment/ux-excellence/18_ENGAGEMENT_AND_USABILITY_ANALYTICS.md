# 18 Engagement and usability analytics

Deal Studio (internal studio) and Deal Room (prospect room). Baseline master at 6c2a495, assessed 10-Dec-2026.

## Summary

- **Real telemetry today is small and honest in shape.** The room records three kinds of guest activity (section visit, click, download) with a plain label, the guest's name and the time, and sets each guest's last visit. It keeps the newest 50 events per room. The audit trail separately records every workflow change and every refusal, insert-only, with the actor kind (UXS-068, UXS-075).
- **The engagement scores people see are not built from that telemetry.** Scores, signals and triggers on the sales lead and leadership screens are constants in code (UXF-017, UX-HIGH). The prospect brief shows "82/100" with no basis. They must not be read as evidence of interest, let alone purchase intent.
- **Activity reaches the studio only for the seeded demo room pair.** A room created in the studio never becomes a room a prospect can open (UXF-001), so no other room can produce activity today.
- **Guests are tracked by name and email with no notice in the room** (UXF-032). The design document asked for interest by topic and role, a mail-scanner filter and recorded consent. None of the three is built.
- **There is no product usability telemetry.** No event marks a task started, completed or abandoned, a search with no results, or help opened. The audit trail can stand in for some outcomes (approvals returned, server refusals).
- **There is no eMACH Insights integration.** "Insights" appears in the code only as the origin of inherited UI documents and library files. No data flows to or from it.
- **Engagement does not replace Deal Win Probability.** Win probability follows the company's own P3 rule exactly and is computed separately (UXS-011). The leadership page says signals "are a prompt for a conversation, not a forecast". Keep that separation.
- **Our recommendation is proportionate:** label the current figures as samples now (UXR-008), add a room notice, then build a short event list from what is already recorded before adding anything new.

All of this is static analysis by the AI workstream plus our own read of the room telemetry and event code, except where a line says it was seen on the isolated in-memory H2 copy with synthetic data.

## 1. What is recorded today

### Room activity (commercial engagement)

Recorded by one component in the service. Two rules are written into it: telemetry never breaks a page, and it runs in its own transaction so a read-only page can still record that it was opened.

| Kind | Labels recorded (examples from the code) | Room page |
|---|---|---|
| section_visit | Executive overview, Requirements fit, How it works, Security and hosting, Documents, Commercial proposal | DR-ROOM-01, 04, 02, 07, 08, 11 |
| click | Reviewed feature selection; Updated scope to N optional features; Asked a (topic) question; Opened the delivery plan; Completed or reopened a plan step (with its title); Updated hosting profile (choices); Signed mutual confidentiality agreement; Requested a proposal revision; Accepted commercial proposal; Viewed sandbox readiness; Launched evaluation sandbox as (role) | DR-ROOM-05, 09, 10, 07, 08, 11, 12, 13 |
| download | Downloaded (document title) | DR-ROOM-08 |

Each event stores the room, kind, label, guest name and time. The guest's email is used to set their last visit for the studio's buying-team view. The newest 50 events per room are kept; older ones are deleted.

The labels are free text, not a coded taxonomy. "Accepted commercial proposal" and "Signed mutual confidentiality agreement" are explicit decision signals hidden among page views.

### Audit trail (governance and some usability)

Every workflow change and every refusal is written, insert-only, in the same transaction as the change, with actor kind staff, guest or system (UXS-068, UXS-075). Room examples: selection updated, selection changed in assisted mode, question asked, plan step completed or reopened, guest sign-in and sign-out. Audit export is a browser-side file of the 100 rows on screen and is not itself audited (UXF-093).

### Documented events that are not emitted

The event catalogue names six engagement events and three audit events. We searched the service source on 10-Dec and found no code that emits these names:

| Event | Documented purpose | Status |
|---|---|---|
| EV-ENG-01 room.viewed | A prospect views a page | Not emitted under this name; the section_visit row is the nearest thing |
| EV-ENG-02 room.question | A prospect asks a question | Audited as a question ask; not emitted as an event |
| EV-ENG-03 sandbox.used | Time in the sandbox | Not built; launch records a timestamp only (UXF-011) |
| EV-ENG-04 signal.raised | A rule fires (silence, interest, risk) | Not built; signals are fixtures |
| EV-ENG-05 score.updated | Engagement score changes, with mail scanners filtered | Not built; scores are fixtures |
| EV-ENG-06 digest.sent | Daily digest to sales leads | Not built; notifications are off in both shells (UXF-013) |
| EV-AUD-02 evidence.exported | Evidence pack exported | Not emitted (UXF-093) |
| EV-AUD-03 data.deleted | Personal data deleted after close under retention | Not found |

### Product usability (staff and guests)

No front-end analytics exist in either app. We found no event for page timing, task flow, search, help or errors on the client.

## 2. Coverage against the brief

### Commercial engagement

| Signal | Supported today? | How |
|---|---|---|
| Prospect visits | Partly | section_visit rows and last visit per guest; only for the demo room |
| Meaningful active time | No | No duration, idle or visibility data |
| Journey exploration | Partly | "How it works" visit only; no per-journey event |
| Requirement review | Partly | "Requirements fit" visit; no per-requirement depth |
| Document engagement | Yes, shallow | Download label with title; no open or read time; files are stubs today (UXF-011) |
| Sandbox requests | Studio side only | Sandbox request records exist; the room's sandbox is a fixture (UXF-002) |
| Feature selection | Yes | Selection updates, also audited |
| Proposal interactions | Yes | Visit, change request, accept |
| Questions | Yes | Topic only in the label; the question text stays out of telemetry |
| Buying-team participation | Possible, not used | Events carry the guest name; nothing groups by role |
| Explicit decision signals | Recorded, not separated | NDA signed and proposal accepted are click labels |

### Product usability

| Signal | Supported today? | How |
|---|---|---|
| Task started, completed, abandoned | No | |
| Validation failed | Server side only | Refusals are audited; client-side validation is not recorded |
| Search with no results | No | |
| Draft saved | Indirectly | Saves are audited as workflow changes |
| Draft recovered | No | |
| Approval returned | Yes | Returns with a note are audited |
| AI response corrected | Not applicable | No AI (deliverable 16). Edits to matcher proposals are audited as line changes |
| Help requested | No | |
| Workflow interruption, repeated navigation, failed action | No (failed server actions only, via audit) | |

## 3. Engagement scoring as built

From the AI workstream's reading of the engagement service (UXF-017, upheld by the challenge):

- The two demo rooms score 82 and 34, plus a small boost.
- Any other room scores 22 plus 8 for each guest who visited.
- "Signals to explore" depend on whether the account name contains a hard-coded string.
- One section gets two extra visits added.
- Questions and actions shown are constants in the service.
- No mail-scanner filter, no consent, no view by topic or role.

DS-SEL-02, DS-SEL-09 and DS-LDR-01 loaded cleanly in the read-only runtime sweep on H2. The sweep did not trace each figure back to the code, so the fixture reading rests on static analysis. The leadership pilot measures card also uses a term outside the house vocabulary (UXF-095).

### Does it distinguish what the brief asks?

| Dimension | Today |
|---|---|
| Breadth of exploration | No. The score counts visiting guests, not sections |
| Depth of evaluation | No |
| Participation across the prospect team | Weakly: 8 points per visiting guest, with no role weighting |
| Explicit intent | No. NDA and accept do not feed the score |
| Idle time and browser visibility | Not captured |
| Repeated clicks | Not deduplicated; every page read writes a row |
| Automated link scanning | Not filtered. We did not test whether a mail scanner opening an invite link would create a guest session or a visit |

### Relationship to Deal Win Probability

Win probability is computed from the P3 rule in the stage definitions (UXS-011), not from engagement. The pipeline view is unweighted count and value by stage. We found no place where engagement feeds win probability. That is the right separation. The risk is presentational: a "82/100" next to a deal reads like a probability. The leadership disclaimer is the right model and should sit next to every engagement figure.

## 4. eMACH Insights alignment

| Area | Finding |
|---|---|
| Data integration | None. No service or UI code sends events to, or reads from, eMACH Insights |
| Shared heritage | The shared UI library, its charts and the handover and UX quality documents came from earlier products, including Insights. The documents are still the Insights ones (UXF-083) |
| Charts | Highcharts with the accessibility module and a chart and table toggle, through the shared chart card (deliverable 14) |
| Implication | Engagement could later be shown with Insights-style analytics. Nothing today needs to change for alignment beyond not inventing a second chart or metric style |

## 5. Privacy, access and retention

| Question | Today | Finding |
|---|---|---|
| Notice to guests | None. No privacy, consent or activity text in the room | UXF-032 |
| What is stored per event | Guest name, kind, label, time; email used to match the guest row | UXF-032 |
| Sensitive content in labels | Document titles, plan step titles, hosting choices and question topics appear in labels. Question text, proposal figures and NDA text do not | |
| Who can see it | Studio roles with the engagement screens; the server enforces screen policy (UXS-002) | |
| Retention | Newest 50 events per room. Audit is insert-only with no deletion path. The documented retention event (EV-AUD-03) is not built | |
| Mail-scanner filter | Not built | UXF-017 |

Content that should never enter analytics events: question and answer text, proposal figures and discount levels, NDA signer details, documents' contents, sandbox credentials, and any field a guest types. Today's labels respect most of this. Plan step titles and document titles are the edge; they are our own wording, so they are acceptable.

## 6. Proposed measurement, kept proportionate

These are recommendations, not current requirements. They follow the order in which they pay off.

1. **Now (UXR-008):** label every engagement figure as a sample until it comes from recorded room events, and add a short notice in the room saying what we record and why. Decide Q-AI-003 first.
2. **Next:** turn the existing labels into a small coded list. One event name per kind, with fields for room, guest role (not name, for scoring), page and, where relevant, the decision. Mark "NDA accepted", "proposal accepted" and "change requested" as decision events so they are never mixed with page views.
3. **Then:** build the score, if Q-AI-003 keeps one, from three visible parts the sales lead can read: breadth (sections seen by any guest), team (roles active this week) and decisions taken. Show the basis line beside the figure. Filter visits that happen within seconds of an invite being sent, before any sign-in, as likely scanners.
4. **For usability:** four events cover most of what a product owner needs: task started, task completed, server refusal shown, and help opened. The audit trail already holds approvals returned and refusals. Do not add page-timing analytics until the product runs on a production build.
5. **Keep the separation:** engagement never feeds win probability, and every engagement view carries the leadership disclaimer.

Acceptance targets for these belong to deliverable 23 and the backlog, not here.

## 7. Findings and backlog

| Final id | Severity | What | Backlog |
|---|---|---|---|
| UXF-017 | UX-HIGH | Engagement scores, triggers and signals are fixtures | UXR-008 |
| UXF-001 | UX-BLOCKER | No studio-created room reaches a prospect, so no real activity can exist beyond the demo room | UXR-001 |
| UXF-032 | UX-MEDIUM | Guests tracked by name and email with no notice | UXR-008 |
| UXF-013 | UX-HIGH | No notifications or "waiting for me" view; the documented digest is not built | UXR-014 |
| UXF-093 | UX-LOW | Audit export not audited; no deal-level decision trail | UXR-042 |
| UXF-095 | UX-LOW | Leadership copy outside the house vocabulary | UXR-036 |

Strengths to keep: UXS-011 (win probability on the company's rule), UXS-068 and UXS-075 (insert-only audit with actor kind), UXS-079 (the leadership disclaimer).

## 8. What we did not assess

- Whether a mail scanner can open an invite link and create a visit.
- Real activity volumes; only seeded data exists.
- The engagement pages under any write action.
- Retention of the audit table on Oracle.
- Legal basis for tracking named guests in each region; that is a decision for the product owner with legal input.

## 9. Open decision

- Q-AI-003: should engagement be a number at all, or bands with a stated basis by topic and role, and what consent rule applies before tracking named guests?
