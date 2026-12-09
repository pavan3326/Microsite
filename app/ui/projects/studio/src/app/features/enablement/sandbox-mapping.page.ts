import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EnablementPartnerApi, SandboxMappingItem } from '@wc/api/lib/domains/enablement/enablement-partner.api';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialProblemText } from '../commercial/commercial-context';

/** DS-SBX-01 — Sandbox mapping: feature flags, demo personas, synthetic data packs, lifetime & cost caps. */
@Component({
  selector: 'ds-sandbox-mapping',
  imports: [FormsModule, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../pursuit/pursuit.scss'],
  template: `
    <div class="ps-page">
      <wc-page-header
        title="Sandbox mapping"
        description="Map product features to sandbox flags, demo personas, synthetic data packs, and lifetime / daily cost caps." />

      @if (state() === 'loading') {
        <wc-skeleton preset="list" [rows]="5" />
      } @else if (state() === 'error') {
        <wc-state variant="error" heading="Could not load sandbox mappings" [body]="error()" />
      } @else {
        <section class="ps-card">
          <h2 class="ps-h2">Feature-to-sandbox mappings ({{ items().length }})</h2>
          <div class="ps-list">
            @for (m of items(); track m.id) {
              <div class="ps-item">
                <div class="ps-row">
                  <strong>{{ m.featureName }} ({{ m.productLine }})</strong>
                  <span class="ps-pill">{{ m.featureFlag }}</span>
                </div>
                <div class="ps-small">Persona: {{ m.demoPersona }} · Data pack: {{ m.dataPack }} · Max {{ m.maxDays }} days · £{{ m.dailyCostCapGbp }}/day cap</div>
                @if (canEdit()) {
                  <div class="ps-form-grid">
                    <input class="ps-input" [ngModel]="editFor(m).featureFlag" (ngModelChange)="patch(m, 'featureFlag', $event)" placeholder="Feature flag" />
                    <input class="ps-input" [ngModel]="editFor(m).demoPersona" (ngModelChange)="patch(m, 'demoPersona', $event)" placeholder="Demo persona" />
                    <input class="ps-input" [ngModel]="editFor(m).dataPack" (ngModelChange)="patch(m, 'dataPack', $event)" placeholder="Data pack" />
                    <input class="ps-input" type="number" [ngModel]="editFor(m).maxDays" (ngModelChange)="patch(m, 'maxDays', +$event)" placeholder="Max days" />
                    <input class="ps-input" type="number" [ngModel]="editFor(m).dailyCostCapGbp" (ngModelChange)="patch(m, 'dailyCostCapGbp', +$event)" placeholder="Daily cap (GBP)" />
                  </div>
                  <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="save(m)">Save mapping</button></div>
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
export class SandboxMappingPage {
  private readonly api = inject(EnablementPartnerApi);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly actionError = signal('');
  protected readonly notice = signal('');
  protected readonly busy = signal(false);
  protected readonly items = signal<readonly SandboxMappingItem[]>([]);
  protected readonly canEdit = signal(false);
  private readonly drafts = signal<Record<string, { featureFlag: string; demoPersona: string; dataPack: string; maxDays: number; dailyCostCapGbp: number }>>({});

  constructor() { void this.load(); }

  protected async load(): Promise<void> {
    this.state.set('loading'); this.error.set('');
    try {
      const res = await firstValueFrom(this.api.getSandboxMappings());
      this.items.set(res.items);
      this.canEdit.set(res.access.edit);
      this.state.set('ready');
    } catch (e) {
      this.error.set(commercialProblemText(e, 'Could not load sandbox mappings.'));
      this.state.set('error');
    }
  }

  protected editFor(m: SandboxMappingItem) {
    return this.drafts()[m.id] ?? { featureFlag: m.featureFlag, demoPersona: m.demoPersona, dataPack: m.dataPack, maxDays: m.maxDays, dailyCostCapGbp: m.dailyCostCapGbp };
  }
  protected patch(m: SandboxMappingItem, field: string, value: string | number): void {
    const cur = this.editFor(m);
    this.drafts.update((d) => ({ ...d, [m.id]: { ...cur, [field]: value } }));
  }

  protected async save(m: SandboxMappingItem): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.notice.set(''); this.actionError.set('');
    try {
      const updated = await firstValueFrom(this.api.updateSandboxMapping(m.id, m.version, this.editFor(m)));
      this.items.set(this.items().map((x) => (x.id === updated.id ? updated : x)));
      this.notice.set(`Saved sandbox mapping for ${updated.featureName}.`);
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not update sandbox mapping.'));
    } finally { this.busy.set(false); }
  }
}
