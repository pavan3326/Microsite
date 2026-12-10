# 15 Responsive and internationalisation assessment

Deal Studio (internal studio) and Deal Room (prospect room). Baseline master at 6c2a495, assessed 10-Dec-2026. Assessment only: no application file was changed.

## Summary

- **Phone layout mostly holds.** At 390 px, 70 of 73 studio routes fit with no sideways scroll (`work/RUN-VISUAL/screen_runtime.csv`). Every room page fits too: 0 overflow on all 60 phone loads of built pages and on the 19 edge-state pages (`work/RUN-ROOM/room_runtime.csv`).
- **Three studio screens break at 390 px.** These are My day (786 px wide), Prospect brief (652 px) and Actions (432 px). On Actions the All and Overdue filter is pushed off the edge and its labels overlap (UXF-064, runtime). These are the screens a Sales lead is most likely to open on the move.
- **Long content breaks two layouts.** A long name collapses the Buying-team access name column at 390 px, and a large pipeline value runs out of its tile at 1440 px (UXF-097, runtime stress check).
- **Tablet and other desktop sizes were not tested.** We rendered only 1440 x 900 and 390 x 844, in Chromium only. The brief also asks for 1920, 1366, 1024 and 768. None of those were rendered.
- **The text architecture is sound, apart from one group of screens.** Both apps route text through bundles (Transloco), with 0 missing keys among the literal key uses we checked. The exception is the same legacy-kit group behind theme TH-02: 34 studio screens hard-code about 280 English strings (UXF-047).
- **The product speaks only British English to a UK bank.** There is one language bundle (en-GB). Money is formatted four different ways. The leadership pipeline shows pounds whatever the deal currency (UXF-086). The room fixes hosting regions, residency advice, currency and regulator to the UK (UXF-030).
- **Right-to-left is not ready in the apps.** The shared library mostly uses direction-neutral CSS. The app styles do not, and no Arabic bundle exists (UXF-109, future). Whether right-to-left belongs in this release is an open product decision (Q-A11Y-001).

## How to read this

| Label | Meaning |
|---|---|
| Observed (runtime) | Rendered on the isolated in-memory H2 copy with synthetic data, business date 11 Jan 2027, 10-Dec. Dev-server builds, Playwright Chromium. Not Oracle, not production. |
| Observed (static) | Read in templates, styles, bundles and configuration, not run. Counts come from read-only scans and may be off by a few. |
| Documented | Stated in Deal Studio's design documents or the scope register. |
| Recommendation | What we propose. The remediation ids (UXR) are in `20_UX_REMEDIATION_BACKLOG.csv`. |

Sources: RUN-VISUAL (studio sweep), RUN-ROOM (room sweep), RUN-CONFIRM (dark mode at 390 px spot check), A11Y (`work/A11Y/a11y_checks.csv`, internationalisation checks I18N-01 to I18N-10), ROOM and DSY notes, reconciled in `work/RECON/`.

## 1. What the product is meant to support

| Question | What the sources say |
|---|---|
| Which viewports? | Deal Studio's own design rationale says pages are "accessible by default ... holds at 390 px" (`design/04_design_rationale.md:35`). The brief asks for desktop productivity on internal workbenches and responsive use for the prospect room and executive approvals. |
| Is any screen deliberately desktop-only? | We found no document that limits a screen to desktop. So we hold every page to the 390 px rule and note where the content suggests a desktop-first design. |
| Which languages? | The scope register lists a languages and terminology register (SC-A14), and right-to-left as a platform requirement (SC-J08, maturity Concept, wave W1 Foundation). |
| Which markets? | Persona journeys say rooms change with opportunity type (trust, private banking, retail, Islamic) and that residency rules apply (`03_persona_journeys.md`, UJ-C09). |

## 2. Viewport coverage

| Viewport | Studio | Room | Notes |
|---|---|---|---|
| 1920 x 1080 | Not tested | Not tested | |
| 1440 x 900 | 74 loads (73 routes plus DS-SBX-04 a second time as OPS), light. 20 screens also in Dark | 60 loads, light and dark | Main desktop pass |
| 1366 x 768 | Not tested | Not tested | |
| 1024 x 768 | Not tested | Not tested | The room collapses at 959 and 899 px in code (static), not rendered |
| 768 x 1024 | Not tested | Not tested | |
| 390 x 844 | 74 loads, light. 3 screens spot-checked with the device set to dark | 60 loads, light and dark, plus 19 edge-state loads | Main phone pass |
| 320 px | Not tested | Not tested | Wanted for WCAG 1.4.10 reflow (A11Y-34) |

