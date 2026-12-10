# 13 Design system audit

Deal Studio (internal studio) and Deal Room (prospect room). Baseline master at 6c2a495, assessed 10-Dec-2026.

## Summary

- **The foundation is faithful to Symphony.** The shared library (wc-ui) carries the Symphony palette byte for byte, Lato, Lucide icons, 38 px controls, 8 px control radius and 14 px body text. Every departure is documented in place with the contrast ratio it fixes (UXS-044).
- **The studio has two generations of screens.** 21 of 69 studio screen ids are house screens built on wc-ui. 48 run on three page-level style kits (ps-, cm-, eng-) that re-implement inputs, pills, cards, tiles, buttons and notices (UXF-043).
- **That one root cause drives theme TH-02**, six findings with one remediation programme: placeholder-only labels (UXF-015, UX-HIGH), low-contrast field borders (UXF-044), unannounced results (UXF-046), hard-coded English (UXF-047), the thin generic knowledge and admin pages (UXF-042) and the kits themselves (UXF-043).
- **The kits stay on colour tokens but undo shared decisions.** Field borders at 1.25:1 where wc-ui chose 3.36:1. Forest primaries where Symphony uses Aurum for interaction. 127 literal font sizes. At runtime, 45 studio screens drew field borders below 3:1.
- **The room is in better shape than the studio.** It uses the shared header, state, skeleton, toast and button. Its own styles stay on tokens. But the declared prospect brand layer is not wired: the brand page sets two tokens nothing reads (UXF-045).
- **Dark mode is sound where it was rendered.** With Dark (beta) saved, 18 of 20 studio screens had no contrast failures and every room page rendered cleanly. Light stays the default, as designed. Two studio screens and the room's coverage chips fail in dark.
- **The cheapest, widest fix is governance.** A one-page Deal Studio component map plus style lint stops new drift (UXF-083). Then a token swap on borders, then retire the kits console by console.

## How to read this

| Label | Meaning |
|---|---|
| Observed (static) | Counted by read-only greps and small scripts over the UI projects, spec files excluded. |
| Observed (runtime) | Rendered on the isolated in-memory H2 copy with synthetic data, 10-Dec, at 1440 and 390 px, with axe-core. Dev-server builds. |
| Documented | Symphony as captured in the knowledge garden design system, or Deal Studio's own architecture document. |
| Recommendation | What we propose. All of it is consolidation onto wc-ui, plus three small library additions. Remediation ids (UXR) are in `20_UX_REMEDIATION_BACKLOG.csv`. |

Sources: DSY (static audit and `work/DSY/consistency_register.csv`), A11Y (contrast pairs), RUN-VISUAL and RUN-ROOM (rendered checks), reconciled in `work/RECON/`.

## 1. What we compared against

- **Symphony**: Lato, Forest Green header, Aurum for interaction, Slate neutrals, Lucide icons, 38 px controls, 8 px control radius, 14 px body. "Forest Green is structure and identity, Aurum is interaction."
- **Deal Studio's own requirement** (`design/02_architecture.md:22`): the studio uses Symphony; Symphony has no dark theme, so the dark theme is derived from its ramps; the prospect's room keeps Symphony's structure with a declared brand layer.
- **wc-ui's own rules**, written in its comments (status chip, field border decision D10 and others).

## 2. Symphony alignment

