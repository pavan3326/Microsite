import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { injectApiUrl } from '@wc/api/lib/common/api-base';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { firstValueFrom } from 'rxjs';

export interface OpportunitySignal {
  readonly id: string;
  readonly orgId?: number | null;
  readonly orgName: string;
  readonly category: string;
  readonly headline: string;
  readonly evidenceSummary: string;
  readonly sourceCitation: string;
  readonly sourceUrl?: string | null;
  readonly matchedProducts: string;
  readonly confidenceBand: string;
  readonly uncertaintyNote?: string | null;
  readonly status: 'OBSERVED' | 'VALIDATED' | 'DISMISSED' | 'CONVERTED';
  readonly validatedBy?: string | null;
  readonly validatedAt?: string | null;
  readonly validationNote?: string | null;
  readonly convertedOppRef?: string | null;
}

/**
 * Symphony v8 Slide 9: Pre-RFP Opportunity Discovery Signal Radar.
 * Human-in-the-loop Observe -> Connect -> Validate -> Act lifecycle. No automatic outreach.
 */
@Component({
  selector: 'ds-opportunity-signal-radar',
  imports: [FormsModule, WcButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .sig-panel { display: grid; gap: 0.85rem; padding: 1.15rem; margin: 1.25rem 0; border-radius: 12px; background: #fff; border: 1px solid #d8e2dc; }
    .sig-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem; }
    .sig-kicker { margin: 0; font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #8a6420; }
    .sig-title { margin: 2px 0 0; font-size: 1.05rem; font-weight: 700; color: #163022; }
    .sig-stages { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 0.5rem; }
    .sig-stage { padding: 0.55rem 0.75rem; border-radius: 8px; background: #f6f9f7; border: 1px solid #e1eae4; font-size: 0.78rem; }
    .sig-stage strong { display: block; color: #163022; font-size: 0.8rem; }
    .sig-list { display: grid; gap: 0.7rem; }
    .sig-card { border: 1px solid #dce5df; border-radius: 10px; padding: 0.85rem 1rem; display: grid; gap: 0.45rem; background: #fcfdfc; }
    .sig-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem; }
    .sig-pill { display: inline-block; padding: 2px 9px; border-radius: 999px; font-size: 0.72rem; font-weight: 700; background: #eef3ef; color: #1d4a33; }
    .sig-pill--warn { background: #fdf3dc; color: #7c5412; }
    .sig-pill--good { background: #e3f4ea; color: #14532d; }
    .sig-pill--muted { background: #eceff1; color: #4a5568; }
    .sig-meta { font-size: 0.78rem; color: #4b5d52; margin: 0; }
    .sig-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 0.55rem; padding: 0.8rem; border-radius: 8px; background: #f7f9f7; border: 1px dashed #c6d4ca; }
    .sig-input { padding: 0.42rem 0.55rem; border: 1px solid #c5d1c5; border-radius: 6px; font-size: 0.84rem; background: #fff; }
  `,
  template: `
    <section class="sig-panel" data-testid="DS-SIGNAL-RADAR">
      <div class="sig-head">
        <div>
          <p class="sig-kicker">Opportunity discovery · Pre-RFP signal radar</p>
          <h2 class="sig-title">Identify opportunity windows before the RFP</h2>
        </div>
        <button type="button" wcButton variant="ghost" (click)="showForm.set(!showForm())">
          {{ showForm() ? 'Close signal form' : '+ Observe signal' }}
        </button>
      </div>

      <div class="sig-stages" aria-label="Signal validation lifecycle">
        <div class="sig-stage"><strong>01 · Observe</strong>Public strategy, regulation, tech &amp; leadership shifts</div>
        <div class="sig-stage"><strong>02 · Connect</strong>Match signals to account context &amp; Intellect products</div>
        <div class="sig-stage"><strong>03 · Validate</strong>Show evidence &amp; uncertainty for Sales review</div>
        <div class="sig-stage"><strong>04 · Act</strong>Convert validated signals to pursuits (no auto-outreach)</div>
      </div>

      @if (showForm()) {
        <div class="sig-form">
          <input class="sig-input" placeholder="Organisation name *" [ngModel]="newOrg()" (ngModelChange)="newOrg.set($event)" />
          <select class="sig-input" [ngModel]="newCategory()" (ngModelChange)="newCategory.set($event)">
            <option value="STRATEGY">Strategy</option>
            <option value="REGULATION">Regulation</option>
            <option value="TECHNOLOGY">Technology lifecycle</option>
            <option value="LEADERSHIP">Leadership change</option>
            <option value="MARKET">Market development</option>
          </select>
          <input class="sig-input" placeholder="Signal headline *" [ngModel]="newHeadline()" (ngModelChange)="newHeadline.set($event)" />
          <input class="sig-input" placeholder="Matched Intellect products" [ngModel]="newProducts()" (ngModelChange)="newProducts.set($event)" />
          <input class="sig-input" placeholder="Source citation" [ngModel]="newCitation()" (ngModelChange)="newCitation.set($event)" />
          <button type="button" wcButton variant="primary" [disabled]="busy() || !newOrg().trim() || !newHeadline().trim()" (click)="observe()">
            Record signal
          </button>
        </div>
      }

      <div class="sig-list">
        @for (s of signals(); track s.id) {
          <article class="sig-card" [attr.data-testid]="'signal-' + s.id">
            <div class="sig-row">
              <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px;">
                <span class="sig-pill">{{ s.category }}</span>
                <strong>{{ s.orgName }}</strong>
                <span class="sig-pill sig-pill--muted">{{ s.confidenceBand }} confidence</span>
              </div>
              <span
                class="sig-pill"
                [class.sig-pill--warn]="s.status === 'OBSERVED'"
                [class.sig-pill--good]="s.status === 'VALIDATED' || s.status === 'CONVERTED'"
                [class.sig-pill--muted]="s.status === 'DISMISSED'"
              >
                {{ s.status }}
              </span>
            </div>
            <strong style="font-size: 0.94rem; color: #163022;">{{ s.headline }}</strong>
            <p class="sig-meta">{{ s.evidenceSummary }}</p>
            <p class="sig-meta"><strong>Matched products:</strong> {{ s.matchedProducts }} · <strong>Source:</strong> {{ s.sourceCitation }}</p>
            @if (s.uncertaintyNote) {
              <p class="sig-meta"><strong>Uncertainty to validate:</strong> {{ s.uncertaintyNote }}</p>
            }
            @if (s.convertedOppRef) {
              <p class="sig-meta"><strong>Converted to pursuit:</strong> {{ s.convertedOppRef }}</p>
            }
            @if (s.status === 'OBSERVED' || s.status === 'VALIDATED') {
              <div class="sig-row" style="margin-top: 4px; justify-content: flex-start;">
                @if (s.status === 'OBSERVED') {
                  <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="decide(s.id, 'VALIDATE')">Validate signal</button>
                  <button type="button" wcButton variant="ghost" [disabled]="busy()" (click)="decide(s.id, 'DISMISS')">Dismiss</button>
                }
                @if (s.status === 'VALIDATED') {
                  <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="convert(s.id)">Convert to pursuit</button>
                }
              </div>
            }
          </article>
        }
      </div>
    </section>
  `,
})
export class OpportunitySignalRadarComponent {
  private readonly http = inject(HttpClient);
  private readonly toast = inject(WcToastService);
  /**
   * DEF-001 (11-Dec-2026): all four signal calls (list, observe, validate, convert) used the hard-coded prefix
   * /api/deal-studio/v1, which no controller serves (OpportunitySignalController is under WebConfig.API = /api/ds/v1),
   * and outside the market base path the auth interceptor sent no bearer token. The list's catch turned the 404 into an
   * empty radar. URLs now come from the shared `injectApiUrl` helper. Request and response field names (orgName,
   * category, headline, matchedProducts, sourceCitation, decision; items[] rows) were checked against the controller:
   * they match.
   */
  private readonly signalsUrl = injectApiUrl('signals');

  protected readonly signals = signal<readonly OpportunitySignal[]>([]);
  protected readonly showForm = signal(false);
  protected readonly busy = signal(false);
  protected readonly newOrg = signal('');
  protected readonly newCategory = signal('STRATEGY');
  protected readonly newHeadline = signal('');
  protected readonly newProducts = signal('WealthForce.ai');
  protected readonly newCitation = signal('');

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    try {
      const res = await firstValueFrom(this.http.get<{ items: readonly OpportunitySignal[] }>(this.signalsUrl()));
      this.signals.set(res.items ?? []);
    } catch {
      this.signals.set([]);
    }
  }

  protected async observe(): Promise<void> {
    if (this.busy() || !this.newOrg().trim() || !this.newHeadline().trim()) return;
    this.busy.set(true);
    try {
      await firstValueFrom(this.http.post(this.signalsUrl(), {
        orgName: this.newOrg().trim(),
        category: this.newCategory(),
        headline: this.newHeadline().trim(),
        matchedProducts: this.newProducts().trim() || 'eMACH.ai Platform',
        sourceCitation: this.newCitation().trim() || 'Sales observation',
      }));
      this.newOrg.set('');
      this.newHeadline.set('');
      this.newCitation.set('');
      this.showForm.set(false);
      this.toast.show({ tone: 'success', message: 'Pre-RFP signal recorded for Sales validation.' });
      await this.load();
    } catch {
      this.toast.show({ tone: 'error', message: 'Could not save signal.' });
    } finally {
      this.busy.set(false);
    }
  }

  protected async decide(id: string, decision: 'VALIDATE' | 'DISMISS'): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await firstValueFrom(this.http.post(this.signalsUrl(`${encodeURIComponent(id)}/actions/validate`), { decision }));
      this.toast.show({ tone: 'success', message: decision === 'VALIDATE' ? 'Signal validated by Sales.' : 'Signal dismissed.' });
      await this.load();
    } catch {
      this.toast.show({ tone: 'error', message: 'Could not update signal.' });
    } finally {
      this.busy.set(false);
    }
  }

  protected async convert(id: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const updated = await firstValueFrom(this.http.post<OpportunitySignal>(this.signalsUrl(`${encodeURIComponent(id)}/actions/convert`), {}));
      this.toast.show({ tone: 'success', message: `Signal converted to pursuit ${updated.convertedOppRef ?? ''}.` });
      await this.load();
    } catch {
      this.toast.show({ tone: 'error', message: 'Could not convert signal.' });
    } finally {
      this.busy.set(false);
    }
  }
}