Browser coverage: Playwright Chromium only. We did not test Safari, Firefox, Edge, or a real phone or tablet. Touch was not simulated. We did not test landscape phone orientation.

## 3. Studio at 390 px

### What holds

- 70 of 73 studio routes fit at 390 px with no sideways scroll (UXS-092).
- The shell switches to a bottom bar and a More sheet on phones. The More sheet is a proper modal: it traps focus and returns it on Escape (UXS-091).
- The bid workbench (DS-BID-04) and every approval screen fit at 390 px. That covers check and send, discounts, bid decision, submission and the three leadership pages. We did not drive an approval on a phone, so this shows the layout only, not the task.
- With the device set to dark and no saved theme, the three screens we spot-checked at 390 px stayed light and fitted (`evidence/runtime/rc_dark_390.json`). That matches the design: light is the default.

### What breaks

| Screen | Width at 390 px | What happens | Finding |
|---|---|---|---|
| DS-SEL-02 My day | 786 px | The pursuit table has fixed column widths and no scroll container or phone card layout | UXF-064 |
| DS-SEL-09 Prospect brief | 652 px | Sideways scroll. It also has the most text under 12 px of any screen (134 nodes) | UXF-064, UXF-089 |
| DS-MTG-03 Actions | 432 px | The All and Overdue filter is pushed off the edge and its labels overlap | UXF-064 |
| DS-SEL-01 Buying-team access | 560 px with long synthetic names | The name column collapses to one letter wide. Our stress snippet also lengthened status text, which overstates this, but the column has no minimum width | UXF-097 |
| DS-LDR-01 Pipeline, at 1440 px | 1457 px with a large synthetic value | The open pipeline value runs past its hero tile and the engagement counts spill out of their card | UXF-097 |

Evidence: `evidence/screenshots/sales/DS-SEL-02_sel_390_light.png`, `DS-SEL-09_sel_390_light.png`, `DS-MTG-03_sel_390_light.png`, `DS-SEL-01_stress_sel_390_light.png`, `evidence/screenshots/leadership/DS-LDR-01_stress_buh_1440_light.png`.

People and access, the workbench and the answer library held up in the same stress test.

### Desktop-first or phone-ready

| Kind of screen | Examples | At 390 px | Our view |
|---|---|---|---|
| Internal workbenches | Bid workbench, RFP import, knowledge workspace, admin | Fit by width | Desktop-first work. A phone layout that fits is enough. We did not judge whether line editing is usable on a phone. |
| Executive approvals | Check and send, discounts, bid decision, submission, leadership | Fit by width | Phone-ready in layout. Not exercised as a task on a phone. |
| Sales lead on the move | My day, Prospect brief, Actions | Two scroll sideways, one has a broken filter | The gap that matters. Q-RUN-VISUAL-001 asks whether phone use of these pages is in this release. |

## 4. Room at 390 px

### What holds

- No sideways scroll on any room page, for any granted guest, in light or dark (UXS-096). The 60 phone loads cover 13 built pages and every persona the policy grants.
- The 19 edge-state loads at 390 px also fit. These include invite refusals, sign-in, signed out, not available, the unbuilt DR-ROOM-14 and the area roots.
- A bottom tab bar replaces the rail on phones (UXS-096). In code, room pages collapse at 959, 899 and 599 px and honour reduced motion (UXS-034).
- Load times were the same on phone and desktop on the dev server. Network idle median was 4,588 ms (`work/RUN-ROOM/notes.md`). This is a dev-server measure and says nothing about production (UXF-102).

### What we saw on a phone

| Page | Observation | Status |
|---|---|---|
| DR-ROOM-11 Proposal | The decision box sits below the whole document. The sponsor scrolls the full proposal to find Accept | Acceptable layout. A sticky "Your decision" link would help (ROOM notes, recommendation) |
| DR-ROOM-03 Capability map, DR-ROOM-13 Try the sandbox | Static analysis predicted overflow from fixed grid minimums (UXF-077) | Not reproduced. Runtime saw no overflow on any phone load. The register keeps UXF-077 at Low confidence. We suggest the backlog verify it at 320 px and then close it (UXR-027) |
| Rail on phone | Procurement still sees only Home and Questions. Proposal and Documents are reachable from home cards and section tabs | Same as desktop (UXF-076) |