| Area | Symphony | Built | Verdict |
|---|---|---|---|
| Colour primitives | Forest, Aurum, Slate, four status ramps, data-viz swatches | Byte for byte in `_primitives.scss` | Aligned |
| Semantic tokens | Symphony usage codes | `_usage.scss` with Symphony codes plus `--wc-*` spacing, radius, elevation, motion, z-index, density, breakpoints, touch targets | Aligned, extended |
| Typography | Lato, 14 px body | Self-hosted Lato; scale as font shorthands from h1 26/34 to body-xs 10/14; body 14/22 | Aligned in the library. Bypassed by 127 literal sizes in app styles (UXF-081) |
| Controls | 38 px height, 8 px radius | `--wc-field-height: 38px`, `--wc-radius-control: 8px` | Aligned in the library. Kits use 30 to 42 px heights (cm-control and eng-search are 40 px) |
| Input border | Aurum at rest, Slate on focus | Slate 500 at rest (3.36:1), Aurum on focus (decision D10) | Deliberate, documented departure for contrast |
| Button hover, links, selected tab | Aurum 600 or 700 | Aurum 800 | Deliberate, documented departure for contrast |
| Primary action | Aurum | Aurum in wcButton; Forest 900 in cm-, eng- and ps- kits | Drift (UXF-078) |
| Iconography | Lucide | Lucide through `wc-icon`; three exceptions (two inline SVGs, one arrow glyph) | Aligned (UXS-048) |
| Focus indicator | Not specified | 2 px Aurum 600, offset 2 px; 3.57:1 on white, 3.13:1 on the Slate 50 canvas | Passes 3:1, little headroom on canvas |
| Header | Forest gradient | Forest gradient | Aligned |
| Charts | Data-viz swatches | Highcharts reads the tokens when drawn; accessibility module on; chart and table toggle | Aligned |
| Motion | Not specified | Motion tokens and one reduced-motion query (UXS-055). The inherited quality bar names motion tokens that do not exist in wc-ui | Partly documented (UXF-083) |
| Dark mode | None in Symphony | Derived from Symphony ramps at app level, labelled beta (UXS-049) | As the architecture intended |

## 3. Component inventory

wc-ui is a copied folder, not a package. It came from earlier products and still holds some leftovers (UK inputs, PMS queue components). About 130 selectors:

| Group | Main components |
|---|---|
| Actions | wcButton, wcIconButton, wcLink, menu, split button, button group |
| Forms | wc-field with wcInput, select, multi-select, autocomplete, date, date range, time, checkbox, radio group, toggle, segmented, chip select, file upload, search field, error summary, numeric and currency inputs |
| Data | card, status chip, chip, badge, KPI tile, money, description list, timeline, audit history, avatar, as-at, severity |
| Feedback | banner, state, skeleton, spinner, progress bar, completion, toast service |
| Navigation | tabs, stepper, breadcrumbs, pagination, section rail |
| Overlays | dialog, confirm dialog, side panel, popover, tooltip, routed panel |
| Shell | app shell, header, side nav, nav drawer, bottom nav, page header, right panel, help panel, user menu, notification centre, command palette, error page, skip link |
| Tables | data table with toolbar, filter panel, column chooser, saved views, bulk action bar, export menu |
| Domain | chart card, decision panel, record header, queue components, grounding, sparkline, bullet bar |

### Adoption in the apps

Counted in templates (DSY):

| Pattern | wc-ui uses | Local re-implementations |
|---|---|---|
| Text, select and textarea controls | 103 wc-field | 192 (124 ps-input, 27 ps-select, 22 ps-textarea, 19 cm-control) |
| Status pills | 59 wc-status-chip | 76 ps-pill and cm-pill |
| Cards | 0 wc-card | 138 studio, 34 room |
| KPI tiles | 0 wc-kpi-tile | 38 (ps-metric, cm-stat, wb-stat, wbg-tile) |
| Choice chips | 0 wc-chip, 0 wc-chip-select | 18 (ps-chip, lb-chip, dr-chip) |
| Tables | 7 wc-data-table | 11 raw tables |
| Transient feedback | toast in 24 studio and 8 room files | inline notice on 40 screen ids |
| Empty states | 96 wc-state | 24 local empty blocks |
| Page headers | 54 of 55 studio pages, 14 of 16 room pages | Login and invite only, by design (UXS-045) |
| Approval surface | Shared decision panel used once (submission) | At least five approve and return patterns across nine approval points (UXF-036) |

## 4. Two generations of studio screens

| Generation | Screen ids | What they compose |
|---|---|---|
| House screens | 21: admin core (ADM-01, 02, 03, 11), bid set-up (BID-01 to 03), workbench (BID-04, 05, 07), submission (BID-11), library (KNW-06, 07, 13), meetings (MTG-01 to 04), room access (SEL-01) | wc-field, wc-status-chip, wc-state, toast, shared confirm dialogs |
| Local-kit screens | 48, on one of three kits: `pursuit.scss` (ps-, shared by 21 page components across pursuit, workbench extras, knowledge and enablement); `commercial.scss` (cm-, deal desk and sandbox); `_engagement-shared.scss` (eng-, loaded globally, for My day, prospect brief, pipeline, win and loss) | Their own inputs, selects, pills, cards, tiles, buttons, notices and empty states |

