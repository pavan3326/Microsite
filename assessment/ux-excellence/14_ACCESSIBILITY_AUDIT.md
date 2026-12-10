# 14 Accessibility audit

Deal Studio (internal studio) and Deal Room (prospect room). Baseline master at 6c2a495, assessed 10-Dec-2026. Baseline standard: WCAG 2.2 AA, as proposed in the brief and named in scope item SC-J08.

## Summary

- **This is not a conformance claim.** We ran axe-core on every built screen, walked a sample of screens by keyboard and computed token contrast. We did no screen-reader pass, no 200 percent zoom test, no 320 px reflow test and no test with disabled users. Those are listed at the end.
- **The shared foundation is good.** The shell gives a skip link, one main landmark, heading focus on navigation and a page title per route. Dialogs and side panels trap and return focus. Icon buttons cannot ship without a name. Light theme token pairs pass AA, and the ratios are written into the tokens (UXS-051 to UXS-060).
- **Runtime confirms the foundation.** Zero console errors on 74 studio loads and 120 room loads. Every studio screen has one visible h1 that names the task. Focus was visible on 196 of 200 studio stops and on all 335 room stops we walked. The skip link was the first stop on all 8 studio screens we walked.
- **The serious problems sit in one cohort of studio screens (TH-02).** 18 components serving 34 studio screens were built on legacy page kits. They name fields with placeholders only (UXF-015, UX-HIGH), draw 1.25:1 field borders (UXF-044), report results in unannounced paragraphs (UXF-046) and hard-code English (UXF-047). One remediation programme fixes all four (UXR-017).
- **Errors disappear.** Failed saves and validation errors are shown in toasts that close after about 6 seconds, with no field marked (UXF-049, observed on the room brand page and the feature conflict). This breaks error identification (3.3.1).
- **Binding acts have no error prevention.** One click accepts the proposal and the NDA is "signed" by typing any name (UXF-033). For a commercial commitment this is a 3.3.4 issue, not only a usability one.
- **The room is in better shape than the studio.** axe found no critical violation on any room page in either theme or width. Colour contrast fails on gold actions and dark-mode coverage chips (UXF-105).
- **Count.** 14 findings in the register carry the class Accessibility issue (`work/RECON/summary.json`): 7 observed at runtime on H2, 7 from static analysis. Several related findings carry other classes (UXF-049, UXF-033, UXF-063, UXF-064, UXF-047, UXF-087, UXF-090).

## How to read this

| Label | Meaning |
|---|---|
| Automated (runtime) | axe-core 4.11.1, default rule set, violations only, injected per page by Playwright Chromium on the isolated in-memory H2 copy with synthetic data, 10-Dec. Dev-server builds. |
| Keyboard (runtime) | Scripted Tab walks with focus style read from the browser, plus screenshots. Not a human keyboard user. |
| Static | Read-only scans of templates, styles and token files by the A11Y workstream (`work/A11Y/a11y_checks.csv`, 46 checks; `work/A11Y/contrast_pairs.csv`, 60 token pairs). |
| Needs manual or AT check | We could not settle it with the tools above. |

An automated pass is not compliance. axe accepts a placeholder as an accessible name, so it does not flag UXF-015. It cannot judge reading order, meaning or the quality of announcements.

## 1. What we ran

| Pass | Scope | Source |
|---|---|---|
| axe, studio, 1440 x 900 light | 74 loads: 73 studio screen ids, with DS-SBX-04 run twice (as PIT and as OPS) | `evidence/accessibility/axe_studio.json`, `work/RUN-VISUAL/screen_runtime.csv` |
| axe, studio, Dark theme saved | 20 screens: every console plus Home | `axe_studio.json` (dark) |
| axe, studio, System theme on a dark device | the 5 screens named in UXF-085 | `axe_studio.json` (dark, mode system) |
| Field checks, studio | 71 signed-in screens: placeholder-only names, text under 12 px, field border contrast | `axe_studio.json` (extra_checks) |
| axe, room | 120 loads: 13 built pages, 30 page and persona pairs, 1440 and 390 px, light and dark | `evidence/accessibility/axe_room.json`, `work/RUN-ROOM/room_runtime.csv` |
| Keyboard, studio | First 25 Tab stops on 8 screens; skip link on 8; 4 overlays | `evidence/runtime/keyboard_stress_studio.json` |
| Keyboard, room | 70 Tab presses on 5 pages; skip link from a fresh load on 4 routes; help panel | `evidence/accessibility/keyboard_room.json`, `skiplink_room.json`, `focus_question_box.json` |
| Accessible names, room | Brand page and sandbox page accessibility tree | `evidence/accessibility/names_room.json` |
| Token contrast | 60 foreground and background pairs, light, dark and room tokens | `work/A11Y/contrast_pairs.csv` |

