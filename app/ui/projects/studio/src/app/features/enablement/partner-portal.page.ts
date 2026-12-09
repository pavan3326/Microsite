import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EnablementPartnerApi, PartnerDealItem } from '@wc/api/lib/domains/enablement/enablement-partner.api';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialProblemText } from '../commercial/commercial-context';

/** DS-PTR-01 — Partner portal: deal registration and co-branded Deal Rooms (PAR work, SEL review). */
@Component({
  selector: 'ds-partner-portal',
  imports: [FormsModule, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../pursuit/pursuit.scss'],
  template: `
    <div class="ps-page">
      <wc-page-header
        title="Partner portal"
        description="Register partner-sourced opportunities, track co-branded Deal Rooms, and approve registrations." />

      @if (state() === 'loading') {
        <wc-skeleton preset="list" [rows]="5" />
      } @else if (state() === 'error') {
        <wc-state variant="error" heading="Could not load Partner Portal" [body]="error()" />
      } @else {
        @if (canRegister()) {
          <section class="ps-card">
            <h2 class="ps-h2">Register a partner deal</h2>
            <div class="ps-form-grid">
              <input class="ps-input" placeholder="Prospective bank name" [ngModel]="bankName()" (ngModelChange)="bankName.set($event)" />
              <input class="ps-input" placeholder="Partner organisation" [ngModel]="partnerName()" (ngModelChange)="partnerName.set($event)" />
              <input class="ps-input" type="number" placeholder="Estimated value (GBP)" [ngModel]="estValue()" (ngModelChange)="estValue.set(+$event)" />
            </div>
            <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="register()">Submit registration</button></div>
          </section>
        }

        <section class="ps-card">
          <h2 class="ps-h2">Registered partner deals ({{ items().length }})</h2>
          <div class="ps-list">
            @for (d of items(); track d.id) {
              <div class="ps-item">
                <div class="ps-row">
                  <strong>{{ d.bankName }} · {{ d.partnerName }}</strong>
                  <span class="ps-pill" [class.ps-pill--pass]="d.status === 'approved'" [class.ps-pill--warn]="d.status !== 'approved'">{{ d.status }}</span>
                </div>
                <div class="ps-small">{{ d.productLine }} · Est. £{{ d.estimatedValueGbp }} · Co-branded room: {{ d.coBrandedRoom }}</div>
                @if (canApprove() && d.status !== 'approved') {
                  <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="approve(d)">Approve registration</button></div>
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
export class PartnerPortalPage {
  private readonly api = inject(EnablementPartnerApi);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly actionError = signal('');
  protected readonly notice = signal('');
  protected readonly busy = signal(false);
  protected readonly items = signal<readonly PartnerDealItem[]>([]);
  protected readonly canRegister = signal(false);
  protected readonly canApprove = signal(false);
  protected readonly bankName = signal('');
  protected readonly partnerName = signal('');
  protected readonly estValue = signal(500000);

  constructor() { void this.load(); }

  protected async load(): Promise<void> {
    this.state.set('loading'); this.error.set('');
    try {
      const res = await firstValueFrom(this.api.getPartnerDeals());
      this.items.set(res.items);
      this.canRegister.set(res.access.register);
      this.canApprove.set(res.access.approve);
      this.state.set('ready');
    } catch (e) {
      this.error.set(commercialProblemText(e, 'Could not load Partner Portal.'));
      this.state.set('error');
    }
  }

  protected async register(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.notice.set(''); this.actionError.set('');
    try {
      await firstValueFrom(this.api.registerPartnerDeal({
        bankName: this.bankName().trim(),
        partnerName: this.partnerName().trim(),
        productLine: 'iGCB / Wealth',
        estimatedValueGbp: Number(this.estValue()),
      }));
      this.bankName.set('');
      this.notice.set('Partner deal registered for Intellect review.');
      const res = await firstValueFrom(this.api.getPartnerDeals());
      this.items.set(res.items);
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not register partner deal.'));
    } finally { this.busy.set(false); }
  }

  protected async approve(d: PartnerDealItem): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.notice.set(''); this.actionError.set('');
    try {
      const updated = await firstValueFrom(this.api.approvePartnerDeal(d.id, d.version));
      this.items.set(this.items().map((x) => (x.id === updated.id ? updated : x)));
      this.notice.set(`Approved ${updated.bankName}; co-branded room ${updated.coBrandedRoom} assigned.`);
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not approve registration.'));
    } finally { this.busy.set(false); }
  }
}
