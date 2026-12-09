import { ChangeDetectionStrategy, Component, TemplateRef, computed, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LucideCalendarPlus, LucideLink, LucideTimerOff, LucideUserMinus } from '@lucide/angular';
import { RoomAccessApi } from '@wc/api/lib/domains/room/room.api';
import type { GuestList, InviteIssued, Plan, PlanStep, RoomGuest, SellerQuestion, SellerQuestionList, SellerRoom } from '@wc/api/lib/domains/room/room.models';
import { WcBusinessDateService } from '@wc/core';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import type { WcMenuItem } from '@wc/ui/lib/core/types';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcBanner, WcToastService } from '@wc/ui/lib/feedback';
import { WcField, WcInput, WcSelect } from '@wc/ui/lib/forms';
import { WcDatePipe } from '@wc/ui/lib/format/pipes';
import { formatDate } from '@wc/ui/lib/format/format';
import { WcTabs } from '@wc/ui/lib/navigation/tabs.component';
import { WcDialog, WcSidePanel } from '@wc/ui/lib/overlays';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { WcDataTable, WcRowAction } from '@wc/ui/lib/table/data-table.component';
import type { WcColumn, WcTableState } from '@wc/ui/lib/table/table.models';
import { Observable, firstValueFrom } from 'rxjs';
import { screenById } from '../../core/consoles';
import { InviteGuestPanel, InviteGuestPanelData } from './invite-guest.panel';
import { IssuedLinkDialog } from './issued-link.dialog';
import { LinkDaysDialog, LinkDaysDialogData, LinkDaysResult } from './link-days.dialog';
import { guestTone, isStale, orderGuests, problemText } from './room-access.shared';

type Tab = 'guests' | 'questions' | 'plan';
type Load = 'loading' | 'ready' | 'error' | 'none';

/**
 * DS-SEL-01 Buying-team access (SC-C09; journey UJ-C03), with the room's two live conversations beside it.
 *
 * Strategy: the seller decides who from the bank sees the room and for how long (EV-ACC-04 invite, EV-ACC-06/07 a link
 * ending or ended), and answers what the buying team asks (EV-ENG-02). They find it on the seller console's menu.
 * Architecture: one page per room with three peer tabs, Buying team (default), Questions and Plan, because the three
 * are the same relationship seen three ways and a seller moves between them in one sitting. Rejected: answering
 * questions from the seller's day page, which is a broader inbox across deals and would split one room across two
 * places. Invite is a side panel (details, then the email as sent, then Send), the new link a dialog shown once.
 * Interaction: guests needing a look come first (ending soon, then ended); row actions sit in the row's menu; ending a
 * link or removing someone asks first; a version clash reloads and says so.
 */