## 2. Automated results

### Studio, 1440 light (from `axe_studio.json`)

| Rule | Impact | WCAG | Screens | Finding |
|---|---|---|---|---|
| select-name | Critical | 4.1.2 | 12: DS-KNW-01 to 05, 08 to 12, 14 and DS-ENB-01 | UXF-065 |
| label | Critical | 4.1.2 | DS-KNW-01 (unnamed date input) | UXF-065 |
| aria-allowed-attr | Critical | 4.1.2 | DS-BID-04, DS-BID-05 (aria-readonly on a heading and a block) | UXF-098 |
| color-contrast | Serious | 1.4.3 | DS-SEL-02 (Open leads button, 1.14:1), DS-STU-01 (monogram, 2.71:1) | UXF-063, UXF-100 |
| definition-list | Serious | 1.3.1 | DS-BID-04, 05, 07 (progress bar inside a dl) | UXF-098 |
| region | Moderate, best practice | none | 72 of the 73 screen ids: the rail context block sits outside any landmark | UXF-099 |
| landmark-complementary-is-top-level | Moderate, best practice | none | 9 screens nest an aside inside main | UXF-099 |
| landmark-main-is-top-level, no-duplicate-main, unique | Moderate, best practice | none | 4 engagement pages: DS-SEL-02, DS-SEL-09, DS-LDR-01, DS-LDR-02 | UXF-099 |
| landmark-one-main | Moderate, best practice | none | DS-GLB-13 (signed out) | UXF-099 |
| heading-order | Moderate, best practice | none | DS-BID-07, DS-MTG-02, DS-MTG-03 | not raised |
| aria-allowed-role | Minor, best practice | none | DS-BID-04, 05, 07 | UXF-098 |

In total 14 studio screens had at least one critical rule and 5 had a serious rule. The register text for UXF-099 says the region rule hits 71 of 73 screens; the raw file gives 72 of 73 screen ids (one DS-SBX-04 run as PIT landed on the staff sign-in page). The direction is the same.

The static outline scan found no skipped heading levels in the 70 page templates (A11Y-04). axe still reports heading-order on three screens, so the jump comes from what the components render, not the page template. We did not raise it.

### Studio, Dark and System themes

- With Dark saved, 18 of 20 screens had no contrast failure and no light panels left over (UXS-093). DS-STU-01 fails on the monogram in both themes (UXF-100). DS-LDR-01 loses four elements, worst 1.91:1, and the two "Open sales lead workspace" links are near invisible in the screenshot (UXF-096).
- With only the device set to dark and the theme left on System, DS-KNW-06 (3 nodes) and DS-KNW-07 (1 node) show warning text at 2.84:1 (UXF-085, confirmed and narrowed). DS-KNW-13, DS-BID-04 and DS-BID-11 had no warning items on this data, so they did not show the failure. With Dark saved, the same pages pass.
- Light is the default and the device setting alone does not switch the app to dark. That is the intended design, not a defect.

### Room (from `axe_room.json`)

| Rule | Impact | Where | Finding |
|---|---|---|---|
| Any critical rule | | None on any of the 120 loads | |
| color-contrast | Serious | DR-ROOM-03 and DR-ROOM-12: white on gold #ae7f2e at 3.57:1 for the 14 px bold action link, light and dark. DR-ROOM-03 dark adds 9 coverage chip nodes. DR-ROOM-06: brand preview button 2.71:1. | UXF-105 |
| color-contrast | Serious | DR-ROOM-07: Year 1 total label at 1.12:1. A false positive: the label sits on a dark panel and reads clearly in the screenshot. | none |
| region | Moderate, best practice | All 13 pages at 1440 (the rail is hidden at 390) | UXF-099 |
| landmark-complementary-is-top-level | Moderate, best practice | DR-ROOM-06, 07, 11 (side panels nested in main) | UXF-099 |

