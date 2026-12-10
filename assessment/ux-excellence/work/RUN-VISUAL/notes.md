# RUN-VISUAL: studio visual, accessibility and performance sweep

Environment: H2 only. Studio on 4320 (Angular dev server, watch mode), API on 8431 (in-memory H2, business date 11 Jan 2027). We did not touch the demo ports. We did not save, approve, submit or delete anything. The stress check changed page text in the browser only.

Tools: Playwright Chromium from the workbench, axe-core 4.x injected per page (default rule set, violations only). Scripts are in `work/RUN-VISUAL/scripts/`. Raw results: `scripts/*.jsonl`, `evidence/accessibility/axe_studio.json`, `evidence/performance/load_studio.json`, `evidence/runtime/keyboard_stress_studio.json`. Screenshots: `evidence/screenshots/<area>/`.

## What we ran

| Pass | Scope | Result file |
|---|---|---|
| 1440x900 light: screenshot, console, failed calls, axe, load time, heading, error or empty text | 73 studio routes from the inventory, plus DS-SBX-04 again as OPS | screen_runtime.csv |
| 390x844 light: screenshot, scrollWidth vs innerWidth, controls off screen, clipped buttons | same 74 | screen_runtime.csv |
| Dark (saved theme Dark) at 1440 | 20 screens, every console C02 to C11 plus Home | axe_studio.json (dark) |
| System theme with a dark device | the 5 screens named in F-A11Y-006 | axe_studio.json (dark) |
| Field checks: placeholder-only names, text under 12 px, field border contrast | 71 signed-in screens | axe_studio.json (extra_checks) |
| Keyboard: first 25 Tab stops | 8 screens | keyboard_stress_studio.json |
| Skip link, overlays (2 side panels, user menu, mobile More sheet) | 8 screens + 4 overlays | keyboard_stress_studio.json |
| Stress (long names, big numbers) at 1440 and 390 | 5 list or table screens | keyboard_stress_studio.json |

Persona rule: first Work persona in the inventory, else first Read. Home and the no-access page as SEL. Login and signed-out without a persona. Presales routes carry `bid=BID-2027-002`.

## Headline results

- All 74 loads rendered. 0 console errors. 0 failed calls (no 4xx or 5xx, no network failures).
- Every screen has exactly one visible h1 that names the task.
- DS-SBX-04 as PIT goes to staff sign-in. PIT is a prospect code. As OPS it loads (Developer kit). See F-RUN-VISUAL-010.
- axe at 1440 light: 14 screens with at least one critical rule, 5 with a serious rule. Every screen but login and the no-access page carries the moderate `region` rule from the shell rail.
- 390 px: 70 of 73 fit. My day (786 px), Prospect brief (652 px) and Actions (432 px) scroll sideways. On Actions the All and Overdue filter overlaps.
- Dark: the user menu offers System, Light and Dark. With only the device set to dark, the app stays light, as designed (light is the default). With Dark saved, 18 of 20 screens have no contrast failures and no light panels. DS-STU-01 (monogram, also fails in light) and DS-LDR-01 (4 failures, worst 1.91:1) do not pass.
- Keyboard: skip link first on all 8 screens and it moves focus to main. 196 of 200 stops show a visible focus ring. No backward jumps. Side panels trap and return focus. The user menu supports arrow keys and returns focus on Escape. At 390 the More sheet is aria-modal, traps focus and returns it.
- Load (dev server, cold cache, demo sign-in each time): median 4,638 ms to network idle, p90 6,522 ms, max 10,130 ms. About 62 MB per cold load from unminified bundles. API calls are fast. Not a production figure.

## Static findings we can now confirm or refute

| Static finding | Runtime verdict | What we saw |
|---|---|---|
| F-A11Y-001 placeholder-only labels (34 screens) | Confirmed, partly measured | On first view, 18 screens show fields named only by placeholder (ADM-04 to 10, KNW-01, 02, 04, 05, 08, 09, 10, SBX-01 with 10, ENB-01, ENB-02, PTR-01). Forms behind buttons were not opened. axe does not flag these because it accepts a placeholder as a name. It does flag 12 screens with selects that have no name at all (F-RUN-VISUAL-003). |
| F-A11Y-006 System theme warning text 2.85:1 | Confirmed, narrowed | KNW-06 (3 nodes) and KNW-07 (1 node) at 2.84:1, #945d00 on #12262f, only in System mode on a dark device. With Dark saved they pass. KNW-13, BID-04 and BID-11 showed no failure; their screens had no warning items on this data. |
| F-A11Y-011 / F-DSY-008 small text | Confirmed | Text nodes under 12 px: SEL-09 134, SEL-02 37, LDR-01 32, SBX-04 23, LDR-02 15, SEL-07 6, DSK-03 5, BID-04, 05, 07 and DSK-02 3 each. |
| F-DSY-002 field border 1.25:1 | Confirmed | 45 screens draw field borders below 3:1; 1.25:1 on most, 1.1:1 on STU-02, STU-03, SEL-05 and BID-11. Workbench fields are 1.85:1. |
| F-PER-001 BUH has no leadership entry | Confirmed for the menu, refuted for the typed address | BUH opens DS-LDR-01 and DS-MTG-04 directly with no redirect. The rail shows Home, Sales lead workspace and Deal desk only. F-RUN-VISUAL-009. |
| F-ROOM-016 and room 390 px | Not in scope | Room screens are another workstream. |
| CHAL "no rendered layout, no 390 px, no dark, no keyboard, no performance" | Now measured for the studio | See the table above. |

## Things we could not settle

- The People and access search field showed no computed outline or shadow on keyboard focus. Its wrapper may show focus with a border change; we did not confirm it visually. Unable to verify.
- Performance on a production build. The dev server figures are recorded as measured and must not be read as production.
- Forms that open only after a button press (add, edit) were not opened, to stay read-only. Their labels and contrast were not measured.
- The stress snippet also lengthened status pills on Buying-team access, which no real data would do. The collapsed name column is still real, but we rate that finding Medium confidence.

## Notes on method

- Load ms is from goto to Playwright network idle, which waits for 500 ms of quiet, so it includes that window.
- The empty-state scan matched text such as "No proposal draft yet" (DSK-02), "No version history yet" (DSK-04), "None yet" on the workbench bank score, and the explained empty states on meetings. None of the sweep screens showed an error state. On ADM-07 the word "Errors: 0" is a health count, not an error.
- One screenshot of the open user menu was taken on DS-ADM-01 as ADM: `evidence/screenshots/admin/DS-ADM-01_usermenu_adm_1440_light.png`.
