import { ChangeDetectionStrategy, Component, TemplateRef, computed, inject, input, output, viewChild } from '@angular/core';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { WcEntitlementService, personasFromCapabilities, resolveFieldMode, visibleColumns } from '@wc/core';
import type { BidLine, BidScale } from '@wc/api/lib/domains/bid/bid.models';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { formatMoney } from '@wc/ui/lib/format/format';
import { WcDataTable, WcRowActivation } from '@wc/ui/lib/table/data-table.component';
import type { WcColumn, WcTableFooter } from '@wc/ui/lib/table/table.models';
import { DS_BID_04_POLICY } from '../../policy/DS-BID-04.policy';
import { DS_BID_07_POLICY } from '../../policy/DS-BID-07.policy';
import { LaneId, ageDays, codeFor, laneOf, rowTag, sees, totals } from './workbench.model';

/** Grid columns and the line field each one shows (for the policy's column filter). */
const COLUMN_FIELD: Record<string, string | null> = {
  ref: null, requirement: 'requirement', fit: 'fit', stands: null, with: 'holder', waiting: 'since',
  days: 'costDays', cost: 'cost', partner: 'partnerCost', promise: 'promise',
};

/**
 * DS-BID-07 Grid view with totals in days and money (slice 1b). The prototype's grid (renderGrid): the lane's lines as
 * one table, in the lane's order, with the money columns the policy lets this person see. Above it, days and money by
 * fit for the rows shown, and for commercial only the margin view (DS-BID-07 policy: marginView, COM).
 *
 * Totals never count a hidden or missing value as zero: a priced line with no days, or money this person may not see,
 * is left out and named underneath. Build cost (once) and partner cost (a year) are never added together.
 */
