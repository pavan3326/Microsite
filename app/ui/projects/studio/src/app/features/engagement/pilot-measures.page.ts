import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EngagementApi, PilotMeasureItem } from '@wc/api/lib/domains/engagement/engagement.api';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialProblemText } from '../commercial/commercial-context';

/** DS-LDR-03 — Pilot measures and baselines (SOP work, BUH read). */
@Component({
  selector: 'ds-pilot-measures',
  imports: [FormsModule, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../pursuit/pursuit.scss'],
  template: `
    <div class="ps-page">
      <wc-page-header
        title="Pilot measures &amp; baselines"
        description="Track Deal Studio pilot outcomes against pre-pilot baselines and target thresholds." />

      @if (state() === 'loading') {
        <wc-skeleton preset="list" [rows]="5" />
      } @else if (state() === 'error') {
        <wc-state variant="error" heading="Could not load pilot measures" [body]="error()" />
      } @else {
        <section class="ps-card">
          <h2 class="ps-h2">Pilot scorecard ({{ items().length }} measures)</h2>
          <div class="ps-list">
            @for (m of items(); track m.id) {
              <div class="ps-item">
                <div class="ps-row">
                  <strong>{{ m.name }}</strong>
                  <span class="ps-pill" [class.ps-pill--pass]="onTarget(m)" [class.ps-pill--warn]="!onTarget(m)">
                    {{ onTarget(m) ? 'On target' : 'Tracking' }}
                  </span>
                </div>
                <div class="ps-metrics">
                  <div class="ps-metric">
                    <span class="ps-metric__label">Baseline</span>
                    <strong class="ps-metric__value">{{ m.baseline }} {{ m.unit }}</strong>
                  </div>
                  <div class="ps-metric">
                    <span class="ps-metric__label">Target</span>
                    <strong class="ps-metric__value">{{ m.target }} {{ m.unit }}</strong>
                  </div>
                  <div class="ps-metric">
                    <span class="ps-metric__label">Current actual</span>
                    <strong class="ps-metric__value">{{ m.actual }} {{ m.unit }}</strong>
                  </div>
                </div>
                <p class="ps-small">{{ m.notes }}</p>
                @if (m.access.edit) {
                  <div class="ps-form-grid">
                    <label class="ps-field">
                      <span class="ps-eyebrow">Update actual ({{ m.unit }})</span>
                      <input class="ps-input" type="number" step="0.1" [ngModel]="actualFor(m)" (ngModelChange)="setActual(m.id, +$event)" />
                    </label>
                    <label class="ps-field">
                      <span class="ps-eyebrow">Note</span>
                      <input class="ps-input" type="text" [ngModel]="noteFor(m)" (ngModelChange)="setNote(m.id, $event)" />
                    </label>
                  </div>
                  <div class="ps-actions">
                    <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="save(m)">Record measurement</button>
                  </div>
                }
              </div>
            }
          </div>
          @if (notice()) { <p class="ps-notice">{{ notice() }}</p> }
          @if (actionError()) { <p class="ps-error">{{ actionError() }}</p> }
        </section>
      }
    </div>
  `,
})
export class PilotMeasuresPage {
  private readonly api = inject(EngagementApi);

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly actionError = signal('');
  protected readonly notice = signal('');
  protected readonly busy = signal(false);
  protected readonly items = signal<readonly PilotMeasureItem[]>([]);
  private readonly actuals = signal<Record<string, number>>({});
  private readonly notes = signal<Record<string, string>>({});

  constructor() { void this.load(); }

  protected async load(): Promise<void> {
    this.state.set('loading'); this.error.set('');
    try {
      const res = await firstValueFrom(this.api.getPilotMeasures());
      this.items.set(res.items);
      this.state.set('ready');
    } catch (e) {
      this.error.set(commercialProblemText(e, 'Could not load pilot measures.'));
      this.state.set('error');
    }
  }

  protected onTarget(m: PilotMeasureItem): boolean {
    return m.direction === 'lower_is_better' ? m.actual <= m.target : m.actual >= m.target;
  }
  protected actualFor(m: PilotMeasureItem): number { return this.actuals()[m.id] ?? m.actual; }
  protected setActual(id: string, v: number): void { this.actuals.update((x) => ({ ...x, [id]: v })); }
  protected noteFor(m: PilotMeasureItem): string { return this.notes()[m.id] ?? m.notes; }
  protected setNote(id: string, v: string): void { this.notes.update((x) => ({ ...x, [id]: v })); }

  protected async save(m: PilotMeasureItem): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.notice.set(''); this.actionError.set('');
    try {
      const updated = await firstValueFrom(this.api.updatePilotMeasure(m.id, m.version, {
        baseline: m.baseline,
        target: m.target,
        actual: Number(this.actualFor(m)),
        notes: this.noteFor(m).trim(),
      }));
      this.items.set(this.items().map((x) => (x.id === updated.id ? updated : x)));
      this.notice.set(`Updated ${updated.name}.`);
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not update measure.'));
    } finally { this.busy.set(false); }
  }
}
