/**
 * The unit-test builder only discovers specs under this project's root, so the shared libraries' specs are
 * registered here (the WealthConnect pattern). `npm run test:ins` therefore runs the library specs too. Add a line when a library gains a spec file; remove it when the
 * spec goes. A spec module must be imported from exactly ONE spec file.
 *
 * eMACH PMS, 6 Oct 2026: re-created after the UK layer was removed. eMACH Insights, 25 Nov 2026: copied from the PMS UI
 * without the pms-desk mock spec (the domain was removed); see docs/dev/SCAFFOLD_NOTES.md for any spec dropped.
 */
import '../../wc-api/src/lib/domains/reference-data/reference-data.spec';
import '../../wc-api/src/lib/mock/mock-engine.spec';
import '../../wc-api/src/lib/mock/mock-router.spec';
import '../../wc-api/src/lib/mock/mock-store.spec';
import '../../wc-core/src/lib/entitlement/entitlement.spec';
import '../../wc-core/src/lib/format/format.spec';
import '../../wc-core/src/lib/format/market-format-cr.spec';
import '../../wc-core/src/lib/http/auth.spec';
import '../../wc-core/src/lib/http/interceptors.spec';
import '../../wc-core/src/lib/i18n/i18n.spec';
import '../../wc-core/src/lib/market/market.spec';
import '../../wc-core/src/lib/state/list-prefix.spec';
import '../../wc-core/src/lib/state/list-query.spec';
import '../../wc-core/src/lib/state/region.spec';
import '../../wc-core/src/lib/state/route-params.spec';
import '../../wc-ui/src/lib/core/icon.component.spec';
import '../../wc-ui/src/lib/core/status.spec';
import '../../wc-ui/src/lib/data/audit-history.spec';
import '../../wc-ui/src/lib/domain/chart-card.spec';
import '../../wc-ui/src/lib/domain/domain.spec';
import '../../wc-ui/src/lib/domain/pms-cards-cr.spec';
import '../../wc-ui/src/lib/domain/pms-tiles-cr.spec';
import '../../wc-ui/src/lib/domain/record-header.spec';
import '../../wc-ui/src/lib/domain/decision-panel-wave6a.spec';
import '../../wc-ui/src/lib/domain/small-charts.spec';
import '../../wc-ui/src/lib/feedback/completion.spec';
import '../../wc-ui/src/lib/feedback/toast-queue.spec';
import '../../wc-ui/src/lib/form-layout/form-layout.spec';
import '../../wc-ui/src/lib/format/format.spec';
import '../../wc-ui/src/lib/format/market.spec';
import '../../wc-ui/src/lib/format/parse.spec';
import '../../wc-ui/src/lib/format/uk-identifiers.spec';
import '../../wc-ui/src/lib/forms/forms.spec';
import '../../wc-ui/src/lib/forms/time-input.spec';
import '../../wc-ui/src/lib/layout/linked-view.spec';
import '../../wc-ui/src/lib/layout/section-header.spec';
import '../../wc-ui/src/lib/overlays/routed-panel.spec';
import '../../wc-ui/src/lib/shell/nav-utils.spec';
import '../../wc-ui/src/lib/table/data-table-cr.spec';
import '../../wc-ui/src/lib/table/data-table.spec';
import '../../wc-ui/src/lib/table/export-menu.spec';
import '../../wc-ui/src/lib/table/table.models.spec';
// Step 5 (7 Oct 2026): frame and library — area counts, drawer width, segmented limit, groups, next action, decision panel.
import '../../wc-ui/src/lib/shell/shell-step5.spec';
import '../../wc-ui/src/lib/table/data-table-step5.spec';
import '../../wc-ui/src/lib/domain/decision-panel.spec';
// Step 6 merge B (7 Oct 2026): decision panel pinning and states, data table re-render / align / whole money, queue strip, drawer 600.
import '../../wc-ui/src/lib/table/data-table-merge-b.spec';
// Fix wave 3 (15 Oct 2026): headers wrap before a column is dropped; fitDetail; the dropped ids on the host.
import '../../wc-ui/src/lib/table/data-table-wave3.spec';
import '../../wc-ui/src/lib/domain/merge-b.spec';
// Fix wave 4 (16 Oct 2026, D-014): loading states ported from WealthConnect - indicator timing, skeleton delay, toolbar count, slow mode.
import '../../wc-ui/src/lib/feedback/indicator-timing.spec';
import '../../wc-api/src/lib/mock/mock-latency.spec';
// Fix wave 4 task B: a table without row detail folds its dropped columns under the identity cell.
import '../../wc-ui/src/lib/table/data-table-wave4.spec';
import '../../wc-ui/src/lib/table/data-table-wave6b.spec';
// Wave 11 (28 Oct 2026): accessibility - table aria-sort / aria-expanded / scroll region / phone cards aria-current, side-panel body region, dialog role / name / focus; document titles.
import '../../wc-ui/src/lib/a11y-wave11.spec';
import '../../wc-core/src/lib/title/title.spec';