## 3. Keyboard walks

### Studio (8 screens: DS-HOM-01, DS-SEL-01, DS-BID-04, DS-DSK-02, DS-KNW-06, DS-ADM-01, DS-LDR-01, DS-STU-02)

- The skip link is the first Tab stop on all 8. Enter moves focus into main, and the next Tab reaches the first control in main (UXS-089).
- 196 of 200 stops showed a visible ring. Of the other four, three were moments where focus sat on the page body, and one was the People and access search field, which showed no outline or shadow. Its wrapper may change border on focus; we could not confirm that. Unable to verify.
- Order follows the layout: header, rail, main. No backward jumps (UXS-090).
- Overlays: the person panel and the product line panel are modal dialogs. Focus goes to Close, 0 of 30 Tabs escaped, Escape closes and focus returns to the trigger. The user menu supports arrow keys and returns focus on Escape. At 390 px the More sheet is aria-modal, traps focus and returns it (UXS-091). The 390 px navigation drawer test did not complete (script timeout), so it is untested.
- The one stop reported as partly off screen was a table container taller than the viewport. We saw no focused control hidden behind sticky content in the sample (2.4.11).

### Room (5 pages: DR-ROOM-01, 05, 07, 09, 11)

- Home: the first Tab is "Skip to main content" and Enter moves focus to main.
- Choose features, Hosting and Questions: from a fresh load the first Tab lands on the next section tab, and Enter opens that page (UXF-106). The skip link is not the first stop there.
- Focus was visible on all 335 stops. Our script first read the question box as missing a ring; the ring is on the field wrapper and is clear in the screenshot.
- Help opens as a non-modal side panel. Focus stays put. Escape does not close it; the Close Help button does (UXF-106).
- No modal dialogs exist on these pages for guests. Proposal accept has no dialog at all (UXF-033).

## 4. Contrast

Computed from token hex values with the WCAG relative luminance formula (`work/A11Y/contrast_pairs.csv`, 60 pairs: 51 pass, 9 below threshold).

- All light text and status pairs pass 4.5:1. The lowest is placeholder text, Slate 600 on white, at 4.56:1.
- The focus ring, Aurum 600, is 3.57:1 on white and 3.13:1 on the Slate 50 canvas. It passes 3:1 with little headroom.
- The 9 pairs below threshold are exempt or carry no meaning on their own: disabled text, inactive tab in both themes, an unused border token, the divider, a warning fill used beside text, two room fit steps that always sit beside a letter and a label. One pair, the focus ring on the Aurum 700 button fill, is 1.36:1; the ring is offset 2 px, so the colour it meets is usually the page, but this needs a visual check on filled buttons.
- Rendered failures are listed above: UXF-063 (1.14:1), UXF-096 (1.91:1), UXF-085 (2.84:1), UXF-100 and UXF-105 (2.71:1 and 3.57:1).
- Non-text contrast: the legacy kit field borders are 1.25:1 on white and 1.10:1 on the canvas. At runtime 45 studio screens drew field borders below 3:1; the workbench fields are 1.85:1 (UXF-044, confirmed by RUN-VISUAL; the register still marks it static).

## 5. WCAG 2.2 AA, criterion by criterion

Status: **Pass (sample)** means the evidence we have passes, on the screens we tested. **Fail** means at least one confirmed instance. **Partial** means some screens pass and some fail. **Not tested** means we have no evidence either way.

