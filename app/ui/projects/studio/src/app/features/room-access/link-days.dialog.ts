import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { RoomAccessApi } from '@wc/api/lib/domains/room/room.api';
import type { InviteIssued, RoomGuest } from '@wc/api/lib/domains/room/room.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcBanner } from '@wc/ui/lib/feedback';
import { WcSegmented } from '@wc/ui/lib/forms';
import { WcDatePipe } from '@wc/ui/lib/format/pipes';
import { WcDialogShell } from '@wc/ui/lib/overlays';
import { firstValueFrom } from 'rxjs';
import { LINK_DAY_CHOICES, addDays, problemText } from './room-access.shared';

export interface LinkDaysDialogData {
  readonly roomId: string;
  readonly guest: RoomGuest;
  /** extend: the same link runs longer. reissue: a new link from today, the old one stops. */
  readonly kind: 'extend' | 'reissue';
  readonly today: string;
  readonly defaultDays: number;
}

export type LinkDaysResult = { readonly kind: 'extend'; readonly guest: RoomGuest } | { readonly kind: 'reissue'; readonly issued: InviteIssued } | { readonly kind: 'stale' };

/**
 * Extend a link, or send a new one (DS-SEL-01). One choice, how long, and the date it gives, worked out the way the
 * service works it out: an extension runs on from the current last day (from today when the link has ended); a new
 * link runs from today.
 */
@Component({
  selector: 'ds-link-days',
  imports: [WcDialogShell, WcButton, WcBanner, WcSegmented, TranslocoPipe, WcDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-dialog [title]="('roomAccess.guests.' + data.kind + 'Title') | transloco: { name: data.guest.name }" [subtitle]="data.guest.email">
      <div class="ds-days">
        @if (error()) {
          <wc-banner tone="error" scope="form" [title]="'roomAccess.failed' | transloco" [body]="error()" [announce]="true" />
        }
        <p class="ds-days__body">{{ ('roomAccess.guests.' + data.kind + 'Body') | transloco }}</p>
        <wc-segmented [label]="'roomAccess.guests.days' | transloco" [options]="options" [value]="days()" (valueChange)="days.set($event ?? data.defaultDays)" />
        <p class="ds-days__date" data-testid="DS-SEL-01__days-date">{{ 'roomAccess.guests.newDate' | transloco: { date: (until() | wcDate: 'long') } }}</p>
      </div>
      <div wcDialogFooter class="ds-days__foot">
        <button wcButton variant="ghost" type="button" (click)="ref.close()">{{ 'common.cancel' | transloco }}</button>
        <button wcButton variant="primary" type="button" [loading]="busy()" (click)="save()" data-testid="DS-SEL-01__days-save">
          {{ ('roomAccess.guests.' + data.kind + 'Do') | transloco }}
        </button>
      </div>
    </wc-dialog>
  `,
  styles: `
    .ds-days { display: grid; gap: var(--wc-space-4); }
    .ds-days__body { margin: 0; font: var(--wc-type-body-m); }
    .ds-days__date { margin: 0; font: var(--wc-type-body-m-bold); }
    .ds-days__foot { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--wc-space-3); width: 100%; }
  `,
})
export class LinkDaysDialog {
  protected readonly data = inject<LinkDaysDialogData>(MAT_DIALOG_DATA);
  protected readonly ref = inject<MatDialogRef<LinkDaysDialog, LinkDaysResult>>(MatDialogRef);
  private readonly api = inject(RoomAccessApi);
  private readonly i18n = inject(TranslocoService);

  protected readonly options = LINK_DAY_CHOICES.map((d) => ({ value: d as number, label: this.i18n.translate('roomAccess.guests.daysOption', { days: d }) }));
  protected readonly days = signal<number>(this.data.defaultDays);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly until = computed(() => {
    const g = this.data.guest;
    const from = this.data.kind === 'reissue' || g.status === 'expired' ? this.data.today : g.linkExpiresOn;
    return addDays(from, this.days());
  });

  protected async save(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      if (this.data.kind === 'extend') {
        this.ref.close({ kind: 'extend', guest: await firstValueFrom(this.api.extend(this.data.roomId, this.data.guest, this.days())) });
      } else {
        this.ref.close({ kind: 'reissue', issued: await firstValueFrom(this.api.reissue(this.data.roomId, this.data.guest, this.days())) });
      }
    } catch (e) {
      if ((e as { status?: number })?.status === 412) {
        this.ref.close({ kind: 'stale' });
        return;
      }
      this.error.set(problemText(e, this.i18n.translate('roomAccess.failed')));
    } finally {
      this.busy.set(false);
    }
  }
}
