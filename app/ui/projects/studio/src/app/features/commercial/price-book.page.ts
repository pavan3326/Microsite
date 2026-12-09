import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommercialApi, PriceBookRecord } from '@wc/api/lib/domains/commercial/commercial.api';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialProblemText } from './commercial-context';

/** DS-DSK-01 — Price book, pricing models, and discount limits per product line (CMO work, COM read, BUH review). */
@Component({
  selector: 'ds-price-book',
  imports: [FormsModule, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../pursuit/pursuit.scss'],
  template: `
    <div class="ps-page">
      <wc-page-header
        title="Price book &amp; discount limits"
        description="Maintain product-line rate cards, tier multipliers, and discount guardrails. Proposal Builder calculates pricing directly from the active book." />

      @if (state() === 'loading') {
        <wc-skeleton preset="list" [rows]="5" />
      } @else if (state() === 'error') {
        <wc-state variant="error" heading="Could not load price books" [body]="error()" />
      } @else {
        <div class="ps-grid-2">
          <section class="ps-card">
            <h2 class="ps-h2">Product-line rate cards ({{ items().length }})</h2>
            <div class="ps-list">
              @for (b of items(); track b.id) {
                <button type="button" class="ps-item ps-item--btn" [class.ps-item--active]="b.id === selectedId()" (click)="select(b)">
                  <div class="ps-row">
                    <strong>{{ b.productLine }}</strong>
                    <span class="ps-pill" [class.ps-pill--pass]="b.limitsStatus === 'approved'" [class.ps-pill--warn]="b.limitsStatus !== 'approved'">
                      {{ b.limitsStatus === 'approved' ? 'Approved' : 'Pending BUH approval' }}
                    </span>
                  </div>
                  <div class="ps-small">{{ b.pricingModel }} · Base {{ money(b.basePlatformAnnual, b.currency) }}/yr · Optional {{ money(b.optionalFeatureAnnual, b.currency) }}/yr</div>
                </button>
              }
            </div>
          </section>

          @if (current(); as b) {
            <section class="ps-card">
              <div class="ps-row">
                <div>
                  <h2 class="ps-h2">{{ b.productLine }} ({{ b.id }})</h2>
                  <p class="ps-small">Updated by {{ b.updatedBy }} · v{{ b.version }}</p>
                </div>
                <span class="ps-pill" [class.ps-pill--pass]="b.limitsStatus === 'approved'" [class.ps-pill--warn]="b.limitsStatus !== 'approved'">
                  {{ b.limitsStatus }}
                </span>
              </div>

              <div class="ps-form-grid">
                <label class="ps-field ps-field--full">
                  <span class="ps-eyebrow">Pricing model</span>
                  <input class="ps-input" type="text" [disabled]="!b.access.edit" [ngModel]="pricingModel()" (ngModelChange)="pricingModel.set($event)" />
                </label>
                <label class="ps-field">
                  <span class="ps-eyebrow">Base platform annual ({{ b.currency }})</span>
                  <input class="ps-input" type="number" [disabled]="!b.access.edit" [ngModel]="basePlatform()" (ngModelChange)="basePlatform.set(+$event)" />
                </label>
                <label class="ps-field">
                  <span class="ps-eyebrow">Optional feature annual ({{ b.currency }})</span>
                  <input class="ps-input" type="number" [disabled]="!b.access.edit" [ngModel]="optionalFeature()" (ngModelChange)="optionalFeature.set(+$event)" />
                </label>
                <label class="ps-field">
                  <span class="ps-eyebrow">Standard discount limit (%)</span>
                  <input class="ps-input" type="number" [disabled]="!b.access.edit" [ngModel]="stdLimit()" (ngModelChange)="stdLimit.set(+$event)" />
                </label>
                <label class="ps-field">
                  <span class="ps-eyebrow">BU head limit (%)</span>
                  <input class="ps-input" type="number" [disabled]="!b.access.edit" [ngModel]="buLimit()" (ngModelChange)="buLimit.set(+$event)" />
                </label>
                <label class="ps-field">
                  <span class="ps-eyebrow">Executive ceiling (%)</span>
                  <input class="ps-input" type="number" [disabled]="!b.access.edit" [ngModel]="execLimit()" (ngModelChange)="execLimit.set(+$event)" />
                </label>
                <label class="ps-field">
                  <span class="ps-eyebrow">Margin floor (%)</span>
                  <input class="ps-input" type="number" [disabled]="!b.access.edit" [ngModel]="marginFloor()" (ngModelChange)="marginFloor.set(+$event)" />
                </label>
              </div>

              <h3 class="ps-h3">Volume tiers</h3>
              <div class="ps-list">
                @for (t of b.tiers; track t.tier) {
                  <div class="ps-item">
                    <div class="ps-row">
                      <strong>{{ t.tier }}</strong>
                      <span class="ps-pill">{{ t.multiplier }}×</span>
                    </div>
                  </div>
                }
              </div>

              @if (b.access.edit) {
                <div class="ps-actions">
                  <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="save()">Save price book</button>
                </div>
              }

              @if (b.access.approveLimits) {
                <div class="ps-list">
                  <label class="ps-field">
                    <span class="ps-eyebrow">BU head approval note</span>
                    <input class="ps-input" type="text" placeholder="e.g. Approved for Q1 FY27 UK Wealth" [ngModel]="approvalNote()" (ngModelChange)="approvalNote.set($event)" />
                  </label>
                  <div class="ps-actions">
                    <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="approveLimits()">Approve discount limits</button>
                  </div>
                </div>
              }

              @if (notice()) { <p class="ps-notice">{{ notice() }}</p> }
              @if (actionError()) { <p class="ps-error">{{ actionError() }}</p> }
            </section>
          }
        </div>
      }
    </div>
  `,
})
export class PriceBookPage {
  private readonly api = inject(CommercialApi);

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly actionError = signal('');
  protected readonly notice = signal('');
  protected readonly busy = signal(false);
  protected readonly items = signal<readonly PriceBookRecord[]>([]);
  protected readonly selectedId = signal('');
  protected readonly pricingModel = signal('');
  protected readonly basePlatform = signal(180000);
  protected readonly optionalFeature = signal(18000);
  protected readonly stdLimit = signal(5);
  protected readonly buLimit = signal(12);
  protected readonly execLimit = signal(18);
  protected readonly marginFloor = signal(28);
  protected readonly approvalNote = signal('');

  protected readonly current = computed(() =>
    this.items().find((b) => b.id === this.selectedId()) ?? this.items()[0] ?? null,
  );

  constructor() { void this.load(); }

  protected async load(): Promise<void> {
    this.state.set('loading'); this.error.set('');
    try {
      const res = await firstValueFrom(this.api.listPriceBooks());
      this.items.set(res.items);
      if (res.items[0]) this.select(res.items[0]);
      this.state.set('ready');
    } catch (e) {
      this.error.set(commercialProblemText(e, 'Could not load price books.'));
      this.state.set('error');
    }
  }

  protected select(b: PriceBookRecord): void {
    this.selectedId.set(b.id);
    this.pricingModel.set(b.pricingModel);
    this.basePlatform.set(b.basePlatformAnnual);
    this.optionalFeature.set(b.optionalFeatureAnnual);
    this.stdLimit.set(b.standardLimitPct);
    this.buLimit.set(b.businessUnitLimitPct);
    this.execLimit.set(b.executiveLimitPct);
    this.marginFloor.set(b.marginFloorPct);
    this.notice.set('');
    this.actionError.set('');
  }

  protected async save(): Promise<void> {
    const b = this.current();
    if (!b || this.busy()) return;
    this.busy.set(true); this.notice.set(''); this.actionError.set('');
    try {
      const updated = await firstValueFrom(this.api.updatePriceBook(b.id, b.version, {
        pricingModel: this.pricingModel().trim(),
        basePlatformAnnual: Number(this.basePlatform()),
        optionalFeatureAnnual: Number(this.optionalFeature()),
        standardLimitPct: Number(this.stdLimit()),
        businessUnitLimitPct: Number(this.buLimit()),
        executiveLimitPct: Number(this.execLimit()),
        marginFloorPct: Number(this.marginFloor()),
      }));
      this.items.set(this.items().map((x) => (x.id === updated.id ? updated : x)));
      this.select(updated);
      this.notice.set('Price book saved. Discount limit changes queued for BU Head approval.');
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not save price book.'));
    } finally { this.busy.set(false); }
  }

  protected async approveLimits(): Promise<void> {
    const b = this.current();
    if (!b || this.busy()) return;
    this.busy.set(true); this.notice.set(''); this.actionError.set('');
    try {
      const updated = await firstValueFrom(this.api.approvePriceBookLimits(b.id, b.version, this.approvalNote().trim()));
      this.items.set(this.items().map((x) => (x.id === updated.id ? updated : x)));
      this.select(updated);
      this.approvalNote.set('');
      this.notice.set('Discount limits approved for this product line.');
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not approve discount limits.'));
    } finally { this.busy.set(false); }
  }

  protected money(v: number, currency: string): string {
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency: currency || 'GBP', maximumFractionDigits: 0 }).format(v);
  }
}