Two numbers describe the same cohort. DSY counts 48 screen ids on any kit. A11Y counts a narrower group of 34 screens served by 18 components that also skip wc-field and Transloco entirely (DS-ADM-04 to 10, DS-KNW-01 to 05, 08 to 12 and 14, DS-BID-06, 08, 09, 10, 12, 13, DS-SBX-01, 04, DS-ENB-01, 02, DS-PTR-01, DS-SEL-03, 08, DS-STU-04, DS-DSK-01, DS-LDR-03). The 34 are the hardest part of the 48.

## 5. Token use

Counted as `var(--token)` references in non-spec stylesheets, templates and scripts (DSY):

| Scope | Token refs | Distinct tokens | --color-* | --wc-* | Primitive refs |
|---|---|---|---|---|---|
| studio | 1,787 | 122 | 700 | 1,012 | 177 |
| deal-room | 634 | 83 | 199 | 417 (plus 17 --dr-*) | 69 |
| wc-ui | 2,753 | 261 | 1,122 | 1,582 | 538 |

Literal values in app stylesheets:

| Literal | Count | Comment |
|---|---|---|
| Hex colours outside theme and boot files | about 6 | Very good (UXS-050) |
| Font sizes | 127, about 45 distinct values, 62 under 12 px, 87 in the engagement kit | UXF-081, UXF-089 |
| px values other than 1 px | 810 | Spacing tokens exist |
| Border radii | 2, 3, 4, 5, 6, 10, 12, 99, 999 px beside the radius tokens | |
| Control heights | 30, 32, 34, 36, 40, 42 px beside 38 px | |

Primitive references are not wrong in themselves. Many are Forest 900 fills used as accents, which is the UXF-078 issue.

Runtime confirmation (RUN-VISUAL, `work/RUN-VISUAL/screen_runtime.csv`): 45 studio screens drew field borders below 3:1, at 1.25:1 on most, 1.1:1 on DS-STU-02, STU-03, SEL-05 and BID-11, and 1.85:1 on the workbench. Text under 12 px was counted on 12 screens, most on DS-SEL-09 (134 nodes), DS-SEL-02 (37) and DS-LDR-01 (32).

## 6. Consistency register: root causes

From `work/DSY/consistency_register.csv` (19 patterns). Grouped by root cause.

| Root cause | Patterns affected | Linked findings |
|---|---|---|
| Local kits re-implement components instead of composing wc-ui | Buttons, form fields, cards, KPI tiles, choice chips, spacing and radius, control size | UXF-043, UXF-044, UXF-078 |
| Local kits keep their own message signal | Success and failure feedback; 28 English literals in 18 files | UXF-046, UXF-047 |
| Kits size text by eye | Typography | UXF-081, UXF-089 |
| Shared status vocabulary is the WealthConnect and PMS one; Deal Studio labels are translated, so lookup fails | Status chips: 21 local tone functions, `modeTone` copied three times, pills with no icon | UXF-079 |
| wc-ui lacks three small parts: a light in-card table, a choice card, a reason-confirm dialog (lives in admin) | Tables, choice chips, confirmation dialogs | UXF-043, UXS-047 |
| Dark set, theme service and shell built per app because the library has none | Colour and dark theme, app shell | UXF-082 |
| Brand layer scaffolded without a consumer | Room brand layer | UXF-045 |
| Export written as a string template outside tokens and i18n | Generated client documents | UXF-080 |
| Docs carried over from another product, no automated guard | Design governance | UXF-083 |

Patterns that are consistent and should be kept: page headers, loading and empty states, icons, colour literals, destructive admin confirmations (UXS-045 to UXS-048, UXS-050).

## 7. Design system debt register

Complexity and regression risk are the values recorded on each final finding (S, M, L; L, M, H).