## 5. Language and translation architecture

| Check | Result | Evidence |
|---|---|---|
| Text through bundles on core pages | Pass. Core feature code has no literal UI text | I18N-01 |
| Keys used exist in the bundle | Pass. Studio 2,214 literal key uses against 3,020 keys. Room 788 against 1,246. 0 missing | I18N-02 |
| Legacy-kit screens | Fail. 18 components serving 34 studio screens make no use of Transloco. They hold about 280 English literals, including headings, buttons, placeholders, empty states and error headings | UXF-047 (TH-02) |
| No-hard-coding gate | The gate tool exists (`npm run i18n:check`) but does not hold the legacy-kit files | UXF-047 |
| Languages shipped | One: en-GB. The language list includes Arabic, but there is no Arabic bundle and neither shell passes a language list, so the language menu never shows | I18N-05, I18N-10 |
| Missing keys between languages | Cannot be checked. There is only one language | I18N-05 |
| Plural forms | Fail. Only 9 one-or-many pairs exist in each app, all from the shared library. App messages print "1 sections" and "1 downloads". The "1 downloads" case was seen on the room Documents page at runtime | UXF-087, I18N-08 |
| Route-change announcement | "page loaded" and the "Error: " title prefix are literals in the core library, not bundle keys | UXF-090 |
| Page language | Both apps declare `lang="en-GB"`. The locale service can switch `lang` and `dir` | A11Y-31 |

The open question for the product owner is Q-A11Y-003: may staff-only admin and content screens stay English-only? If yes, UXF-047 becomes marking those files as deliberately English with a reason. The placeholder-only labels on the same screens (UXF-015) need fixing either way.

## 6. Locale: money, numbers, dates and time

| Area | Current behaviour | Finding |
|---|---|---|
| Money | Four paths. Shared date pipes (39 uses); Angular date and currency pipes (7 uses); per-page `Intl.NumberFormat('en-GB')` with a pound fallback (9 pages); a pound sign joined to a number (3 pages). The shared money pipe is used 0 times | UXF-086 |
| Ungrouped money | The legacy-kit screens print a pound sign and an ungrouped number (deliverables and partner portal) | UXF-047 |
| Reporting currency | The leadership pipeline totals every deal in pounds. Q-A11Y-002 asks which currency leadership should see | UXF-086 |
| Room market | The room app pins the market to en-GB and GBP | UXF-030 |
| Dates | Mostly the shared date pipe. Five Angular date pipe uses on commercial pages, one hand-built en-GB format in bid set-up | I18N-06 |
| Time zones | Four time sources decide dates: the UTC service clock, the pinned business date, the database clock and the session clock. On Oracle a new grant may not work for hours if the host is not on UTC. That part is environment-dependent and not verified | UXF-051 |
| Decision stamps | They use the real clock, not the business date, so an acceptance can look earlier than the version it accepts (seen at runtime) | UXF-060 |
| Business date shown to guests | "Business date" appears in every guest's user menu | UXF-107 |

The design intent is right. The core library says formatting follows the market, not the text language, and LOCALE_ID comes from the market (`wc-core` i18n and providers). The shared library already ships money, number and percent pipes. The gap is that pages do not use them.

## 7. Regional terminology and content

| Area | Current behaviour | Finding |
|---|---|---|
| Hosting and residency in the room | Regions are fixed to UK London, EU Frankfurt and Switzerland Zurich. Any non-UK choice shows "Switch to UK London to meet your UK data residency policy". Hosting reads "Dedicated UK cloud" | UXF-030 |
| Sandbox and brand copy | "UK sample data". The brand preview says "Private Banking Portal" whatever the opportunity type | UXF-030 |
| Cost models | Three unconnected cost models price the same deal, one with a hard-coded UK residency claim | UXF-055 |
| Printable proposal | The one client-facing export is a bespoke string template. It is English only and off-brand | UXF-080 |
| Prospect copy | Warm, short, second person. Technical terms appear only on IT-facing pages | UXS-102 |

## 8. Right-to-left readiness

