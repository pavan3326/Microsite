import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PursuitApi } from '@wc/api/lib/domains/pursuit/pursuit.api';
import type { CampaignRoomRecord } from '@wc/api/lib/domains/pursuit/pursuit.models';
import { WcEntitlementService, personasFromCapabilities } from '@wc/core';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialProblemText } from '../commercial/commercial-context';

/** DS-STU-04 — Campaign and event rooms: create event rooms, invite attendees in bulk, and track generated leads. */
@Component({
  selector: 'ds-campaign-rooms',
  imports: [FormsModule, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./pursuit.scss'],
  template: `
    <div class="ps-page">
      <wc-page-header
        title="Campaign and event rooms"
        description="Launch branded event microsites, invite attendees in bulk, and review the leads each campaign produces." />

      @if (state() === 'loading') {
        <wc-skeleton preset="list" [rows]="5" />
      } @else if (state() === 'error') {
        <wc-state variant="error" heading="Could not load campaign rooms" [body]="error()" />
      } @else {
        @if (canManage()) {
          <section class="ps-card">
            <h2 class="ps-h2">Create campaign room</h2>
            <div class="ps-form-grid">
              <label class="ps-field">
                <span class="ps-eyebrow">Campaign title</span>
                <input class="ps-input" type="text" placeholder="e.g. Sibos 2027 Wealth Showcase" [ngModel]="title()" (ngModelChange)="title.set($event)" />
              </label>
              <label class="ps-field">
                <span class="ps-eyebrow">Event or programme</span>
                <input class="ps-input" type="text" placeholder="e.g. Sibos Frankfurt" [ngModel]="eventName()" (ngModelChange)="eventName.set($event)" />
              </label>
              <label class="ps-field">
                <span class="ps-eyebrow">Product line</span>
                <input class="ps-input" type="text" [ngModel]="productLine()" (ngModelChange)="productLine.set($event)" />
              </label>
              <label class="ps-field">
                <span class="ps-eyebrow">Active window (days)</span>
                <input class="ps-input" type="number" min="7" max="180" [ngModel]="expiryDays()" (ngModelChange)="expiryDays.set(+$event)" />
              </label>
            </div>
            <div class="ps-actions">
              <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="create()">Create campaign room</button>
            </div>
          </section>
        }

        <div class="ps-grid-2">
          <section class="ps-card">
            <h2 class="ps-h2">Active campaign rooms ({{ items().length }})</h2>
            <div class="ps-list">
              @for (c of items(); track c.id) {
                <button type="button" class="ps-item ps-item--btn" [class.ps-item--active]="c.id === selectedId()" (click)="selectedId.set(c.id)">
                  <div class="ps-row">
                    <strong>{{ c.title }}</strong>
                    <span class="ps-pill">{{ c.leads.length }} leads</span>
                  </div>
                  <div class="ps-small">{{ c.eventName }} · {{ c.productLine }} · {{ c.invites.length }} invites</div>
                </button>
              }
            </div>
          </section>

          @if (current(); as c) {
            <section class="ps-card">
              <h2 class="ps-h2">{{ c.title }}</h2>
              <p class="ps-small">{{ c.eventName }} · Share link: {{ c.shareUrl }}</p>

              @if (c.access.manage) {
                <div class="ps-list">
                  <label class="ps-field">
                    <span class="ps-eyebrow">Bulk invite attendees (one email per line or comma-separated)</span>
                    <textarea class="ps-textarea" rows="3" placeholder="a.patel@nordicbank.example&#10;l.chen@harbourwealth.example" [ngModel]="bulkEmails()" (ngModelChange)="bulkEmails.set($event)"></textarea>
                  </label>
                  <div class="ps-actions">
                    <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="sendInvites()">Send bulk invites</button>
                  </div>
                </div>
              }

              <h3 class="ps-h3">Leads produced ({{ c.leads.length }})</h3>
              @if (!c.leads.length) {
                <p class="ps-small">No leads captured yet for this campaign room.</p>
              } @else {
                <div class="ps-list">
                  @for (lead of c.leads; track lead.id) {
                    <div class="ps-item">
                      <div class="ps-row">
                        <strong>{{ lead.accountName }}</strong>
                        <span class="ps-pill ps-pill--pass">{{ lead.status }}</span>
                      </div>
                      <div class="ps-small">{{ lead.email }}</div>
                    </div>
                  }
                </div>
              }

              @if (notice()) { <p class="ps-notice">{{ notice() }}</p> }
              @if (saveError()) { <p class="ps-error">{{ saveError() }}</p> }
            </section>
          }
        </div>
      }
    </div>
  `,
})
export class CampaignRoomsPage {
  private readonly pursuit = inject(PursuitApi);
  private readonly entitlements = inject(WcEntitlementService);

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly saveError = signal('');
  protected readonly notice = signal('');
  protected readonly busy = signal(false);
  protected readonly items = signal<readonly CampaignRoomRecord[]>([]);
  protected readonly selectedId = signal('');
  protected readonly title = signal('');
  protected readonly eventName = signal('');
  protected readonly productLine = signal('iGCB / Wealth');
  protected readonly expiryDays = signal(45);
  protected readonly bulkEmails = signal('');

  protected readonly current = computed(() =>
    this.items().find((c) => c.id === this.selectedId()) ?? this.items()[0] ?? null,
  );
  protected readonly canManage = computed(() =>
    personasFromCapabilities(this.entitlements.granted()).includes('MKT'),
  );

  constructor() { void this.load(); }

  protected async load(): Promise<void> {
    this.state.set('loading');
    this.error.set('');
    try {
      const res = await firstValueFrom(this.pursuit.listCampaigns());
      this.items.set(res.items);
      if (res.items[0]) this.selectedId.set(res.items[0].id);
      this.state.set('ready');
    } catch (e) {
      this.error.set(commercialProblemText(e, 'Could not load campaign rooms.'));
      this.state.set('error');
    }
  }

  protected async create(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.notice.set('');
    this.saveError.set('');
    try {
      const created = await firstValueFrom(this.pursuit.createCampaign({
        title: this.title().trim(),
        eventName: this.eventName().trim(),
        productLine: this.productLine().trim(),
        expiryDays: Number(this.expiryDays()),
      }));
      this.items.set([created, ...this.items()]);
      this.selectedId.set(created.id);
      this.title.set('');
      this.eventName.set('');
      this.notice.set(`Campaign room "${created.title}" created.`);
    } catch (e) {
      this.saveError.set(commercialProblemText(e, 'Could not create campaign room.'));
    } finally {
      this.busy.set(false);
    }
  }

  protected async sendInvites(): Promise<void> {
    const c = this.current();
    if (!c || this.busy()) return;
    const emails = this.bulkEmails().split(/[\n,;]+/).map((e) => e.trim()).filter(Boolean);
    this.busy.set(true);
    this.notice.set('');
    this.saveError.set('');
    try {
      const updated = await firstValueFrom(this.pursuit.inviteCampaign(c.id, c.version, emails));
      this.items.set(this.items().map((i) => (i.id === updated.id ? updated : i)));
      this.bulkEmails.set('');
      this.notice.set(`Invited ${emails.length} attendee(s) and added to campaign leads.`);
    } catch (e) {
      this.saveError.set(commercialProblemText(e, 'Could not send bulk invites.'));
    } finally {
      this.busy.set(false);
    }
  }
}