@Component({
  selector: 'ds-room-access',
  imports: [WcPageHeader, WcTabs, WcDataTable, WcStatusChip, WcBanner, WcButton, WcField, WcInput, WcSelect, FormsModule, TranslocoPipe, WcDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './room-access.page.html',
  styleUrl: './room-access.page.scss',
})
export class RoomAccessPage {
  private readonly api = inject(RoomAccessApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly panel = inject(WcSidePanel);
  private readonly dialog = inject(WcDialog);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  private readonly dates = inject(WcBusinessDateService);
  protected readonly screen = screenById('DS-SEL-01');

  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  protected readonly tab = computed<Tab>(() => {
    const t = this.params().get('tab');
    return t === 'questions' || t === 'plan' ? t : 'guests';
  });

  protected readonly rooms = signal<readonly SellerRoom[]>([]);
  protected readonly roomId = computed(() => {
    const asked = this.params().get('room');
    const list = this.rooms();
    return list.find((r) => r.id === asked)?.id ?? list[0]?.id ?? null;
  });
  protected readonly room = computed(() => this.rooms().find((r) => r.id === this.roomId()) ?? null);
  protected readonly roomOptions = computed(() => this.rooms().map((r) => ({ value: r.id, label: `${r.bank}, ${r.title}` })));

  protected readonly load = signal<Load>('loading');
  protected readonly error = signal('');
  protected readonly stale = signal(false);
  protected readonly guests = signal<GuestList | null>(null);
  protected readonly questions = signal<SellerQuestionList | null>(null);
  protected readonly plan = signal<Plan | null>(null);
  protected readonly drafts = signal<Readonly<Record<number, string>>>({});
  protected readonly sending = signal<number | null>(null);
  protected readonly ticking = signal<string | null>(null);

  protected readonly today = computed(() => this.guests()?.businessDate ?? this.dates.businessDate());
  protected readonly rows = computed(() => orderGuests(this.guests()?.items ?? []));
  protected readonly canInvite = computed(() => !!this.guests());
  protected readonly attention = computed(() => this.rows().filter((g) => g.endingSoon || g.status === 'expired').length);
  protected readonly waiting = computed(() => (this.questions()?.items ?? []).filter((q) => q.status === 'waiting'));
  protected readonly answered = computed(() => (this.questions()?.items ?? []).filter((q) => q.status === 'answered'));

  protected readonly tabs = computed(() => [
    { id: 'guests', label: this.t('tab.guests'), count: (this.guests()?.items ?? []).filter((g) => g.status !== 'removed').length },
    { id: 'questions', label: this.t('tab.questions'), count: this.questions()?.waiting ?? 0 },
    { id: 'plan', label: this.t('tab.plan') },
  ]);

  private readonly personCell = viewChild.required<TemplateRef<{ $implicit: RoomGuest }>>('personCell');
  private readonly linkCell = viewChild.required<TemplateRef<{ $implicit: RoomGuest }>>('linkCell');
  private readonly seenCell = viewChild.required<TemplateRef<{ $implicit: RoomGuest }>>('seenCell');

  protected readonly columns = computed<WcColumn<RoomGuest>[]>(() => [
    { id: 'person', header: this.t('guests.col.person'), type: 'custom', value: (g) => g.name, cell: this.personCell(), priority: 'title', width: '34%' },
    { id: 'role', header: this.t('guests.col.role'), type: 'text', value: (g) => g.roleTitle, priority: 'key' },
    { id: 'link', header: this.t('guests.col.link'), type: 'custom', value: (g) => g.status, cell: this.linkCell(), priority: 'status', minWidth: 190 },
    { id: 'seen', header: this.t('guests.col.seen'), type: 'custom', value: (g) => g.lastSeenAt ?? '', cell: this.seenCell(), priority: 'key', hidePriority: 2 },
  ]);

  constructor() {
    void this.start();
  }

  protected t(key: string, params?: Record<string, unknown>): string {
    return this.i18n.translate(`roomAccess.${key}`, params);
  }

  private async start(): Promise<void> {
    this.load.set('loading');
    try {
      this.rooms.set((await firstValueFrom(this.api.listRooms())).items);
      if (!this.roomId()) {
        this.load.set('none');
        return;
      }
      await this.reload();
    } catch (e) {
      this.error.set(problemText(e, ''));
      this.load.set('error');
    }
  }

  /** Reloads all three parts of the room (they are small, and a seller expects the counts to agree). */
  protected async reload(): Promise<void> {
    const id = this.roomId();
    if (!id) return this.start();
    this.load.set('loading');
    // Each part on its own: a refusal on questions or the plan leaves the buying team (and the other tab) working.
    const [g, q, p] = await Promise.allSettled([
      firstValueFrom(this.api.listGuests(id)),
      firstValueFrom(this.api.listQuestions(id)),
      firstValueFrom(this.api.getPlan(id)),
    ]);
    const failed: Record<string, string> = {};
    if (q.status === 'fulfilled') this.questions.set(q.value);
    else failed['questions'] = problemText(q.reason, '');
    if (p.status === 'fulfilled') this.plan.set(p.value);
    else failed['plan'] = problemText(p.reason, '');
    this.partError.set(failed);
    if (g.status === 'fulfilled') {
      this.guests.set(g.value);
      this.load.set('ready');
    } else {
      this.error.set(problemText(g.reason, ''));
      this.load.set('error');
    }
  }

  /** A tab whose part failed to load says so on that tab alone. */
  protected readonly partError = signal<Record<string, string>>({});
  protected readonly tabError = computed(() => (this.tab() === 'guests' ? null : this.partError()[this.tab()] ?? null));

  protected selectTab(id: string): void {
    void this.router.navigate([], { queryParams: { tab: id === 'guests' ? null : id }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected selectRoom(id: string | null): void {
    if (!id || id === this.roomId()) return;
    void this.router.navigate([], { queryParams: { room: id }, queryParamsHandling: 'merge', replaceUrl: true }).then(() => this.reload());
  }

  protected tableState(): WcTableState {
    const s = this.load();
    if (s === 'loading') return 'loading';
    if (s === 'error') return 'error';
    return this.rows().length ? 'ready' : 'empty';
  }

  protected readonly trackBy = (g: RoomGuest) => String(g.id);
  protected readonly tone = guestTone;

  // ------------------------------------------------------------------ buying team

  protected readonly rowActions = (g: RoomGuest): WcMenuItem[] => {
    if (g.status === 'removed') return [];
    const items: WcMenuItem[] = [{ id: 'extend', label: this.t('guests.action.extend'), icon: LucideCalendarPlus }];
    items.push({ id: 'reissue', label: this.t('guests.action.reissue'), icon: LucideLink });
    if (g.status === 'active' || g.status === 'invited') items.push({ id: 'expire', label: this.t('guests.action.expire'), icon: LucideTimerOff });
    items.push({ id: 'remove', label: this.t('guests.action.remove'), icon: LucideUserMinus });
    return items;
  };

  protected onRowAction(e: WcRowAction<RoomGuest>): void {
    if (e.id === 'extend' || e.id === 'reissue') void this.days(e.row, e.id);
    else if (e.id === 'expire') void this.expire(e.row);
    else if (e.id === 'remove') void this.remove(e.row);
  }

  protected invite(): void {
    const list = this.guests();
    const id = this.roomId();
    if (!list || !id) return;
    const ref = this.panel.open<InviteGuestPanel, InviteGuestPanelData, InviteIssued>(InviteGuestPanel, {
      data: { roomId: id, list },
      modal: true,
      surfaceName: 'roomAccess.invite.title',
    });
    ref.afterClosed().subscribe((issued) => {
      if (!issued) return;
      this.upsert(issued.guest);
      this.showLink(issued);
    });
  }

  private showLink(issued: InviteIssued): void {
    this.dialog.open(IssuedLinkDialog, { data: issued, size: 'medium' });
  }

  private upsert(g: RoomGuest): void {
    this.guests.update((l) => (l ? { ...l, items: l.items.some((x) => x.id === g.id) ? l.items.map((x) => (x.id === g.id ? g : x)) : [...l.items, g] } : l));
  }

  private async days(g: RoomGuest, kind: 'extend' | 'reissue'): Promise<void> {
    const ref = this.dialog.open<LinkDaysDialog, LinkDaysDialogData, LinkDaysResult>(LinkDaysDialog, {
      data: { roomId: this.roomId()!, guest: g, kind, today: this.today(), defaultDays: this.guests()?.defaults.linkDays ?? 14 },
      size: 'small',
    });
    const r = await firstValueFrom(ref.afterClosed());
    if (!r) return;
    if (r.kind === 'stale') return this.staleReload();
    if (r.kind === 'extend') {
      this.upsert(r.guest);
      this.toast.show({ tone: 'success', message: this.t('guests.extended', { date: this.say(r.guest.linkExpiresOn) }) });
    } else {
      this.upsert(r.issued.guest);
      this.showLink(r.issued);
    }
  }

  private async expire(g: RoomGuest): Promise<void> {
    const ok = await this.dialog.confirm({
      tone: 'warning',
      title: this.t('guests.expireTitle', { name: g.name }),
      body: this.t('guests.expireBody'),
      confirmLabel: this.t('guests.expireDo'),
    });
    if (!ok) return;
    await this.change(() => this.api.expire(this.roomId()!, g), this.t('guests.expired'));
  }

  private async remove(g: RoomGuest): Promise<void> {
    const ok = await this.dialog.confirm({
      tone: 'danger',
      title: this.t('guests.removeTitle', { name: g.name }),
      body: this.t('guests.removeBody'),
      confirmLabel: this.t('guests.removeDo'),
    });
    if (!ok) return;
    await this.change(() => this.api.remove(this.roomId()!, g), this.t('guests.removed', { name: g.name }));
  }

  private async change(call: () => Observable<RoomGuest>, done: string): Promise<void> {
    try {
      this.upsert(await firstValueFrom(call()));
      this.toast.show({ tone: 'success', message: done });
    } catch (e) {
      if (isStale(e)) return this.staleReload();
      this.toast.show({ tone: 'error', message: problemText(e, this.t('failed')) });
    }
  }

  private async staleReload(): Promise<void> {
    await this.reload();
    this.stale.set(true);
  }

  /** "22 Jan 2027". */
  private say(iso: string): string {
    return formatDate(iso, { long: true });
  }

  // ------------------------------------------------------------------ questions

  protected draft(q: SellerQuestion): string {
    return this.drafts()[q.id] ?? '';
  }

  protected setDraft(q: SellerQuestion, text: string): void {
    this.drafts.update((d) => ({ ...d, [q.id]: text }));
  }

  protected async answer(q: SellerQuestion): Promise<void> {
    const text = this.draft(q).trim();
    if (!text || this.sending() !== null) return;
    this.sending.set(q.id);
    try {
      const next = await firstValueFrom(this.api.answer(this.roomId()!, q, text));
      this.questions.update((l) => (l ? { ...l, waiting: l.waiting - 1, items: l.items.map((x) => (x.id === q.id ? next : x)) } : l));
      this.drafts.update((d) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== String(q.id))));
      this.toast.show({ tone: 'success', message: this.t('questions.sent') });
    } catch (e) {
      if (isStale(e)) await this.staleReload();
      else this.toast.show({ tone: 'error', message: problemText(e, this.t('failed')) });
    } finally {
      this.sending.set(null);
    }
  }

  // ------------------------------------------------------------------ plan

  protected overdue(s: PlanStep): boolean {
    return !s.done && s.due < (this.plan()?.businessDate ?? this.today());
  }

  protected async tick(s: PlanStep): Promise<void> {
    const p = this.plan();
    if (!p || this.ticking()) return;
    this.ticking.set(s.id);
    try {
      this.plan.set(await firstValueFrom(this.api.tickStep(this.roomId()!, s.id, !s.done, p.version)));
      this.toast.show({ tone: 'success', message: this.t(s.done ? 'plan.reopened' : 'plan.ticked') });
    } catch (e) {
      if (isStale(e)) await this.staleReload();
      else this.toast.show({ tone: 'error', message: problemText(e, this.t('failed')) });
    } finally {
      this.ticking.set(null);
    }
  }
}

