# A11Y workstream: accessibility and internationalisation (static)

Workstream code: A11Y. Environment: static analysis only. Baseline commit 6c2a495 on master.
We read templates, styles, token files and text bundles in studio, deal-room, wc-ui and wc-core. We ran small read-only Python scans (python -I). We did not build, test, serve or open a browser.

Outputs in this folder:
- a11y_checks.csv: 46 checks with WCAG reference, scope, result and evidence.
- contrast_pairs.csv: 61 token pairs with computed WCAG ratios, light, dark and room tokens.
- findings.json (12), strengths.json (10), questions.json (3).

## The headline

The shared library and the core pages are in good shape. The shell, dialogs, icon buttons, focus ring, motion and token contrast are built carefully, and the comments record the ratios behind the colour choices.

The problem is one cohort of pages. 18 components that serve 34 Studio screens were built in a different style (inline templates, ps- classes from pursuit.scss). They skip wc-field, skip transloco and report results in plain paragraphs at the bottom of the page. That one root cause drives three of our four biggest findings.

The cohort: DS-ADM-04 to 10, DS-KNW-01 to 05, 08 to 12 and 14, DS-BID-06, 08, 09, 10, 12, 13, DS-SBX-01, DS-SBX-04, DS-ENB-01, DS-ENB-02, DS-PTR-01, DS-SEL-03, DS-SEL-08, DS-STU-04, DS-DSK-01, DS-LDR-03. The mapping comes from BUILT_SCREENS in studio/src/app/app.routes.ts:44-115.

## Findings in order of weight

1. F-A11Y-001 (UX-HIGH). 78 form controls in the cohort have only a placeholder or no name at all. The knowledge upload date field (knowledge-workspace.page.ts:65) has neither. Per-row answer boxes are not tied to their question. Observed fact. Requirement: SC-J08 (WCAG 2.2 AA) and design/04_design_rationale.md line 35.
2. F-A11Y-004 (UX-MEDIUM). 42 error toasts in 24 files auto-dismiss after 6 seconds. The notification centre is off in both shells, so the message cannot be found again. Every save failure in the client-facing room works this way. The library itself says errors never go in toasts (notification-bus.ts:26, toast.service.ts:22-24).
3. F-A11Y-002 (UX-MEDIUM). Cohort action results are plain paragraphs at the page end with no live region. Observed fact.
4. F-A11Y-003 (UX-MEDIUM). Cohort text is hard-coded English, about 280 literals, 0 transloco. The rest of the Studio resolves every literal key we checked (about 3,000 uses across both apps, 0 missing). The i18n gate tool exists but is not holding these files.
5. Smaller items: sandbox stage state by colour only (F-A11Y-005), System theme on a dark device drops warning text to 2.85:1 (F-A11Y-006), four formatting paths and a GBP-only pipeline (F-A11Y-007), no plural forms (F-A11Y-008), unnamed hex fields on the brand page (F-A11Y-010), tiny off-token text on engagement pages (F-A11Y-011), route announcement in English and possibly doubled (F-A11Y-012).
6. F-A11Y-009 (UX-FUTURE). SC-J08 names right-to-left. The library is ready; the app styles are not. Whether that matters now is a product decision (Q-A11Y-001).

## Contrast, computed from token values

We used the WCAG relative luminance formula on the hex values in _primitives.scss, _usage.scss, theme-dark.scss and room-tokens.scss.
- Light text and status pairs all pass 4.5:1. Lowest is the placeholder, Slate 600 on white, 4.56:1. Status text on its own tint passes too (success 4.61, warning 4.74).
- Focus ring Aurum 600 is 3.57:1 on white and 3.13:1 on the Slate 50 canvas. It passes 3:1 but with little headroom on the canvas.
- Dark (beta) pairs all pass when data-theme is dark.
- Fails we found are either exempt or not used for meaning: disabled text, disabled tab (Slate 400), the unused Aurum 400 input border, dividers. Room fit steps 4 and none are 2.23 and 1.82 against white, but each always sits beside a letter and a label, so colour carries no meaning on its own.
- The one real fail is System theme on a dark OS (F-A11Y-006).

## Internationalisation

- One text language, en-GB, in both apps. WC_LANGS lists ar, but there is no Arabic bundle and the shells pass no language list. Missing keys between languages cannot be checked because there is only one.
- Keys: 0 missing in either app among literal key uses.
- Dates mostly use wcDate. Money does not use wcMoney at all.
- Plurals: no app-level plural forms.
- RTL: library largely logical properties; apps mostly physical.

## What needs runtime confirmation

These are claims we could not settle from code. They need the disposable H2 stack the coordinator names, with NVDA or VoiceOver and a browser.
- Route change: does the user hear the page name twice (h1 focus plus "page loaded")?
- First toast: is it announced, given the live regions are created on first show?
- Error toast lifetime on a real room save failure (force a 409 or 500).
- Reflow at 320 and 390 px on the cohort pages and the room pages; horizontal scroll on tables.
- Touch targets on page-local links (dr-action-link, ps-link) on a coarse pointer.
- Data table rows with aria-selected on tr: what assistive technology reads.
- System theme on a dark OS on DS-KNW-06 and DS-BID-11: confirm the 2.85:1 warning text on screen.
- Keyboard pass through the workbench (J, K, A, R, E, Z, G) with single-key shortcuts on and off.
- Dir=rtl smoke test on the room, to size F-A11Y-009.

## Strengths to keep

Skip link and one main landmark with heading focus on navigation. MatDialog and CDK focus traps everywhere. Icon buttons that cannot ship without a name. Target sizes of 24 px, 44 px on touch. Reduced motion in one token query. A clean h1, h2, h3 outline on all 70 page templates. Single-key shortcuts that can be turned off. A room fit summary that never relies on colour. Sign-in forms with autocomplete.

## Notes on method and limits

- Our scans are heuristic. We hand-checked the flagged wc-ui inner inputs (numeric, UK inputs, command palette) and they are named through shared attributes, so we did not count them.
- Counts are from regex scans and may be off by a few. The direction of each finding does not depend on the exact number.
- We did not assess the API or the scope generators. Only the Angular apps.
