# DSY: design system and consistency

Workstream DSY. Static analysis only, on the baseline working tree. No builds, no runtime, no browser. Every count below comes from read-only greps and small `python -I` scripts over `app/ui/projects`. Spec files were excluded from counts.

## What we compared against

- **Symphony**, as captured in the Wealth Knowledge Garden (`KB/product/design_system/`): Lato, Forest Green header, Aurum for interaction, Slate neutrals, Lucide icons, 38 px controls, 8 px control radius, 14 px body. The overview puts it simply: "Forest Green is structure and identity, Aurum is interaction" (`_overview.md:35-37`).
- **Deal Studio's own requirement**: `design/02_architecture.md:22`. "The studio uses Symphony (Lato, Forest Green header, Aurum for actions, Slate neutrals, Lucide icons). Symphony has no dark theme, so the dark theme is derived from its ramps. The prospect's room keeps Symphony's structure with a declared brand layer."
- **The house library itself**, `wc-ui`, which states its own rules in comments (status chip ST-01 and ST-02, field border D10, and so on).

## The wc-ui inventory

wc-ui is a copied folder, not a package (`app/ui/docs/handover/02_WORKSPACE_AND_LIBRARIES.md:3`). It came from the reporting UI, which came from the PMS UI and WealthConnect. It holds about 130 selectors in these groups:

| Group | Main components |
|---|---|
| Actions | `wcButton`, `wcIconButton`, `wcLink`, `wc-menu`, `wc-split-button`, `wc-button-group` |
| Forms | `wc-field` + `wcInput`, `wc-select`, `wc-multi-select`, `wc-autocomplete`, `wc-date-input`, `wc-date-range-input`, `wc-time-input`, `wc-checkbox`, `wc-radio-group`, `wc-toggle`, `wc-segmented`, `wc-chip-select`, `wc-file-upload`, `wc-search-field`, `wc-error-summary`, numeric and currency inputs, UK inputs (leftover) |
| Data | `wc-card`, `wc-status-chip`, `wc-chip`, `wc-badge`, `wc-kpi-tile`, `wc-money`, `wc-description-list`, `wc-timeline`, `wc-audit-history`, `wc-avatar`, `wc-as-at`, `wc-severity` |
| Feedback | `wc-banner`, `wc-state`, `wc-skeleton`, `wc-spinner`, `wc-progress-bar`, `wc-completion`, toast service and host |
| Navigation | `wc-tabs`, `wc-stepper`, `wc-breadcrumbs`, `wc-pagination`, `wc-section-rail` |
| Overlays | `wc-dialog`, `wc-confirm-dialog`, `wc-side-panel`, popover, tooltip, routed panel |
| Shell | `wc-app-shell`, `wc-app-header`, `wc-side-nav`, `wc-nav-drawer`, `wc-bottom-nav`, `wc-page-header`, `wc-right-panel`, `wc-help-panel`, `wc-user-menu`, `wc-notification-centre`, `wc-command-palette`, `wc-error-page`, `wc-skip-link` |
| Tables | `wc-data-table`, toolbar, filter panel, column chooser, saved views, bulk action bar, export menu |
| Domain | `wc-chart-card` (Highcharts), `wc-decision-panel`, `wc-record-header`, `wc-queue-*`, `wc-grounding`, sparkline, bullet bar (several are PMS leftovers) |

Tokens sit in three layers in `wc-ui/src/styles/`:

1. `_primitives.scss`: the Symphony palette byte for byte (Forest, Aurum, Slate, four status ramps, eleven data-viz swatches).
2. `_usage.scss`: Symphony usage tokens with their Symphony codes, plus `--wc-*` additions for spacing (4 px scale), radius (4, 8, 12, 20, 40, pill), elevation, motion, z-index, icon sizes, density, breakpoints, touch targets and field sizes. `--wc-field-height: 38px`, `--wc-radius-control: 8px`.
3. `_typography.scss`: Lato self-hosted, the scale as font shorthands (`--wc-type-h1` 26/34 down to `--wc-type-body-xs` 10/14), body 14/22.

`_theme.scss` bridges Angular Material and pins every Material role to a token.

Departures from Symphony are deliberate and documented in place: button hover Aurum 800 instead of 600, links and selected tab Aurum 800 instead of 700, placeholder Slate 600, and the input border, where Symphony says Aurum at rest and Slate on focus but wc-ui uses Slate 500 at rest (3.36:1) and Aurum on focus (decision D10). Each one quotes the contrast ratio it fixes. That is a strength worth keeping (S-DSY-001).

**Fit with Symphony at the foundation level: good.** Lato, Lucide, 38 px fields, 8 px radius, 14 px body, Forest header gradient and Aurum actions are all there.

## How the apps use it

### Two generations of screens

The clearest result: the studio has two kinds of screen.

