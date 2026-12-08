import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { WcMenuItem } from '../../core/types';
import { WcDecision, WcDecisionCheck, WcDecisionPanel } from '../../domain/decision-panel.component';
import { WcQueueStrip, WcQueueStripItem } from '../../domain/queue-strip.component';
import { WcSegmented } from '../../forms/segmented.component';
import { WcDataTable } from '../../table/data-table.component';
import { WcColumn, WcRowGroup } from '../../table/table.models';
import { GALLERY_STYLES } from '../gallery.styles';

interface GBlock {
  id: string;
  block: string;
  strategy: string;
  filled: string;
  status: string;
  group: 'needs' | 'exec' | 'alloc';
  next: string | null;
}

const GROUPS: Record<GBlock['group'], WcRowGroup> = {
  needs: { id: 'needs', label: 'Needs action', count: 2, tone: 'warning' },
  exec: { id: 'exec', label: 'Executing', count: 2 },
  alloc: { id: 'alloc', label: 'Awaiting allocation', count: 1 },
};

/**
 * Gallery: the PMS work-list and checker patterns (step 5, 7 Oct 2026) — grouped rows with counts, the next-action
 * column (first actionable row primary, N5 / ruling 4), the constant-column rule (N7 / ruling 8), the checker decision
 * panel in both placements (N6 / ruling 9) and the segmented limit. Neutral sample data.
 */
