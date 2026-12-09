import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DeveloperKitView, EnablementPartnerApi } from '@wc/api/lib/domains/enablement/enablement-partner.api';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialProblemText } from '../commercial/commercial-context';

/** DS-SBX-04 — Developer kit: scoped sandbox API keys, OpenAPI specs, Postman collections & SDK bundles. */
@Component({
  selector: 'ds-developer-kit',
  imports: [FormsModule, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../pursuit/pursuit.scss'],
  template: `
    <div class="ps-page">
      <wc-page-header
        title="Developer kit"
        description="Issue scoped sandbox API keys and download OpenAPI specifications, Postman collections, and SDKs." />

      @if (state() === 'loading') {
        <wc-skeleton preset="list" [rows]="5" />
      } @else if (state() === 'error') {
        <wc-state variant="error" heading="Could not load Developer Kit" [body]="error()" />
      } @else if (kit(); as k) {
        <div class="ps-grid-2">
          <section class="ps-card">
            <h2 class="ps-h2">API collections &amp; SDKs</h2>
            <div class="ps-list">
              @for (c of k.collections; track c.name) {
                <div class="ps-item">
                  <div class="ps-row"><strong>{{ c.name }}</strong><span class="ps-pill">{{ c.format }}</span></div>
                  <div class="ps-small">Version {{ c.version }}</div>
                </div>
              }
            </div>
          </section>

          <section class="ps-card">
            <h2 class="ps-h2">Issued sandbox keys ({{ k.keys.length }})</h2>
            @if (k.access.issue) {
              <div class="ps-form-grid">
                <input class="ps-input" placeholder="Key label e.g. Core Banking Eval" [ngModel]="label()" (ngModelChange)="label.set($event)" />
                <input class="ps-input" placeholder="Scopes" [ngModel]="scope()" (ngModelChange)="scope.set($event)" />
              </div>
              <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="issue()">Issue sandbox key</button></div>
            }
            <div class="ps-list">
              @for (key of k.keys; track key.id) {
                <div class="ps-item">
                  <div class="ps-row"><strong>{{ key.label }}</strong><span class="ps-pill ps-pill--pass">{{ key.status }}</span></div>
                  <div class="ps-small">Key: {{ key.prefix }} · Scopes: {{ key.scope }} · Expires {{ key.expiresAt }}</div>
                </div>
              }
            </div>
            @if (notice()) { <p class="ps-notice">{{ notice() }}</p> }
            @if (actionError()) { <p class="ps-error">{{ actionError() }}</p> }
          </section>
        </div>
      }
    </div>
  `,
})
export class DeveloperKitPage {
  private readonly api = inject(EnablementPartnerApi);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly actionError = signal('');
  protected readonly notice = signal('');
  protected readonly busy = signal(false);
  protected readonly kit = signal<DeveloperKitView | null>(null);
  protected readonly label = signal('');
  protected readonly scope = signal('sandbox:read sandbox:orders');

  constructor() { void this.load(); }

  protected async load(): Promise<void> {
    this.state.set('loading'); this.error.set('');
    try {
      this.kit.set(await firstValueFrom(this.api.getDeveloperKit()));
      this.state.set('ready');
    } catch (e) {
      this.error.set(commercialProblemText(e, 'Could not load Developer Kit.'));
      this.state.set('error');
    }
  }

  protected async issue(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.notice.set(''); this.actionError.set('');
    try {
      await firstValueFrom(this.api.issueDeveloperKey({ label: this.label().trim(), scope: this.scope().trim() }));
      this.label.set('');
      this.notice.set('Scoped sandbox API key issued.');
      this.kit.set(await firstValueFrom(this.api.getDeveloperKit()));
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not issue sandbox key.'));
    } finally { this.busy.set(false); }
  }
}