- **House screens** (21 of 69 studio screen ids): admin core (ADM-01, 02, 03, 11), bid setup (BID-01 to 03), the workbench (BID-04, 05, 07), submission (BID-11), library (KNW-06, 07, 13), meetings (MTG-01 to 04) and room access (SEL-01). They compose `wc-field`, `wc-status-chip`, `wc-state`, the toast service and the shared confirm dialogs.
- **Local-kit screens** (48 ids). They load one of three page-level style kits:
  - `pursuit/pursuit.scss` (ps-), shared by 21 page components across pursuit, bid-workbench, knowledge and enablement.
  - `commercial/commercial.scss` (cm-), for the deal desk and sandbox pages.
  - `engagement/_engagement-shared.scss` (eng-), loaded globally from `studio/src/styles.scss:8`, for My day, prospect intelligence, pipeline and win and loss.

Some of those 48 (STU-01 to 03, SEL-04 to 06) mix: ps- controls with the toast service.

The kits re-implement inputs, selects, textareas, chips, pills, cards, metric tiles, buttons, notices and empty states. Counts across templates:

| Pattern | wc-ui uses | Local uses |
|---|---|---|
| Text, select and textarea controls | 103 `wc-field` | 192 (124 ps-input, 27 ps-select, 22 ps-textarea, 19 cm-control) |
| Status pills | 59 `wc-status-chip` | 76 ps-pill and cm-pill |
| Cards | 0 `wc-card` | 138 studio, 34 room |
| KPI tiles | 0 `wc-kpi-tile` | 38 (ps-metric, cm-stat, wb-stat, wbg-tile) |
| Choice chips | 0 `wc-chip`, 0 `wc-chip-select` | 18 (ps-chip, lb-chip, dr-chip) |
| Tables | 7 `wc-data-table` | 11 raw tables |
| Transient feedback | toast in 24 studio and 8 room files | inline notice on 40 screen ids |
| Empty states | 96 `wc-state` | 24 local empty blocks |

This is F-DSY-001. The kits are well behaved in one way: they use colour tokens, not hex. But they make their own choices on top of the tokens, and several of those choices undo shared decisions:

- **Field borders** use `--color-divider` (Slate 100), 1.25:1 on white. wc-ui moved the field border to Slate 500 for 3.36:1 for exactly this reason (F-DSY-002). The room's `dr-input` does the same and is defined three times.
- **Primary buttons and selected chips are Forest 900** in cm-, eng- and ps- (F-DSY-003). Symphony keeps Forest for structure. The deal desk can show an Aurum primary and a Forest primary on one screen.
- **Success feedback** is a ps-notice paragraph with no live region, and at least 28 messages are English literals outside Transloco (F-DSY-004). The commercial pages use a third variant, cm-note with role="status".
- **Type** is sized by hand: 127 literal font sizes, about 45 distinct values, 62 under 12 px, 87 of them in the engagement kit (F-DSY-008).

### Patterns that are consistent

- **Page headers.** 54 of 55 studio page components and 14 of 16 room page components use `wc-page-header`. Login and invite are the only exceptions and that is reasonable (S-DSY-002).
- **Loading and empty.** `wc-state` and `wc-skeleton` are widely used (S-DSY-003).
- **Confirmation.** Admin reject, revoke and remove use a shared danger dialog with a required reason and handle stale versions (S-DSY-004). The `note()` helper that opens it is copied in three admin files and the dialog itself lives in admin, not the library. We did not find a confirm step on the local-kit pages that change state (for example sandbox lifetime, kit assembly). That is worth a look by the interaction workstream. We only checked the pattern, not each action.
- **Icons.** Lucide everywhere through `wc-icon`. Only one arrow glyph and two inline SVGs (S-DSY-005).
- **Colour literals.** Outside the two theme files and the boot frames, the app stylesheets hold almost no hex (S-DSY-007).

### Status semantics

`wc-status-chip` maps a label to a tone through a controlled vocabulary, but the vocabulary is WealthConnect and PMS (AML, MLRO, e-signed, settled). Deal Studio labels are translated keys, so the lookup cannot match. Each feature writes its own tone function instead: we counted 21 local tone functions or maps, with `modeTone` copied three times. The local pills carry no icon, against the chip's own colour, icon and text rule. This is F-DSY-005. Low severity today, but it is the kind of drift that grows.

### Deal room

The room is in better shape than the studio. Its pages use `wc-page-header`, `wc-state`, `wc-skeleton`, the toast service and `wcButton`. Its own styles sit in `room.scss` and per-page files (about 1,070 lines) and stay on tokens. `room-tokens.scss` adds a fit ramp and meter tokens with light and dark values and a clear note on how the ramp was validated. That is good practice.

Two things stand out:

- **The brand layer is not wired** (F-DSY-006). The brand page sets `--dr-brand-primary` and `--dr-brand-accent` on the root, but no style anywhere reads them, and they are only set when the brand page loads. The preview paints white text on any chosen accent with no contrast check. The default accent #BF9659 is 2.72:1 with white. The architecture says the room keeps Symphony structure "with a declared brand layer", and UJ-C08 promises "Their brand carries into the room and the sandbox". Today the preview shows something the room never does. We raised the scope question as Q-DSY-001.
- **Local controls.** `dr-input` (three copies), `dr-choice` hosting cards (no pressed state exposed), `dr-chip` and native range and colour inputs. The range and colour inputs have no wc-ui equivalent, so they are fair. The rest should come from the library.

