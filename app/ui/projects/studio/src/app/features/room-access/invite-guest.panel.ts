import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { RoomAccessApi } from '@wc/api/lib/domains/room/room.api';
import type { GuestList, InviteDraft, InviteIssued, InvitePreview } from '@wc/api/lib/domains/room/room.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcBanner } from '@wc/ui/lib/feedback';
import { WcField, WcInput, WcSegmented, WcSelect } from '@wc/ui/lib/forms';
import { WC_SIDE_PANEL_DATA, WcSidePanelRef, WcSidePanelShell } from '@wc/ui/lib/overlays';
import { firstValueFrom } from 'rxjs';
import { newIdempotencyKey } from '@wc/api/lib/common/api-base';
import { LINK_DAY_CHOICES, problemText } from './room-access.shared';

export interface InviteGuestPanelData {
  readonly roomId: string;
  readonly list: GuestList;
}

/**
 * Invite someone (DS-SEL-01, side panel, EV-ACC-04): their name, work email and role, how long the link works; then
 * the email exactly as they will get it; then Send. The service checks every field, so a refusal (a person already in
 * the room, a bad address) shows its own sentence. One Idempotency-Key per panel, so a double press sends once.
 */
@Component({
  selector: 'ds-invite-guest',
  imports: [WcSidePanelShell, WcButton, WcBanner, WcField, WcInput, WcSelect, WcSegmented, FormsModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-side-panel [title]="'roomAccess.invite.title' | transloco" [subtitle]="data.list.room.bank">
      <div class="ds-inv">
        @if (error()) {
          <wc-banner tone="error" scope="form" [title]="'roomAccess.failed' | transloco" [body]="error()" [announce]="true" />
        }
        @if (!preview()) {
          <wc-field [label]="'roomAccess.invite.name' | transloco" [required]="true">
            <input wcInput type="text" autocomplete="name" maxlength="200" [ngModel]="name()" (ngModelChange)="name.set($event)" data-testid="DS-SEL-01__inv-name" />
          </wc-field>
          <wc-field [label]="'roomAccess.invite.email' | transloco" [required]="true">
            <input wcInput type="email" autocomplete="email" maxlength="200" [ngModel]="email()" (ngModelChange)="email.set($event)" data-testid="DS-SEL-01__inv-email" />
          </wc-field>
          <wc-field [label]="'roomAccess.invite.role' | transloco" [required]="true" [hint]="'roomAccess.invite.roleHint' | transloco">
            <wc-select [options]="roles" [value]="role()" (valueChange)="role.set($event)" data-testid="DS-SEL-01__inv-role" />
          </wc-field>
          <wc-segmented [label]="'roomAccess.invite.days' | transloco" [options]="dayOptions" [value]="days()" (valueChange)="days.set($event ?? 14)" />
        } @else {
          <section class="ds-inv__mail" [attr.aria-label]="'roomAccess.invite.previewTitle' | transloco" data-testid="DS-SEL-01__inv-preview">
            <h3 class="ds-inv__h">{{ 'roomAccess.invite.previewTitle' | transloco }}</h3>
            <dl class="ds-inv__head">
              <dt>{{ 'roomAccess.invite.to' | transloco }}</dt><dd>{{ preview()!.to }}</dd>
              <dt>{{ 'roomAccess.invite.subject' | transloco }}</dt><dd>{{ preview()!.subject }}</dd>
            </dl>
            <div class="ds-inv__body">
              @for (p of preview()!.body; track $index) { <p>{{ p }}</p> }
            </div>
          </section>
          <p class="ds-inv__note">{{ 'roomAccess.invite.linkNote' | transloco }}</p>
        }
      </div>
      <div wcPanelFooter>
        @if (!preview()) {
          <button wcButton variant="ghost" type="button" (click)="ref.close()">{{ 'common.cancel' | transloco }}</button>
          <button wcButton variant="primary" type="button" [loading]="busy()" [disabledReason]="reason()" (click)="toPreview()" data-testid="DS-SEL-01__inv-next">
            {{ 'roomAccess.invite.next' | transloco }}
          </button>
        } @else {
          <button wcButton variant="ghost" type="button" (click)="preview.set(null)">{{ 'roomAccess.invite.back' | transloco }}</button>
          <button wcButton variant="primary" type="button" [loading]="busy()" (click)="send()" data-testid="DS-SEL-01__inv-send">
            {{ 'roomAccess.invite.send' | transloco }}
          </button>
        }
      </div>
    </wc-side-panel>
  `,
  styles: `
    .ds-inv { display: grid; gap: var(--wc-space-4); }
    .ds-inv__mail { padding: var(--wc-space-4); border: 1px solid var(--color-divider); border-radius: var(--wc-radius-card); background: var(--color-bg); min-width: 0; }
    .ds-inv__h { margin: 0 0 var(--wc-space-3); font: var(--wc-type-sh2); }
    .ds-inv__head { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--wc-space-1) var(--wc-space-3); margin: 0 0 var(--wc-space-3);
      font: var(--wc-type-body-s); dt { color: var(--wc-color-text-secondary); } dd { margin: 0; overflow-wrap: anywhere; } }
    .ds-inv__body p { margin: 0 0 var(--wc-space-2); font: var(--wc-type-body-m); overflow-wrap: anywhere; }
    .ds-inv__note { margin: 0; font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
  `,
})
export class InviteGuestPanel {
  protected readonly data = inject<InviteGuestPanelData>(WC_SIDE_PANEL_DATA);
  protected readonly ref = inject<WcSidePanelRef<InviteIssued>>(WcSidePanelRef);
  private readonly api = inject(RoomAccessApi);
  private readonly i18n = inject(TranslocoService);
  private readonly key = newIdempotencyKey();

  protected readonly roles = this.data.list.roles.map((r) => ({ value: r.code, label: r.title }));
  protected readonly dayOptions = LINK_DAY_CHOICES.map((d) => ({ value: d as number, label: this.i18n.translate('roomAccess.guests.daysOption', { days: d }) }));
  protected readonly name = signal('');
  protected readonly email = signal('');
  protected readonly role = signal<string | null>(null);
  protected readonly days = signal<number>(this.data.list.defaults.linkDays);
  protected readonly preview = signal<InvitePreview | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly reason = computed(() =>
    this.name().trim() && this.email().trim() && this.role() ? '' : this.i18n.translate('roomAccess.invite.fill'),
  );

  private draft(): InviteDraft {
    return { name: this.name().trim(), email: this.email().trim(), role: this.role()!, linkDays: this.days() };
  }

  protected async toPreview(): Promise<void> {
    if (this.reason() || this.busy()) return;
    await this.run(async () => this.preview.set(await firstValueFrom(this.api.previewInvite(this.data.roomId, this.draft()))));
  }

  protected async send(): Promise<void> {
    if (this.busy()) return;
    await this.run(async () => this.ref.forceClose(await firstValueFrom(this.api.invite(this.data.roomId, this.draft(), this.key))));
  }

  private async run(fn: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await fn();
    } catch (e) {
      this.error.set(problemText(e, this.i18n.translate('roomAccess.failed')));
      this.preview.set(null);
    } finally {
      this.busy.set(false);
    }
  }
}