@Component({
  selector: 'wc-gallery-checker',
  imports: [WcDataTable, WcDecisionPanel, WcQueueStrip, WcSegmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="g-section" id="checker">
      <div class="g-head">
        <span class="g-kicker">PMS · Work lists and checker decisions</span>
        <h2 class="g-h2">Grouped list with the next action</h2>
        <p class="g-lead">
          Rows arrive ordered by group; each group has a heading with its count. The row's next step is a visible button
          worded for its state, primary only on the first row the person can act on. "Bharat Growth Equity" is the same on
          every row and the status repeats its group, so both columns are hidden and the header says it once.
        </p>
      </div>
      <p class="g-label">Bharat Growth Equity · 5 open blocks</p>
      <wc-data-table [columns]="columns" [rows]="rows" [trackBy]="trackBy" caption="Open blocks" [groupBy]="groupBy" [inlineAction]="next" inlineActionStyle="next-action" [hideConstantColumns]="true" [paginate]="false" />

      <div class="g-head">
        <h2 class="g-h2">Checker decision panel — side</h2>
        <p class="g-lead">Sticky right column; the evidence scrolls, the attestation and buttons stay pinned. Approve waits for the tick.</p>
      </div>
      <div class="g-grid-side">
        <p class="g-lead">The corrective's trades sit here, at full width minus the panel.</p>
        <wc-decision-panel title="Your check" [maker]="maker" [makerNote]="note" [releases]="releases" [checks]="checks" [attestation]="attest" approveLabel="Authorise" (approve)="last.set($event)" />
      </div>
      @if (last(); as d) {
        <p class="g-label">Decided with {{ d.attestationId }} {{ d.attestationVersion }}</p>
      }

      <div class="g-head">
        <h2 class="g-h2">Checker decision panel — bar, and a failed check</h2>
        <p class="g-lead">
          The bar starts collapsed to one row — title, check summary, the attestation on one line (in full on hover or
          focus) and the two buttons — so the evidence above is never covered (N6 amended 7 Oct). Show details opens it.
        </p>
      </div>
      <wc-decision-panel placement="bar" title="Your check" [maker]="maker" [releases]="releases" [checks]="failed" [attestation]="attest" approveLabel="Approve" />

      <div class="g-head">
        <h2 class="g-h2">Checker decision panel — check states, an acknowledgement, the reason in the panel</h2>
        <p class="g-lead">
          A warning does not hold the decision; a check not run does, and never reads as passed; not applicable is listed
          but not counted. An acknowledgement has no Return; the screen's own reason is printed under the buttons. Merge B.
        </p>
      </div>
      <div class="g-grid-side">
        <wc-decision-panel title="Your acknowledgement" releasesTitle="What happens when you acknowledge" [releases]="releases" [checks]="states" [attestation]="attest" approveLabel="Acknowledge" [allowReturn]="false" />
        <wc-decision-panel title="Your check" [checks]="checks" [attestation]="attest" approveLabel="Confirm plan" blockedReason="Decide every lot to continue (3 left)." [returnInPanel]="true" />
      </div>

      <div class="g-head">
        <h2 class="g-h2">Compact queue strip</h2>
        <p class="g-lead">Every queue as one 56 px row: name and qualifier, the count, a red edge for overdue and amber for due soon.</p>
      </div>
      <wc-queue-strip [items]="queues" label="Your queues" />

      <div class="g-head">
        <h2 class="g-h2">Segmented control above five options</h2>
        <p class="g-lead">Six windows is not a segmented choice: the control renders a select (and warns in development).</p>
      </div>
      <wc-segmented label="Window" [options]="windows" [(value)]="window" />
    </section>
  `,
  styles: [GALLERY_STYLES, `.g-grid-side { display: grid; grid-template-columns: minmax(0, 1fr) minmax(300px, 400px); gap: 24px; align-items: start; }`],
})
export class WcGalleryChecker {
  readonly columns: WcColumn<GBlock>[] = [
    { id: 'block', header: 'Block', type: 'text', value: (r) => r.block, priority: 'title', hideable: false },
    { id: 'strategy', header: 'Strategy', type: 'text', value: (r) => r.strategy },
    { id: 'filled', header: 'Filled', type: 'text', value: (r) => r.filled, priority: 'key' },
    { id: 'status', header: 'Status', type: 'status', value: (r) => r.status, priority: 'status' },
  ];
  readonly rows: GBlock[] = [
    { id: '1', block: 'Sell Infosys', strategy: 'Bharat Growth Equity', filled: '748 of 748 · 100%', status: 'Needs action', group: 'needs', next: 'Sign off' },
    { id: '2', block: 'Buy Kaynes Technology', strategy: 'Bharat Growth Equity', filled: 'No fills yet', status: 'Needs action', group: 'needs', next: 'Acknowledge' },
    { id: '3', block: 'Buy HDFC Bank', strategy: 'Bharat Growth Equity', filled: '911 of 1,381 · 66%', status: 'Executing', group: 'exec', next: null },
    { id: '4', block: 'Buy Coal India', strategy: 'Bharat Growth Equity', filled: '0 of 3,000', status: 'Executing', group: 'exec', next: null },
    { id: '5', block: 'Buy ICICI Bank', strategy: 'Bharat Growth Equity', filled: '2,450 of 2,450 · 100%', status: 'Awaiting allocation', group: 'alloc', next: 'Allocate' },
  ];
  readonly trackBy = (r: GBlock) => r.id;
  readonly groupBy = (r: GBlock) => GROUPS[r.group];
  readonly next = (r: GBlock): WcMenuItem | null => (r.next ? { id: 'next', label: r.next } : null);

  readonly maker = { name: 'Ananya Rao', role: 'Portfolio Manager', at: '2026-10-06T09:20:00+05:30' };
  readonly note = 'Two names are outside band after the rally; restoring the whole account to its model.';
  readonly releases = 'Authorising sends 10 orders to the order book: 3 sells ₹36,00,000.00 and 7 buys ₹21,00,000.00.';
  readonly checks: WcDecisionCheck[] = [
    { label: 'Valuation', passed: true, detail: 'Computed on values as at 5 Oct 2026, signed off 07:10' },
    { label: 'Tax preview', passed: true, detail: 'Capital gains previewed by the maker at 09:14' },
    { label: 'Buffer', passed: true, detail: 'Cash after ₹84,00,000.00 stays above the ₹60,00,000.00 buffer' },
  ];
  readonly failed: WcDecisionCheck[] = [...this.checks.slice(0, 2), { label: 'Limits', passed: false, detail: 'Single-security limit 8.00% would be exceeded' }];
  readonly attest = { id: 'ATT-RB-CHK', version: 'v1', text: 'I have checked this corrective — its trades, the capital-gains preview and the minimum-cash buffer — and I authorise it.' };
  readonly states: WcDecisionCheck[] = [
    { label: 'Projected holding', state: 'pass', detail: '4.20% against the 5.00% threshold' },
    { label: 'Client consent', state: 'warning', detail: 'Not yet captured; the RM is asking today' },
    { label: 'Fair value', state: 'not-run' },
    { label: 'Ramp-up tranche', state: 'not-applicable' },
  ];
  readonly queues: WcQueueStripItem[] = [
    { id: 'approvals', label: 'Approvals', qualifier: '1 due in 5 days', count: 4, tone: 'warning', link: '.' },
    { id: 'breaches', label: 'Breaches', qualifier: '1 overdue', count: 2, tone: 'error', link: '.' },
    { id: 'correctives', label: 'Correctives', count: 3, link: '.' },
    { id: 'blocks', label: 'Blocks', count: 5, link: '.' },
  ];
  readonly last = signal<WcDecision | null>(null);

  readonly windows = ['1 month', '3 months', '6 months', '1 year', '3 years', 'Since inception'].map((label, i) => ({ value: `w${i}`, label }));
  window = 'w3';
}