| SC | Name | Status | Evidence | Findings |
|---|---|---|---|---|
| 1.1.1 | Non-text content | Pass (static) | 0 images without alt; Highcharts accessibility module on, with a chart and table toggle (A11Y-28, 29). Not checked with a screen reader. | |
| 1.2.2, 1.2.4, 1.2.5 | Captions and audio description | Not tested | We did not look for video content. | |
| 1.3.1 | Info and relationships | Fail | Placeholder-only fields on the cohort screens; per-row answer boxes not tied to their question; progress bar inside a dl. Table rows with aria-selected on tr need an AT check (A11Y-35). | UXF-015, UXF-098 |
| 1.3.2 | Meaningful sequence | Pass (sample) | Tab order follows reading order on 8 studio and 5 room pages. | |
| 1.3.4 | Orientation | Not tested | | |
| 1.3.5 | Identify input purpose | Pass (static) | Sign-in uses autocomplete username and current-password (A11Y-30). Other personal fields not checked. | |
| 1.4.1 | Use of colour | Partial | Status chips, severity dot and room fit legend carry text. Sandbox set-up stages show done by dot colour only, confirmed at runtime by RUN-ROOM. Hosting choices on DR-ROOM-07 show selection by border colour; needs a manual check. | UXF-084 |
| 1.4.3 | Contrast (minimum) | Fail | See section 4. | UXF-063, UXF-085, UXF-096, UXF-100, UXF-105 |
| 1.4.4 | Resize text | Not tested | Zoom is not blocked in either app (A11Y-32). 200 percent zoom not run. | |
| 1.4.10 | Reflow | Partial at 390 px; 320 px not tested | Studio: 70 of 73 screens fit at 390 px; DS-SEL-02 (786 px), DS-SEL-09 (652 px) and DS-MTG-03 (432 px) scroll sideways. Room: 0 overflow on all 60 phone loads, which refutes UXF-077 at runtime. 390 px is wider than the 320 px the criterion uses. | UXF-064, UXF-077 |
| 1.4.11 | Non-text contrast | Fail | Legacy kit field borders 1.25:1; 45 screens below 3:1 at runtime. Focus ring passes. | UXF-044 |
| 1.4.12 | Text spacing | Not tested | | |
| 1.4.13 | Content on hover or focus | Not tested | Toasts pause on hover and focus (A11Y-25); tooltips not checked. | |
| 2.1.1 | Keyboard | Pass (sample) | No click-only custom controls in feature code (A11Y-12); every walked control reachable. Forms behind buttons not opened. | |
| 2.1.2 | No keyboard trap | Pass (sample) | Panels and sheets trap deliberately and release on Escape or Close. | |
| 2.1.4 | Character key shortcuts | Pass (static) | Workbench single-key shortcuts can be turned off and never fire in text fields (UXS-057). A runtime pass with shortcuts on and off was not done. | |
| 2.2.1 | Timing adjustable | Fail | Error toasts close after about 6 seconds and cannot be found again; the notification centre is off. Toasts do pause on hover or focus. The bulk accept Undo can outlive the window it offers. | UXF-049, UXF-037 |
| 2.3.1 | Three flashes | Not tested | Nothing flashing seen in screenshots. | |
| 2.4.1 | Bypass blocks | Partial | Studio: skip link first on all 8. Room: skip link first on home only; on three task pages the first Tab lands on a section tab. | UXF-106 |
| 2.4.2 | Page titled | Pass (static) | Title set per route (A11Y-03). | |
| 2.4.3 | Focus order | Pass (sample), one issue | Order follows layout; focus moves to the h1 on route change. Room task pages start on the next section tab. | UXF-106 |
| 2.4.4 | Link purpose (in context) | Not tested as a criterion | Link labels in the walks were descriptive ("See the plan", "Ask us a question"). | |
| 2.4.6 | Headings and labels | Partial | One visible h1 naming the task on every studio screen (UXS-088). Labels fail on the cohort. | UXF-015 |
| 2.4.7 | Focus visible | Pass (sample) | 196 of 200 studio stops, 335 of 335 room stops. People and access search field unable to verify. | |
| 2.4.11 | Focus not obscured (minimum) | Pass (sample) | No focused control hidden in the walks. Not tested at 390 px with the bottom bar. | |
| 2.5.3 | Label in name | Pass (static) | Icon buttons require a label (A11Y-11). | |
| 2.5.7 | Dragging movements | Not tested | | |
| 2.5.8 | Target size (minimum) | Needs manual check | Tokens set 24 px, and 44 px on coarse pointers (A11Y-27). In the studio walk, 35 of 200 stops were under 24 px in one dimension, mostly 20 to 22 px tall text links on Home and the product name link. The spacing exception probably covers them; page-local room links were not measured. | |
| 3.1.1 | Language of page | Pass (static) | html lang en-GB in both apps. | |
| 3.2.1, 3.2.2 | On focus, on input | Pass (sample) | No context change on focus seen in the walks. | |
| 3.2.6 | Consistent help | Pass (sample) | Help sits in the same header position on every walked screen in both apps. | |
| 3.3.1 | Error identification | Fail | Room brand page: an empty name and a bad colour each got a 422 naming the field; the screen showed only a toast, no aria-invalid and no inline message. The studio invite does better: Preview stays disabled with "Fill in name, email and role". | UXF-049 |
| 3.3.2 | Labels or instructions | Fail | Cohort placeholder-only fields; unnamed hex fields on the brand page. | UXF-015, UXF-088 |
| 3.3.3 | Error suggestion | Partial | Server messages are mostly plain and specific (UXS-061). An over-long change note is refused with the empty-note message. | UXF-092 |
| 3.3.4 | Error prevention (legal, financial, data) | Fail | Accept proposal acts on one click with no summary or confirmation; the NDA stores any typed name as signer. Observed on H2. | UXF-033 |
| 3.3.7 | Redundant entry | Needs review | Bid set-up asks again for facts already known from the bid decision. Whether that falls inside one process for this criterion needs a judgement. | UXF-025 |
| 3.3.8 | Accessible authentication (minimum) | Pass for demo sign-in; production not assessable | Staff demo sign-in allows password managers (autocomplete). Guests use a link, with no cognitive test. Production single sign-on is a stub. | |
| 4.1.2 | Name, role, value | Fail | Unnamed selects on 12 screens and a date input; unnamed hex fields; disallowed ARIA on the workbench. | UXF-065, UXF-088, UXF-098 |
| 4.1.3 | Status messages | Fail on the cohort; pass on core pages | Core pages: 52 live regions or announcing banners in the studio, 8 in the room (A11Y-22). Cohort results are plain paragraphs at the page end. The route announcement may double with heading focus and is English only. | UXF-046, UXF-090 |

