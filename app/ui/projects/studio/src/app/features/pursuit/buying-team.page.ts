import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { PursuitApi } from '@wc/api/lib/domains/pursuit/pursuit.api';
import { IdempotentAction } from '@wc/api/lib/common/api-base';
import type { ClientRoleCode, MicrositeGuest, MicrositeRecord } from '@wc/api/lib/domains/pursuit/pursuit.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { WcDatePipe, WcDateTimePipe } from '@wc/ui/lib/format/pipes';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { problemText } from './pursuit-context';

@Component({
  selector: 'ds-buying-team',
  imports: [FormsModule, TranslocoPipe, WcPageHeader, WcButton, WcSkeleton, WcState, WcDatePipe, WcDateTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./pursuit.scss'],
  templateUrl: './buying-team.page.html',
})
export class BuyingTeamPage {
  private readonly api = inject(PursuitApi);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  private readonly inviteAction = new IdempotentAction();

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly rooms = signal<readonly MicrositeRecord[]>([]);
  protected readonly selectedId = signal('');
  protected readonly name = signal('');
  protected readonly email = signal('');
  protected readonly role = signal<ClientRoleCode>('PBE');
  protected readonly expiryDays = signal(30);
  protected readonly busy = signal(false);

  protected readonly current = computed(() => this.rooms().find((r) => r.id === this.selectedId()) ?? this.rooms()[0] ?? null);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const res = await firstValueFrom(this.api.listMicrosites());
      this.rooms.set(res.items);
      this.selectedId.set(res.items[0]?.id ?? '');
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  private replace(updated: MicrositeRecord): void {
    this.rooms.update((list) => list.map((r) => (r.id === updated.id ? updated : r)));
  }

  protected async invite(): Promise<void> {
    const r = this.current();
    if (!r || this.busy() || !this.name().trim() || !this.email().trim()) return;
    this.busy.set(true);
    try {
      const body = {
        name: this.name().trim(),
        email: this.email().trim(),
        role: this.role(),
        expiryDays: this.expiryDays(),
      };
      const updated = await firstValueFrom(this.api.inviteGuest(r.id, body, this.inviteAction.key(body)));
      this.inviteAction.done();
      this.replace(updated);
      this.toast.show({ tone: 'success', message: this.i18n.translate('pursuit.guests.invitedToast', { name: this.name().trim() }) });
      this.name.set('');
      this.email.set('');
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('pursuit.guests.failed')) });
    } finally {
      this.busy.set(false);
    }
  }

  protected async updateAccess(guest: MicrositeGuest, action: 'extend' | 'reissue' | 'expire'): Promise<void> {
    const r = this.current();
    if (!r || this.busy()) return;
    this.busy.set(true);
    try {
      this.replace(await firstValueFrom(this.api.updateGuestAccess(r.id, guest.id, action, r.version)));
      this.toast.show({ tone: 'success', message: this.i18n.translate('pursuit.guests.actionToast', { name: guest.name }) });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('pursuit.guests.failed')) });
    } finally {
      this.busy.set(false);
    }
  }

  protected async copyLink(url: string): Promise<void> {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(url);
      this.toast.show({ tone: 'success', message: this.i18n.translate('pursuit.common.linkCopied') });
    } catch {
      this.toast.show({ tone: 'error', message: this.i18n.translate('pursuit.common.linkCopyFailed') });
    }
  }
}