| Component or token | Existing variants | Screens affected | Inconsistency and user impact | Shared pattern | Regression risk | Central scope | Finding |
|---|---|---|---|---|---|---|---|
| Form fields | wc-field; ps-input, ps-select, ps-textarea, cm-control, eng-search, dr-input (three copies) | 34 with placeholder-only labels; 51 on the border finding | Fields lose their name once typed in; borders near invisible (1.25:1) | wc-field with wcInput and wc-select | L | M (labels), S (border token swap) | UXF-015, UXF-044 |
| Page kits overall | ps-, cm-, eng- | 48 | Two visual languages in one product | wc-ui components | M | L | UXF-043 |
| Generic knowledge and admin pages | Two generic components | 18 | Placeholder-only fields, hidden defaults, typed codes, simulated upload | Dedicated-page standard | M | L | UXF-042 |
| Action feedback | toast; ps-notice; cm-note with role status | 40 | Results not announced and often below the fold | Toast for success, banner for failure | L | S | UXF-046 |
| Error feedback | Error toasts, 6 s | 23 | Failed saves vanish; fields not marked (runtime confirmed) | Inline action-error banner with field errors | M | M | UXF-049 |
| Text bundles | Transloco; literals | 34 | English only, about 280 literals | Bundle keys and the existing i18n gate | L | M | UXF-047 |
| Primary button and selected chip | Aurum wcButton; Forest cm-, eng-, ps- | 14 | Two primary colours on one screen | wcButton variants, wc-chip-select | L | S | UXF-078 |
| Status | wc-status-chip; ps-pill, cm-pill, 21 local tone functions | 10 | Status colour decided screen by screen, no icon | Deal Studio status registry | L | M | UXF-079 |
| Type scale | Type tokens; 127 literal sizes | 10 | Text down to about 10.6 px on engagement pages | `font: var(--wc-type-*)` | L | S | UXF-081, UXF-089 |
| Approval surface | Decision panel once; five other patterns | 10 | Approvers cannot build one habit | Decision panel or admin note dialog | M | M | UXF-036 |
| Theme, shell, boot frame | Byte-identical copies in both apps | 4 | Drift risk; boot fallbacks disagree with tokens | Dark set in wc-ui, theme service in wc-core, shared shell | L | S | UXF-082 |
| Room brand layer | Two tokens set, read nowhere | 4 | Preview shows what the room never does; no contrast guard | Brand tokens with Symphony fallback, contrast check on save | M | M | UXF-045 |
| Printable proposal | Bespoke HTML string | 1 | The one client-facing export is off-brand and English only | Shared branded document template | L | S | UXF-080 |
| Guardrails | ESLint only; inherited docs | all | Nothing stops new drift | Component map and style lint | L | S | UXF-083 |

Smaller runtime-observed visual defects that the same programme would close: the "Open leads" button rendered white on a light page at 1.14:1 (UXF-063), white initials on the Aurum monogram at 2.71:1 (UXF-100), the room's gold action links at 3.57:1 (UXF-105), and "prospect Engagement" in leadership copy (UXF-095).

## 8. Room and the prospect brand layer

The room composes the shared header, state, skeleton, toast and button. About 1,070 lines of its own styles stay on tokens. `room-tokens.scss` adds a fit ramp and meter tokens with light and dark values and a note on how the ramp was validated. That is good practice.

The brand mechanism, assessed separately from semantic tokens as the brief asks:

| Question | Answer | Evidence |
|---|---|---|
| Does the saved brand restyle the room? | No. The brand page sets `--dr-brand-primary` and `--dr-brand-accent` on the root, only when the brand page loads. No style reads them | UXF-045 (static). RUN-ROOM could not tell applied from not applied by eye, because the seeded colours are close to the room palette |
| Can customer branding produce inaccessible text or controls? | Yes, in the preview. It paints white text on any accent with no contrast check. The default accent is 2.72:1 with white; the rendered preview button measured 2.71:1 | UXF-045 (static), UXF-105 (runtime) |
| Are brand fields accessible? | The hex text fields have no accessible name | UXF-088; seen in the room runtime sweep (RUN-ROOM notes) |
| Is it documented? | The architecture says the room keeps Symphony structure "with a declared brand layer"; UJ-C08 says the brand carries into the room and sandbox | Documented |

Open decision Q-DSY-001 asks whether the brand should restyle the live room this release, or only the preview, sandbox and documents. Semantic and status colours should stay Symphony in every option.

## 9. Dark mode results