@Component({
  selector: 'ds-workbench-grid',
  imports: [WcDataTable, WcStatusChip, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (showTotals()) {
      <section class="wbg-fit" [attr.aria-label]="'workbench.grid.byFit' | transloco" data-testid="DS-BID-07__totals">
        <h3 class="wbg-eyebrow">{{ 'workbench.grid.byFit' | transloco }}</h3>
        <dl class="wbg-tiles">
          <div class="wbg-tile">
            <dt>{{ 'workbench.grid.priced' | transloco }}</dt>
            @if (t().priced.cost.value !== null) {
              <dd class="wbg-tile__v">{{ money(t().priced.cost.value) }}</dd>
              <dd class="wbg-tile__s">{{ (t().priced.days.lines === 1 ? 'workbench.grid.pricedSubOne' : 'workbench.grid.pricedSub') | transloco: { n: t().priced.days.lines, days: t().priced.days.value ?? 0 } }}</dd>
            } @else {
              <dd class="wbg-tile__v wbg-tile__v--none">{{ t().priced.days.lines ? ('workbench.grid.daysNeeded' | transloco) : ('workbench.grid.nothing' | transloco) }}</dd>
            }
          </div>
          <div class="wbg-tile">
            <dt>{{ 'workbench.grid.dated' | transloco }}</dt>
            @if (t().dated.lines) {
              <dd class="wbg-tile__v">{{ t().dated.earliest ? ('workbench.grid.earliest' | transloco: { release: t().dated.earliest }) : ('workbench.grid.noRelease' | transloco) }}</dd>
              <dd class="wbg-tile__s">{{ 'workbench.grid.datedSub' | transloco: { n: t().dated.withRelease, total: t().dated.lines } }}</dd>
            } @else {
              <dd class="wbg-tile__v wbg-tile__v--none">{{ 'workbench.grid.nothing' | transloco }}</dd>
            }
          </div>
          <div class="wbg-tile">
            <dt>{{ 'workbench.grid.partner' | transloco }}</dt>
            @if (t().partner.value !== null) {
              <dd class="wbg-tile__v">{{ money(t().partner.value) }}</dd>
              <dd class="wbg-tile__s">{{ (t().partner.lines === 1 ? 'workbench.grid.partnerSubOne' : 'workbench.grid.partnerSub') | transloco: { n: t().partner.lines } }}</dd>
            } @else {
              <dd class="wbg-tile__v wbg-tile__v--none">{{ 'workbench.grid.nothing' | transloco }}</dd>
            }
          </div>
          @if (showMargin()) {
            <div class="wbg-tile wbg-tile--margin" data-testid="DS-BID-07__margin">
              <dt>{{ 'workbench.grid.margin' | transloco }}</dt>
              <dd class="wbg-margin">
                <span><b>{{ ourCost() !== null ? money(ourCost()) : ('workbench.grid.nothing' | transloco) }}</b>{{ 'workbench.grid.marginCost' | transloco }}<small class="wbg-sub">{{ 'workbench.grid.marginCostSub' | transloco }}</small></span>
                <span><b class="wbg-none">{{ 'workbench.grid.marginPriceNone' | transloco }}</b>{{ 'workbench.grid.marginPrice' | transloco }}</span>
                <span><b class="wbg-none">{{ 'workbench.grid.marginValueNone' | transloco }}</b>{{ 'workbench.grid.marginValue' | transloco }}</span>
              </dd>
            </div>
          }
        </dl>
      </section>
    }

    <p class="wbg-hint">{{ 'workbench.grid.hint' | transloco: { rate: dayRate() } }}</p>

    <wc-data-table
      [columns]="columns()"
      [rows]="lines()"
      [trackBy]="trackBy"
      [caption]="'workbench.grid.caption' | transloco: { lane: laneName() }"
      [state]="lines().length ? 'ready' : 'empty'"
      [paginate]="false"
      [footer]="footer()"
      [activeId]="activeRef()"
      [noun]="'workbench.grid.noun' | transloco"
      [nounOne]="'workbench.grid.nounOne' | transloco"
      [emptyHeading]="'workbench.list.emptyShort.' + lane() | transloco"
      [emptyBody]="'workbench.grid.emptyBody' | transloco"
      [wrapHeaders]="true"
      (activate)="onActivate($event)"
      (openRow)="open.emit($event)"
      data-testid="DS-BID-07__table"
    />

    @for (n of notes(); track n) {
      <p class="wbg-note" data-testid="DS-BID-07__note">{{ n }}</p>
    }

    <ng-template #reqCell let-l><span class="wbg-req" [title]="l.requirement ?? ''">{{ l.requirement }}</span></ng-template>
    <ng-template #fitCell let-l>
      @if (l.fit) { <b>{{ l.fit }}</b>@if (codeOf(l); as c) {<span class="wbg-code">{{ c }}</span>} } @else { <span class="wbg-none">{{ 'workbench.grid.noFit' | transloco }}</span> }
    </ng-template>
    <ng-template #standsCell let-l><wc-status-chip [label]="tagLabel(l)" [tone]="tagTone(l)" [plain]="true" /></ng-template>
    <ng-template #daysCell let-l>
      @if (l.fit === 'Extend') {
        @if (!sees(l, 'costDays')) { <span class="wbg-none">·</span> }
        @else if (l.costDays != null) { <span class="wbg-num">{{ l.costDays }}</span> }
        @else { <span class="wbg-warn">{{ 'workbench.grid.daysNeeded' | transloco }}</span> }
      }
    </ng-template>
    <ng-template #promiseCell let-l>
      @if (l.fit === 'Roadmap' && sees(l, 'promise')) {
        @if (l.promise) { {{ l.promise.release }}, {{ l.promise.date ?? scale()?.releases?.[l.promise.release] ?? '' }} }
        @else { <span class="wbg-warn">{{ 'workbench.grid.dateNeeded' | transloco }}</span> }
      }
    </ng-template>
  `,
  styleUrl: './workbench-grid.component.scss',
})
export class WorkbenchGrid {
  private readonly i18n = inject(TranslocoService);
  private readonly entitlement = inject(WcEntitlementService);

  readonly lines = input.required<readonly BidLine[]>();
  readonly lane = input.required<LaneId>();
  readonly filtered = input(false);
  readonly scale = input<BidScale | null>(null);
  readonly activeRef = input<string | null>(null);
  readonly today = input.required<string>();
  readonly dayRate = input('');
  readonly open = output<string>();
  readonly activateRow = output<string>();

  private readonly reqCell = viewChild.required<TemplateRef<{ $implicit: BidLine }>>('reqCell');
  private readonly fitCell = viewChild.required<TemplateRef<{ $implicit: BidLine }>>('fitCell');
  private readonly standsCell = viewChild.required<TemplateRef<{ $implicit: BidLine }>>('standsCell');
  private readonly daysCell = viewChild.required<TemplateRef<{ $implicit: BidLine }>>('daysCell');
  private readonly promiseCell = viewChild.required<TemplateRef<{ $implicit: BidLine }>>('promiseCell');

  protected readonly sees = sees;
  private readonly ctx = computed(() => ({ personas: personasFromCapabilities(this.entitlement.granted()) }));
  /** DS-BID-07 policy: the totals and the margin view, by who is looking (no persona test here: the policy decides). */
  protected readonly showTotals = computed(() => resolveFieldMode(DS_BID_07_POLICY, 'daysAndMoneyByFit', this.ctx()) !== 'hidden');
  protected readonly showMargin = computed(() => resolveFieldMode(DS_BID_07_POLICY, 'marginView', this.ctx()) !== 'hidden');
  protected readonly t = computed(() => totals(this.lines(), this.scale()));
  protected readonly laneName = computed(() => this.i18n.translate('workbench.lanes.' + this.lane()) + (this.filtered() ? ` (${this.i18n.translate('workbench.whose.label').toLowerCase()})` : ''));
  /** Builds plus one year of partner cost: what this bid's answers commit us to spend. Null if nothing is known. */
  protected readonly ourCost = computed(() => {
    const a = this.t().priced.cost.value;
    const b = this.t().partner.value;
    return a === null && b === null ? null : (a ?? 0) + (b ?? 0);
  });

  protected readonly columns = computed<WcColumn<BidLine>[]>(() => {
    const l = (k: string) => this.i18n.translate('workbench.grid.col.' + k);
    const all: WcColumn<BidLine>[] = [
      { id: 'ref', header: l('ref'), type: 'identifier', value: (x) => x.ref, priority: 'title', minWidth: 64 },
      { id: 'requirement', header: l('requirement'), type: 'custom', value: (x) => x.requirement ?? '', cell: this.reqCell(), priority: 'key', width: '34%' },
      { id: 'fit', header: l('fit'), type: 'custom', value: (x) => x.fit ?? '', cell: this.fitCell(), priority: 'key', minWidth: 130 },
      { id: 'stands', header: l('stands'), type: 'custom', value: (x) => rowTag(x).key, cell: this.standsCell(), priority: 'status', minWidth: 140 },
      { id: 'with', header: l('with'), type: 'text', value: (x) => (laneOf(x) === 'done' ? this.i18n.translate('workbench.grid.done') : (x.holder?.name ?? '')), priority: 'meta', hidePriority: 3 },
      { id: 'waiting', header: l('waiting'), type: 'number', value: (x) => (laneOf(x) === 'done' ? null : ageDays(x.since, this.today())), decimals: 0, priority: 'meta', hidePriority: 4, minWidth: 80 },
      { id: 'days', header: l('days'), type: 'custom', align: 'end', value: (x) => x.costDays ?? null, sortValue: (x) => x.costDays ?? -1, cell: this.daysCell(), priority: 'meta', minWidth: 90 },
      { id: 'cost', header: l('cost'), type: 'money', value: (x) => (x.fit === 'Extend' && sees(x, 'cost') ? (x.cost ?? null) : null), priority: 'meta', minWidth: 110, whole: true },
      { id: 'partner', header: l('partner'), type: 'money', value: (x) => (x.fit === 'Partner' && sees(x, 'partnerCost') && x.partnerCost ? { amount: x.partnerCost.amount, currency: x.partnerCost.currency } : null), priority: 'meta', hidePriority: 2, minWidth: 110, whole: true },
      { id: 'promise', header: l('promise'), type: 'custom', value: (x) => x.promise?.release ?? '', cell: this.promiseCell(), priority: 'meta', hidePriority: 1, minWidth: 120 },
    ] as WcColumn<BidLine>[];
    return visibleColumns(DS_BID_04_POLICY, this.ctx(), all, (c) => COLUMN_FIELD[c.id] ?? null);
  });

  /** The totals row: days, build cost and partner cost over the rows shown, only what is known and visible. */
  protected readonly footer = computed<WcTableFooter | null>(() => {
    const t = this.t();
    if (!this.lines().length || !this.showTotals()) return null;
    const n = this.lines().length;
    const values: Record<string, unknown> = {};
    if (t.priced.days.value !== null) values['days'] = t.priced.days.value;
    if (t.priced.cost.value !== null) values['cost'] = t.priced.cost.value / 100;
    if (t.partner.value !== null) values['partner'] = t.partner.value / 100;
    return {
      label: n === 1 ? this.i18n.translate('workbench.grid.footerOne') : this.i18n.translate('workbench.grid.footer', { n }),
      values,
      wholeColumns: ['cost', 'partner'],
    };
  });

  /** What the totals leave out, and why. Missing is never shown as zero. */
  protected readonly notes = computed(() => {
    const t = this.t();
    const out: string[] = [];
    const tr = (k: string, p?: Record<string, unknown>) => this.i18n.translate('workbench.grid.' + k, p);
    if (t.priced.days.missing === 1) out.push(tr('missingDaysOne'));
    else if (t.priced.days.missing > 1) out.push(tr('missingDays', { n: t.priced.days.missing }));
    if (t.partner.missing) out.push(tr(t.partner.missing === 1 ? 'missingPartnerOne' : 'missingPartner', { n: t.partner.missing }));
    const hidden = t.priced.days.hidden + t.partner.hidden;
    if (hidden) out.push(tr(hidden === 1 ? 'hiddenNoteOne' : 'hiddenNote', { n: hidden }));
    return out;
  });

  protected readonly trackBy = (l: BidLine) => l.ref;

  protected codeOf(l: BidLine): string {
    return codeFor(this.scale(), l.fit)?.code ?? l.bankCode ?? '';
  }

  protected tagLabel(l: BidLine): string {
    const t = rowTag(l);
    return this.i18n.translate('workbench.' + t.key, t.params);
  }

  protected tagTone(l: BidLine) {
    return rowTag(l).tone;
  }

  protected money(pence: number | null): string {
    const cur = this.t().currency ?? this.scale()?.dayRate?.currency ?? undefined;
    return pence === null ? '' : formatMoney(pence / 100, { currency: cur, variant: 'whole' });
  }

  protected onActivate(e: WcRowActivation): void {
    this.activateRow.emit(e.id);
  }
}
