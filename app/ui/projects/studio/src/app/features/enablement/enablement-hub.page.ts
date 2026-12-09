import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EnablementPartnerApi, PlaybookItem } from '@wc/api/lib/domains/enablement/enablement-partner.api';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialProblemText } from '../commercial/commercial-context';

/** DS-ENB-01 — Enablement hub: playbooks and battle cards (ENB work, SEL read). */
@Component({
  selector: 'ds-enablement-hub',
  imports: [FormsModule, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../pursuit/pursuit.scss'],
  template: `
    <div class="ps-page">
      <wc-page-header
        title="Enablement hub"
        description="Sales playbooks, competitive battle cards, and discovery talk tracks published for sales and presales teams." />

      @if (state() === 'loading') {
        <wc-skeleton preset="list" [rows]="5" />
      } @else if (state() === 'error') {
        <wc-state variant="error" heading="Could not load Enablement Hub" [body]="error()" />
      } @else {
        @if (canPublish()) {
          <section class="ps-card">
            <h2 class="ps-h2">Publish playbook or battle card</h2>
            <div class="ps-form-grid">
              <input class="ps-input" placeholder="Title" [ngModel]="title()" (ngModelChange)="title.set($event)" />
              <select class="ps-select" [ngModel]="kind()" (ngModelChange)="kind.set($event)">
                <option value="Playbook">Playbook</option>
                <option value="Battle Card">Battle Card</option>
              </select>
              <textarea class="ps-textarea ps-field--full" rows="2" placeholder="Talk track & key proof points" [ngModel]="summary()" (ngModelChange)="summary.set($event)"></textarea>
            </div>
            <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="publish()">Publish</button></div>
          </section>
        }

        <section class="ps-card">
          <h2 class="ps-h2">Playbooks &amp; battle cards ({{ items().length }})</h2>
          <div class="ps-list">
            @for (p of items(); track p.id) {
              <div class="ps-item">
                <div class="ps-row"><strong>{{ p.title }}</strong><span class="ps-pill">{{ p.kind }} · {{ p.productLine }}</span></div>
                <p class="ps-body">{{ p.summary }}</p>
                <div class="ps-small">Published by {{ p.publishedBy }}</div>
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
export class EnablementHubPage {
  private readonly api = inject(EnablementPartnerApi);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly actionError = signal('');
  protected readonly notice = signal('');
  protected readonly busy = signal(false);
  protected readonly items = signal<readonly PlaybookItem[]>([]);
  protected readonly canPublish = signal(false);
  protected readonly title = signal('');
  protected readonly kind = signal('Playbook');
  protected readonly summary = signal('');

  constructor() { void this.load(); }

  protected async load(): Promise<void> {
    this.state.set('loading'); this.error.set('');
    try {
      const res = await firstValueFrom(this.api.getEnablementHub());
      this.items.set(res.items);
      this.canPublish.set(res.access.publish);
      this.state.set('ready');
    } catch (e) {
      this.error.set(commercialProblemText(e, 'Could not load Enablement Hub.'));
      this.state.set('error');
    }
  }

  protected async publish(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.notice.set(''); this.actionError.set('');
    try {
      await firstValueFrom(this.api.addPlaybook({ title: this.title().trim(), kind: this.kind(), productLine: 'iGCB / Wealth', summary: this.summary().trim() }));
      this.title.set(''); this.summary.set('');
      this.notice.set('Published to Enablement Hub.');
      const res = await firstValueFrom(this.api.getEnablementHub());
      this.items.set(res.items);
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not publish playbook.'));
    } finally { this.busy.set(false); }
  }
}
