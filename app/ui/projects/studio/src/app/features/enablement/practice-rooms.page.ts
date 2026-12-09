import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { EnablementPartnerApi, PracticeRoomItem } from '@wc/api/lib/domains/enablement/enablement-partner.api';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialProblemText } from '../commercial/commercial-context';

/** DS-ENB-02 — Practice rooms and deal coaching (ENB work, SEL work). */
@Component({
  selector: 'ds-practice-rooms',
  imports: [FormsModule, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../pursuit/pursuit.scss'],
  template: `
    <div class="ps-page">
      <wc-page-header
        title="Practice rooms &amp; deal coaching"
        description="Rehearse live walkthroughs and objection handling on private practice rooms that no prospect ever sees." />

      @if (state() === 'loading') {
        <wc-skeleton preset="list" [rows]="5" />
      } @else if (state() === 'error') {
        <wc-state variant="error" heading="Could not load practice rooms" [body]="error()" />
      } @else {
        @if (canCreate()) {
          <section class="ps-card">
            <h2 class="ps-h2">Start a practice room</h2>
            <div class="ps-form-grid">
              <input class="ps-input" placeholder="Scenario e.g. CIO Architecture Dry Run" [ngModel]="scenario()" (ngModelChange)="scenario.set($event)" />
              <input class="ps-input" placeholder="Coaching focus" [ngModel]="focus()" (ngModelChange)="focus.set($event)" />
            </div>
            <div class="ps-actions"><button type="button" wcButton variant="primary" [disabled]="busy()" (click)="create()">Create practice room</button></div>
          </section>
        }

        <section class="ps-card">
          <h2 class="ps-h2">Active practice rooms ({{ items().length }})</h2>
          <div class="ps-list">
            @for (r of items(); track r.id) {
              <div class="ps-item">
                <div class="ps-row"><strong>{{ r.scenario }}</strong><span class="ps-pill ps-pill--pass">Internal only</span></div>
                <div class="ps-small">Focus: {{ r.focus }} · Owner: {{ r.owner }}</div>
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
export class PracticeRoomsPage {
  private readonly api = inject(EnablementPartnerApi);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly actionError = signal('');
  protected readonly notice = signal('');
  protected readonly busy = signal(false);
  protected readonly items = signal<readonly PracticeRoomItem[]>([]);
  protected readonly canCreate = signal(false);
  protected readonly scenario = signal('');
  protected readonly focus = signal('Discovery & Objection Handling');

  constructor() { void this.load(); }

  protected async load(): Promise<void> {
    this.state.set('loading'); this.error.set('');
    try {
      const res = await firstValueFrom(this.api.getPracticeRooms());
      this.items.set(res.items);
      this.canCreate.set(res.access.create);
      this.state.set('ready');
    } catch (e) {
      this.error.set(commercialProblemText(e, 'Could not load practice rooms.'));
      this.state.set('error');
    }
  }

  protected async create(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.notice.set(''); this.actionError.set('');
    try {
      await firstValueFrom(this.api.createPracticeRoom({ scenario: this.scenario().trim(), focus: this.focus().trim() }));
      this.scenario.set('');
      this.notice.set('Private practice room created.');
      const res = await firstValueFrom(this.api.getPracticeRooms());
      this.items.set(res.items);
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not create practice room.'));
    } finally { this.busy.set(false); }
  }
}