Beyond AA, reduced motion is handled at token level (UXS-055). Two smooth-scroll calls ignore it (A11Y-26), a minor point we did not raise.

## 6. Findings in the register

Ranked by severity. "Runtime" means observed on H2.

| Final id | Severity | What | Status | Backlog |
|---|---|---|---|---|
| UXF-015 | UX-HIGH | 34 studio screens label fields with placeholders only (78 controls counted statically) | Static; RUN-VISUAL saw 18 screens with placeholder-only fields on first view, forms behind buttons not opened | UXR-017 |
| UXF-044 | UX-MEDIUM | Legacy kit field borders at 1.25:1 | Static; 45 screens below 3:1 at runtime | UXR-017 |
| UXF-046 | UX-MEDIUM | Cohort action results not announced, often below the fold | Static | UXR-017 |
| UXF-065 | UX-MEDIUM | Product line selector and a date input with no accessible name | Runtime, 12 screens | UXR-017 |
| UXF-049 | UX-MEDIUM (class: usability friction) | Failed saves only in 6-second toasts, fields not marked | Runtime, confirmed | UXR-018 |
| UXF-033 | UX-MEDIUM (class: usability friction) | Binding acts with no confirmation | Runtime, confirmed | UXR-002 |
| UXF-063 | UX-MEDIUM (class: defect) | Open leads button invisible, 1.14:1 | Runtime | UXR-026 |
| UXF-064 | UX-MEDIUM (class: defect) | Three studio screens scroll sideways at 390 px | Runtime | UXR-027 |
| UXF-047 | UX-MEDIUM (class: inconsistency) | Cohort text hard-coded in English | Static | UXR-017 |
| UXF-084 | UX-LOW | Sandbox stages by colour only | Static; confirmed by RUN-ROOM | UXR-037 |
| UXF-085 | UX-LOW | System theme on a dark device: warning text 2.84:1 | Static; confirmed and narrowed by RUN-VISUAL | UXR-038 |
| UXF-088 | UX-LOW | Brand page hex fields unnamed | Static; confirmed in the accessibility tree | UXR-028 |
| UXF-096 | UX-LOW | Dark theme leadership pipeline, four contrast failures | Runtime | UXR-038 |
| UXF-098 | UX-LOW | Disallowed ARIA on the workbench | Runtime | UXR-037 |
| UXF-099 | UX-LOW | Landmark structure: content outside landmarks, second main on four pages | Runtime | UXR-037 |
| UXF-100 | UX-LOW | Monogram contrast on quick intake | Runtime | UXR-026 |
| UXF-105 | UX-LOW | Gold actions and dark coverage chips fail contrast | Runtime | UXR-028 |
| UXF-106 | UX-LOW | Room task pages start on the next section tab; Help ignores Escape | Runtime | UXR-037 |
| UXF-077 | UX-LOW | Room grids may overflow at 390 px | Static; refuted at runtime by RUN-ROOM (no overflow on any room page). The register has not been updated. | UXR-027 |
| UXF-090 | UX-LOW (class: unable to verify) | Route announcement English-only, may double with heading focus | Needs a screen reader | UXR-037 |
| UXF-087 | UX-LOW | No plural forms ("1 downloads", seen on DR-ROOM-08) | Static; confirmed by RUN-ROOM | UXR-036 |
| UXF-109 | UX-FUTURE | Right-to-left in scope, app styles not ready | Static; depends on Q-A11Y-001 | UXR-048 |