| Layer | Logical CSS properties | Physical left and right properties | Ready? |
|---|---|---|---|
| Shared library (wc-ui) | about 141 | about 20, plus `dir=rtl` rules in the chart card | Mostly |
| Studio styles | 32 | 67 | No |
| Room styles | 0 | 13 | No |

Source: I18N-09, UXF-109 (static). No right-to-left render was attempted. A11Y proposed a `dir=rtl` smoke test on the room to size the work. It was not run.

The conversion is mechanical, and the room is small (13 properties). If GCC pursuits need an Arabic room this release (Q-A11Y-001), the room is the place to start. If not, convert styles as screens are touched and add the bundle later (UXR-048, future).

## 9. Findings and backlog items in this area

| Finding | Severity | Environment | Backlog |
|---|---|---|---|
| UXF-064 Three studio screens scroll sideways at 390 px | UX-MEDIUM | H2 only | UXR-027 |
| UXF-097 Long names and large values break two list layouts | UX-LOW | H2 only | UXR-027 |
| UXF-077 Two room grids may overflow at 390 px (not reproduced at runtime) | UX-LOW | Static analysis | UXR-027 |
| UXF-047 34 screens hard-code English text (TH-02) | UX-MEDIUM | Static analysis | UXR-017 |
| UXF-030 The room speaks only to a UK bank | UX-MEDIUM | Static analysis | UXR-022 |
| UXF-055 Three cost models, hard-coded UK residency claim | UX-MEDIUM | Static analysis | UXR-022 |
| UXF-051 Four time sources | UX-MEDIUM | Environment-dependent | UXR-021 |
| UXF-060 Decision stamps use the real clock | UX-MEDIUM | H2 only | UXR-021 |
| UXF-086 Money and dates formatted four ways, pipeline in pounds | UX-LOW | Static analysis | UXR-039 |
| UXF-080 Printable proposal off-brand and untranslated | UX-LOW | Static analysis | UXR-039 |
| UXF-087 No plural forms | UX-LOW | Static analysis | UXR-036 |
| UXF-090 Route announcement English-only, possibly doubled | UX-LOW | Static analysis | UXR-037 |
| UXF-089 Very small off-token text on engagement pages | UX-LOW | Static analysis | UXR-026 |
| UXF-109 Right-to-left not ready in app styles | UX-FUTURE | Static analysis | UXR-048 |

## 10. Recommendations, kept proportionate

| Recommendation | Fixes | Effort |
|---|---|---|
| Wrap the My day pursuit table in a scroll container, or switch to cards under 600 px. Let the Actions filter drop below its intro text | UXF-064 | Small |
| Give name cells a minimum width and word breaking. Use compact money (for example 9.9bn) in hero tiles | UXF-097 | Small |
| Render DR-ROOM-03 and DR-ROOM-13 at 320 px. Add the `min(100%, X)` guard if they overflow, then close UXF-077 | UXF-077 | Small |
| Move the legacy-kit strings into bundles and switch the existing gate on in the build. This is the same programme as TH-02 | UXF-047 | Medium |
| Use the shared money, number and date pipes everywhere. Decide the leadership reporting currency | UXF-086 | Small, after Q-A11Y-002 |
| Adopt the library's one-or-many key pattern for count messages | UXF-087 | Small |
| Drive room regions, residency rules, currency and sample-data wording from the room's region and product line | UXF-030, UXF-055 | Medium |
| One time policy for dates, stamps and grants | UXF-051, UXF-060 | Medium |
| Convert app styles to logical properties, starting with the room. Add an Arabic bundle only once the product owner confirms the need | UXF-109 | Small for the room, medium for the studio |

## 11. What we did not test

- Tablet and the other desktop sizes: 1920, 1366, 1024 and 768 px. Also 320 px reflow and landscape phone.
- Browsers other than Chromium, real phones, real touch, and pinch zoom. Zoom is not blocked in either app (static, A11Y-32).
- Forms behind add and edit buttons at 390 px, and dialogs on a phone. The sweeps were read-only.
- Sticky header conflicts and excessive vertical scrolling, as a measured check. The only one noted is the room proposal's decision box.
- Touch target size on page-local links. The shared controls set 24 px, and 44 px on coarse pointers (static, A11Y-27). Page-local links were not measured.
- Pseudo-localisation or long translated strings. Our stress test used long English names and large numbers only.
- International phone numbers, names and addresses. No form field of these kinds was assessed.
- A right-to-left render.
- Any production build. All renders were dev-server builds.
