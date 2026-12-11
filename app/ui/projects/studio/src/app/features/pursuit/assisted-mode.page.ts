import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommercialApi, StaffRoomScope } from '@wc/api/lib/domains/commercial/commercial.api';
import { PursuitApi } from '@wc/api/lib/domains/pursuit/pursuit.api';
import type { MicrositeRecord } from '@wc/api/lib/domains/pursuit/pursuit.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialProblemText } from '../commercial/commercial-context';

/** DS-SEL-03 — Assisted mode: configure feature selection and hosting on the prospect's behalf during a live call. */
@Component({
  selector: 'ds-assisted-mode',
  imports: [FormsModule, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./pursuit.scss'],
  template: `
    <div class="ps-page">
      <wc-page-header
        title="Assisted mode"
        description="Configure scope and hosting choices with the prospect during a live meeting. Updates write directly to the live Deal Room." />

      @if (state() === 'loading') {
        <wc-skeleton preset="list" [rows]="5" />
      } @else if (state() === 'error') {
        <wc-state variant="error" heading="Could not load room scope" [body]="error()" />
      } @else {
        <section class="ps-card">
          <div class="ps-row">
            <div>
              <h2 class="ps-h2">1. Choose pursuit room</h2>
              <p class="ps-small">Select an active Deal Room to co-configure live with the prospect's team.</p>
            </div>
            <div class="ps-actions">
              <select class="ps-select" [ngModel]="selectedRoomId()" (ngModelChange)="selectRoom($event)" aria-label="Pursuit room">
                @for (room of rooms(); track room.id) {
                  <option [value]="room.id">{{ room.accountName }} ({{ room.id }})</option>
                }
              </select>
            </div>
          </div>
          @if (scope(); as s) {
            <div class="ps-metrics">
              <div class="ps-metric">
                <span class="ps-metric__label">Features in scope</span>
                <strong class="ps-metric__value">{{ selectedIds().length }} optional</strong>
              </div>
              <div class="ps-metric">
                <span class="ps-metric__label">Estimated delivery</span>
                <strong class="ps-metric__value">{{ s.board.scope.weeks }} weeks</strong>
              </div>
              <div class="ps-metric">
                <span class="ps-metric__label">Year-one total</span>
                <strong class="ps-metric__value">{{ money(s.infrastructure.estimate.yearOneTotal) }}</strong>
              </div>
              <div class="ps-metric">
                <span class="ps-metric__label">Last updated by</span>
                <strong class="ps-metric__value">{{ s.board.selection.updatedBy }}</strong>
              </div>
            </div>
          }
        </section>

        @if (scope(); as s) {
          <div class="ps-grid-2">
            <section class="ps-card">
              <h2 class="ps-h2">2. Feature selection</h2>
              <p class="ps-small">Core platform modules are always included. Toggle optional capabilities agreed on the call.</p>
              <div class="ps-list">
                @for (item of optionalFeatures(); track item.id) {
                  <label class="ps-check-row">
                    <input type="checkbox" [checked]="isSelected(item.id)" (change)="toggleFeature(item.id)" />
                    <span>
                      <strong>{{ item.name }}</strong>
                      <small class="ps-small"> · +{{ item.weeks }} wks · £18,000/yr</small>
                      <div class="ps-small">{{ item.summary }}</div>
                    </span>
                  </label>
                }
              </div>
            </section>

            <section class="ps-card">
              <h2 class="ps-h2">3. Hosting &amp; sizing</h2>
              <div class="ps-list">
                <label class="ps-field">
                  <span class="ps-eyebrow">Hosting model</span>
                  <select class="ps-select" [ngModel]="hosting()" (ngModelChange)="hosting.set($event)">
                    <option value="saas">Managed SaaS</option>
                    <option value="dedicated-cloud">Dedicated cloud</option>
                    <option value="private-vpc">Private VPC</option>
                  </select>
                </label>
                <label class="ps-field">
                  <span class="ps-eyebrow">Data residency region</span>
                  <select class="ps-select" [ngModel]="region()" (ngModelChange)="region.set($event)">
                    <option value="uk-london">UK London</option>
                    <option value="eu-frankfurt">EU Frankfurt</option>
                    <option value="ch-zurich">Switzerland Zurich</option>
                  </select>
                </label>
                <label class="ps-field">
                  <span class="ps-eyebrow">Database tier</span>
                  <select class="ps-select" [ngModel]="database()" (ngModelChange)="database.set($event)">
                    <option value="managed-ha">Managed HA</option>
                    <option value="dedicated-oracle">Dedicated Oracle cluster</option>
                    <option value="multi-region">Multi-region replicated</option>
                  </select>
                </label>
                <div class="ps-form-grid">
                  <label class="ps-field">
                    <span class="ps-eyebrow">Advisers</span>
                    <input class="ps-input" type="number" min="25" max="1000" [ngModel]="advisers()" (ngModelChange)="advisers.set(+$event)" />
                  </label>
                  <label class="ps-field">
                    <span class="ps-eyebrow">End clients</span>
                    <input class="ps-input" type="number" min="5000" max="250000" step="1000" [ngModel]="clients()" (ngModelChange)="clients.set(+$event)" />
                  </label>
                </div>
                <label class="ps-field">
                  <span class="ps-eyebrow">Meeting note (recorded in audit trail)</span>
                  <input class="ps-input" type="text" placeholder="e.g. Agreed with CFO on discovery call" [ngModel]="meetingNote()" (ngModelChange)="meetingNote.set($event)" />
                </label>
              </div>
              <div class="ps-actions">
                <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="save()">
                  {{ busy() ? 'Saving to Deal Room…' : 'Apply choices to live Deal Room' }}
                </button>
              </div>
              @if (notice()) { <p class="ps-notice">{{ notice() }}</p> }
              @if (saveError()) { <p class="ps-error">{{ saveError() }}</p> }
            </section>
          </div>
        }
      }
    </div>
  `,
})
export class AssistedModePage {
  private readonly pursuit = inject(PursuitApi);
  private readonly commercial = inject(CommercialApi);

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly saveError = signal('');
  protected readonly notice = signal('');
  protected readonly busy = signal(false);
  protected readonly rooms = signal<readonly MicrositeRecord[]>([]);
  protected readonly selectedRoomId = signal('RM-AH-2027');
  protected readonly scope = signal<StaffRoomScope | null>(null);
  protected readonly selectedIds = signal<readonly string[]>([]);
  protected readonly hosting = signal('dedicated-cloud');
  protected readonly region = signal('uk-london');
  protected readonly database = signal('managed-ha');
  protected readonly advisers = signal(180);
  protected readonly clients = signal(45000);
  protected readonly meetingNote = signal('');

  protected readonly optionalFeatures = computed(() =>
    (this.scope()?.board.items ?? []).filter((item) => item.kind === 'optional'),
  );

  constructor() { void this.load(); }

  protected async load(): Promise<void> {
    this.state.set('loading');
    this.error.set('');
    try {
      const list = await firstValueFrom(this.pursuit.listMicrosites());
      this.rooms.set(list.items);
      const initialId = list.items[0]?.id ?? 'RM-AH-2027';
      this.selectedRoomId.set(initialId);
      await this.loadScope(initialId);
      this.state.set('ready');
    } catch (e) {
      this.error.set(commercialProblemText(e, 'Could not load pursuit rooms.'));
      this.state.set('error');
    }
  }

  protected async selectRoom(roomId: string): Promise<void> {
    this.selectedRoomId.set(roomId);
    this.notice.set('');
    this.saveError.set('');
    try {
      await this.loadScope(roomId);
    } catch (e) {
      this.saveError.set(commercialProblemText(e, 'Could not load room scope.'));
    }
  }

  private async loadScope(roomId: string): Promise<void> {
    const s = await firstValueFrom(this.commercial.roomScope(roomId));
    this.scope.set(s);
    this.selectedIds.set([...s.board.selection.featureIds]);
    this.hosting.set(s.infrastructure.choices.hosting);
    this.region.set(s.infrastructure.choices.region);
    this.database.set(s.infrastructure.choices.database);
    this.advisers.set(s.infrastructure.choices.advisers);
    this.clients.set(s.infrastructure.choices.clients);
  }

  protected isSelected(id: string): boolean {
    return this.selectedIds().includes(id);
  }

  protected toggleFeature(id: string): void {
    const current = new Set(this.selectedIds());
    if (current.has(id)) current.delete(id); else current.add(id);
    this.selectedIds.set([...current]);
  }

  protected async save(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.notice.set('');
    this.saveError.set('');
    try {
      const updated = await firstValueFrom(this.commercial.assistedUpdate(this.selectedRoomId(), {
        featureIds: this.selectedIds(),
        infrastructure: {
          hosting: this.hosting(),
          region: this.region(),
          database: this.database(),
          advisers: Number(this.advisers()),
          clients: Number(this.clients()),
        },
        note: this.meetingNote().trim() || 'Updated via Assisted Mode',
      }));
      this.scope.set(updated);
      this.selectedIds.set([...updated.board.selection.featureIds]);
      this.notice.set('Live Deal Room updated. Prospect views, Proposal Builder, and Sandbox requests now reflect these choices.');
    } catch (e) {
      this.saveError.set(commercialProblemText(e, 'Could not save assisted configuration.'));
    } finally {
      this.busy.set(false);
    }
  }

  protected money(value: number): string {
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 }).format(value);
  }
}