| Check | Scope | Result | Evidence |
|---|---|---|---|
| Static: token pairs in explicit Dark | All computed dark pairs | All pass 4.5:1 | `work/A11Y/contrast_pairs.csv` |
| Static: System theme on a dark device | Page-level overrides keyed on explicit dark only | Warning text 2.85:1 predicted | UXF-085 |
| Runtime: device dark, no saved choice | Studio and room | Both stay light, as designed | RUN-VISUAL, RUN-ROOM, `evidence/runtime/rc_dark_390.json` |
| Runtime: Dark (beta) saved, studio | 20 screens, every console C02 to C11 plus Home | 18 of 20 with no contrast failures and no light islands (UXS-093). DS-STU-01 fails on the monogram, as in light (UXF-100). DS-LDR-01 has 4 failures, worst 1.91:1 (UXF-096) | `evidence/accessibility/axe_studio.json` |
| Runtime: System theme on a dark device, studio | The 5 screens named in UXF-085 | Confirmed and narrowed: DS-KNW-06 (3 nodes) and DS-KNW-07 (1 node) at 2.84:1. The other three had no warning items on this data | `axe_studio.json` |
| Runtime: Dark (beta) saved, room | Every built page for every granted guest, both widths | Every page renders cleanly (UXS-100). Capability coverage chips add 9 failing nodes on DR-ROOM-03 in dark (UXF-105) | `evidence/accessibility/axe_room.json` |
| Static: Forest fills in kits on dark cards | cm-button--primary, ps-chip--active | Not remapped by the dark set | DSY; not singled out at runtime |

The dark set is defined at app level in two byte-identical files, and the library still says "light only in this release" in a stale comment (UXF-082). Light remains the default until every screen passes AA in dark, which is the right call.

## 10. TH-02 as one remediation programme

| Step | What | Findings closed | Effort | Backlog |
|---|---|---|---|---|
| 1 | Write the Deal Studio component map and add style lint for colour literals, font-size literals and control borders | UXF-083; stops new drift | S | UXR-041 |
| 2 | Point every local control border at the wc field border tokens | UXF-044 across 51 screens | S | UXR-017 |
| 3 | Route all transient feedback through the toast service with translated keys; failures go to an inline banner | UXF-046, UXF-049 | S to M | UXR-017 (UXF-046), UXR-018 (UXF-049) |
| 4 | Move the 34 cohort screens onto wc-field and bundle keys | UXF-015, UXF-047, UXF-065 | M | UXR-017 |
| 5 | Replace cm-button, eng-button and ps-chip with wcButton and wc-chip-select | UXF-078 | S | UXR-026 |
| 6 | Retire the three kits console by console, with the type scale in the same pass; bring the generic knowledge and admin pages to the dedicated-page standard | UXF-043, UXF-081, UXF-089, UXF-042 | L | UXR-017 (UXF-043, UXF-042), UXR-026 (UXF-081, UXF-089) |
| 7 | Lift the dark theme, theme service and shell into the libraries; add a Deal Studio status registry | UXF-082, UXF-079 | S to M | UXR-038, UXR-040 |
| 8 | Decide the brand layer, then wire it or make the preview honest; brand the printable proposal | UXF-045, UXF-080 | M | UXR-028, UXR-039 |

In the backlog, TH-02 is one item, UXR-017 (priority P2 this release), covering UXF-043, UXF-015, UXF-046, UXF-047, UXF-044, UXF-042 and UXF-065. The other rows above are the smaller items that the same consolidation makes cheap.

Three small library additions are needed: a light table style, a choice card, and the reason-confirm dialog moved up from admin. Q-DSY-002 asks whether wc-ui stays a copied folder or becomes a shared package, which decides where the status registry, dark theme and shell live.

## 11. Strengths to keep

| Strength | Id |
|---|---|
| Symphony token layer faithful and documented, every departure justified by measured contrast | UXS-044 |
| Every routed page uses the shared page header | UXS-045 |
| Loading and empty states through wc-skeleton and wc-state | UXS-046 |
| Destructive admin actions ask for a reason in a shared dialog and handle stale versions | UXS-047 |
| Lucide icons throughout | UXS-048 |
| Dark theme derived from Symphony ramps, honest about being beta | UXS-049 |
| Application stylesheets almost never use hex | UXS-050 |
| Every studio screen has one visible heading that names the task (runtime) | UXS-088 |

## 12. What we did not test

- Tablet widths. Only 1440 and 390 px were rendered.
- Forms behind add and edit buttons; their borders, labels and contrast were not measured.
- Per-action confirmation coverage on the local-kit pages.
- Dark mode on 53 of the 73 studio screens (20 were rendered dark).
- Visual hierarchy, density and whitespace as a scored judgement per screen. That sits in the screen-wise assessment.
- Whether a production build changes anything visual. All renders were dev-server builds.