### Client-facing exports

The printable proposal from DS-DSK-02 is a string template with system-ui, #111 and English literals in title case, with a long dash in the heading (F-DSY-007). It is the one artefact that leaves the building, and it is the least on-brand thing in the codebase.

## Dark mode

- Both apps offer System, Light and Dark (beta) from the user menu. Light is the default "until every screen has passed AA in dark" (`studio/src/app/core/theme/theme.ts:4-9`). Choosing a theme reloads the page so charts redraw.
- The dark set is defined at app level in `theme-dark.scss` because wc-ui has none. It inverts the Slate ramp above Slate 0, keeps Aurum fills, darkens tints and lightens text-wearing status colours. Material surfaces are re-pinned. Highcharts reads the tokens when drawn.
- The two `theme-dark.scss` files are **byte-identical**, and `theme.ts` differs only in its storage key (`ds.theme.v1`, `dr.theme.v1`). The shell layout (263 lines) is also a copy. This is F-DSY-009.
- `wc-ui/src/styles/_base.scss:10` still says `color-scheme: light; light only in this release`. The dark set overrides it with `color-scheme: dark`, so it works, but the comment is stale.
- The boot frame fallbacks in both `styles.scss` files disagree with the tokens (#f6f7f8 against Slate 50 #EEF0F1, #1d4a33 against Forest 700 #21552F, 24 px against a 20 px space-5, 16 px against a 12 px card radius). They only show if the token sheet fails to load, so the risk is small.
- **Dark-mode risk from the local kits.** The kits use tokens, so they follow the dark set. But anything pinned to `--color-slate-0` as a surface would stay white, and Forest fills (cm-button--primary, ps-chip--active) are not remapped by the dark set, so Forest 900 sits on a dark Slate card. We did not render this. It needs the runtime workstream to check in dark.
- The handover doc names the storage key `ins.theme.v1` (`docs/handover/01_ARCHITECTURE.md:154`). That doc was written for Insights (F-DSY-010).

## Token usage counts

Counted as `var(--token)` references in non-spec scss, html and ts. The wc-ui layer includes its own primitive definitions in the primitive count.

| Scope | Token refs | Distinct tokens | --color-* | --wc-* | Primitive refs (Forest, Aurum, Slate, status ramps) |
|---|---|---|---|---|---|
| studio | 1,787 | 122 | 700 | 1,012 | 177 |
| deal-room | 634 | 83 | 199 | 417 (+17 --dr-*) | 69 |
| wc-ui | 2,753 | 261 | 1,122 | 1,582 | 538 |

Type tokens in app stylesheets: 313 uses (body-s 102, body-m 68, body-m-bold 61, sh2 19, body-s-bold 17, body-xs 11, sh1 10, body-l 7, h3 6, h2 4, label 3, kpi 3, h1 2). Literal font-size: 127.

Literal values in app stylesheets (excluding 1 px): 810 px values. Hex outside theme and boot files: about 6. Literal border radii: 2, 3, 4, 5, 6, 10, 12, 99 and 999 px alongside the radius tokens. Control heights: 30, 32, 34, 36, 40, 42 px alongside 38 px. `cm-control` and `eng-search` are 40 px against the 38 px rule.

The primitive references in the apps are not wrong in themselves, since Symphony allows primitives where no usage token fits. But many are Forest 900 fills used as accents, which is the F-DSY-003 issue.

## Why this happened

The root cause is shared by most findings. Deal Studio has no component usage contract of its own and no automated guard. The handover and UX docs are still the Insights ones (`SCAFFOLD_NOTES.md:18-19` says so), and the lint step is ESLint only. When screens were built fast, the path of least resistance was a page kit. That is F-DSY-010, and it is the cheapest fix with the widest effect: a one-page component map and a stylelint rule set.

## What we recommend, in order

1. **Write the component map and add style lint** (F-DSY-010). Small effort, stops new drift.
2. **Swap local control borders to the field tokens now** (F-DSY-002). A token swap; fixes an AA failure across 48 studio ids and three room pages.
3. **Move all transient feedback to the toast service with translated keys** (F-DSY-004).
4. **Replace cm-button, eng-button and ps-chip with wcButton and wc-chip-select** (F-DSY-003).
5. **Retire the three kits console by console** (F-DSY-001), with the type scale (F-DSY-008) done in the same pass.
6. **Decide the room brand layer** (Q-DSY-001) and wire it, or make the preview honest (F-DSY-006).
7. **Lift the dark theme, theme service and shell into the libraries** (F-DSY-009) and add a Deal Studio status registry (F-DSY-005).
8. **Brand the exported proposal** (F-DSY-007).

None of these is new product capability. All are consolidation onto what wc-ui already offers, apart from three small library additions: a light `.wc-table` style, a choice card, and a reason-confirm dialog moved up from admin.

## What we did not check

- Rendered appearance, light or dark, at any width. Static analysis only.
- Per-action confirmation coverage on the local-kit pages.
- Accessibility beyond the contrast of control borders and the missing live region. A11Y owns the rest.
- The Spring Boot API. Not relevant to this workstream.