## 7. Strengths to keep

UXS-051 shell skip link, landmark, heading focus and route announcement. UXS-052 focus traps in dialogs, panels and drawers. UXS-053 icon buttons that must have a name, and token target sizes. UXS-054 light token pairs pass AA with ratios recorded. UXS-055 reduced motion. UXS-056 complete text keys and a clean heading outline on core pages. UXS-057 single-key shortcuts that can be turned off. UXS-058 room fit summary that never relies on colour. UXS-059 no click-only controls. UXS-060 sign-in forms with autocomplete. Runtime: UXS-088 to UXS-093 (studio) and UXS-095, UXS-096, UXS-100, UXS-101 (room).

## 8. What needs manual or assistive-technology verification

| Item | Why we could not settle it | How to settle |
|---|---|---|
| Screen reader pass on core journeys | No NVDA, JAWS or VoiceOver run | NVDA with Chrome and VoiceOver with Safari on quick room, workbench, room home, features, proposal |
| Route change heard twice (UXF-090) | Needs a reader | Navigate three screens with NVDA, note what is spoken |
| First toast announced | Live regions are created on first show; some readers miss the first insert | Trigger one error toast on a fresh load with a reader on |
| Table rows with aria-selected on tr | What a reader says depends on the reader | Data table with NVDA and VoiceOver |
| People and access search focus | No computed outline; the wrapper may show focus | Visual check of the screenshot at 200 percent |
| Forms behind buttons (add, edit) | Not opened, to stay read-only | Open each cohort form and repeat the field checks |
| Reflow at 320 px and 200 percent zoom | Only 390 px measured | Both apps at 320 px and at 1280 px with 200 and 400 percent zoom |
| Text spacing (1.4.12) | Not run | Apply the text spacing bookmarklet on core screens |
| Target sizes on the room's page links | Not measured | Measure dr-action-link and similar on a coarse pointer |
| Workbench shortcuts on and off | Not walked at runtime | Keyboard pass with J, K, A, R, E, Z, G both ways |
| Focus ring on filled gold buttons | Token pair 1.36:1; offset may avoid it | Visual check on primary buttons |
| Hosting choice selection on DR-ROOM-07 | Shown by border colour | Check with greyscale and a reader |
| Dragging and orientation | Not checked | Quick manual pass |
| Right-to-left smoke test | Product decision first (Q-A11Y-001) | dir=rtl on the room after the decision |

A human usability session with assistive-technology users is not part of this audit. The test plan (deliverable 23) should include at least one screen-reader user and one keyboard-only user.

## 9. Open decisions

- Q-A11Y-001: is right-to-left and an Arabic room needed this release, or a later wave? Decides UXF-109.
- Q-A11Y-003: may staff-only admin and content screens stay English only? If yes, UXF-047 shrinks to marking them. Labels (UXF-015) need fixing either way.
- Q-A11Y-002 (currency for leadership totals) belongs to deliverable 15.
