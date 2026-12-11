import { ChangeDetectionStrategy, Component, TemplateRef, computed, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { AdminApi, newIdempotencyKey } from '@wc/api/lib/domains/admin/admin.api';
import type { AccessOptions, GrantRequest, PeoplePage, Person, PersonRow, Review, ReviewItem, ReviewState } from '@wc/api/lib/domains/admin/admin.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcBanner, WcToastService } from '@wc/ui/lib/feedback';
import { WcSearchField, WcSegmented } from '@wc/ui/lib/forms';
import { WcDatePipe } from '@wc/ui/lib/format/pipes';
import { WcTabs } from '@wc/ui/lib/navigation/tabs.component';
import { WcDialog, WcSidePanel } from '@wc/ui/lib/overlays';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { WcDataTable } from '@wc/ui/lib/table/data-table.component';
import type { WcColumn, WcTableState } from '@wc/ui/lib/table/table.models';
import { Observable, firstValueFrom } from 'rxjs';
import { AddPersonPanel, AddPersonPanelData } from './add-person.panel';
import { isStale, itemTone, personTone, problemText, quarterName } from './admin.shared';
import { NoteDialog, NoteDialogData, NoteDialogResult } from './note.dialog';
import { PersonPanel, PersonPanelData } from './person.panel';

type Tab = 'people' | 'requests' | 'review';
type Load = 'loading' | 'ready' | 'error';
type ItemFilter = 'all' | 'open' | 'remove';

/**
 * DS-ADM-01 People and access (SC-A02).
 *
 * Strategy: an administrator adds people and asks for the roles they need at a scope (everything, a business unit, a
 * product line, a region or one deal); someone other than the asker approves it, usually security. Once a quarter
 * the administrator goes through every role held and security confirms the result. A line administrator reads who
 * holds roles on their own line. They reach it from the admin console's menu.
 * Architecture: one page with three peer tabs, People (default), Waiting for approval and Access review, because they
 * are one register seen three ways and the same two people move between them. A person opens in a side panel over
 * the list, so the list keeps its place. Rejected: a separate approvals page, which would split the four-eyes pair
 * across two places.
 * Interaction: people sort by name and filter as you type; requests that wait come first; nobody approves their own
 * request or a role of their own (the button is absent and a sentence says why); removing a role or rejecting asks for
 * a reason; a version clash reloads and says so.
 */
@Component({
  selector: 'ds-adm-people',
  imports: [WcPageHeader, WcTabs, WcDataTable, WcStatusChip, WcBanner, WcButton, WcSearchField, WcSegmented, TranslocoPipe, WcDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './people-access.page.html',
  styleUrl: './people-access.page.scss',
})
export class PeopleAccessPage {
  private readonly api = inject(AdminApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly panel = inject(WcSidePanel);
  private readonly dialog = inject(WcDialog);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);

  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });

  protected readonly load = signal<Load>('loading');
  protected readonly error = signal('');
  protected readonly stale = signal(false);
  protected readonly page = signal<PeoplePage | null>(null);
  protected readonly options = signal<AccessOptions | null>(null);
  protected readonly requests = signal<readonly GrantRequest[]>([]);
  protected readonly review = signal<ReviewState | null>(null);
  protected readonly query = signal('');
  protected readonly itemFilter = signal<ItemFilter>('all');
  protected readonly busy = signal<string | null>(null);

  /** Administrators and security see requests and the review; a line administrator sees only people. */
  protected readonly full = computed(() => !!this.page()?.counts);
  protected readonly tab = computed<Tab>(() => {
    const t = this.params().get('tab');
    return this.full() && (t === 'requests' || t === 'review') ? t : 'people';
  });

  protected readonly roleNames = computed(() => Object.fromEntries((this.options()?.roles ?? []).map((r) => [r.code, r.name])));
  protected readonly rows = computed(() => {
    const q = this.query().trim().toLowerCase();
    const all = this.page()?.items ?? [];
    if (!q) return all;
    const names = this.roleNames();
    return all.filter((p) => `${p.name} ${p.jobTitle ?? ''} ${p.login} ${p.roles.map((r) => names[r] ?? r).join(' ')}`.toLowerCase().includes(q));
  });
  protected readonly waiting = computed(() => this.requests().filter((r) => r.status === 'PENDING'));
  protected readonly decided = computed(() => this.requests().filter((r) => r.status !== 'PENDING').slice(-8).reverse());
  protected readonly rev = computed<Review | null>(() => this.review()?.review ?? null);
  protected readonly items = computed(() => {
    const r = this.rev();
    if (!r) return [];
    const f = this.itemFilter();
    return r.items.filter((i) => f === 'all' || (f === 'open' ? !i.decision && !i.ended : i.decision === 'REMOVE'));
  });
  /** Lines this person can still decide (their own go to someone else; ended roles need nothing). */
  protected readonly mineToDecide = computed(() => (this.rev()?.items ?? []).filter((i) => i.actions.includes('keep') && !i.decision).length);

  protected readonly tabs = computed(() => {
    const t = [{ id: 'people', label: this.t('tab.people'), count: this.page()?.items.length ?? 0 }];
    if (this.full()) {
      t.push({ id: 'requests', label: this.t('tab.requests'), count: this.waiting().length });
      t.push({ id: 'review', label: this.t('tab.review'), count: this.mineToDecide() });
    }
    return t;
  });
  protected readonly filterOptions = computed(() => [
    { value: 'all' as ItemFilter, label: this.t('review.filter.all') },
    { value: 'open' as ItemFilter, label: this.t('review.filter.open') },
    { value: 'remove' as ItemFilter, label: this.t('review.filter.remove') },
  ]);

  private readonly personCell = viewChild.required<TemplateRef<{ $implicit: PersonRow }>>('personCell');
  private readonly rolesCell = viewChild.required<TemplateRef<{ $implicit: PersonRow }>>('rolesCell');
  private readonly statusCell = viewChild.required<TemplateRef<{ $implicit: PersonRow }>>('statusCell');
  private readonly whoCell = viewChild.required<TemplateRef<{ $implicit: ReviewItem }>>('whoCell');
  private readonly decisionCell = viewChild.required<TemplateRef<{ $implicit: ReviewItem }>>('decisionCell');

  protected readonly columns = computed<WcColumn<PersonRow>[]>(() => {
    const cols: WcColumn<PersonRow>[] = [
      { id: 'person', header: this.t('people.col.person'), type: 'custom', value: (p) => p.name, cell: this.personCell(), priority: 'title', width: '34%' },
      { id: 'roles', header: this.t('people.col.roles'), type: 'custom', value: (p) => p.roles.length, cell: this.rolesCell(), priority: 'key' },
    ];
    if (this.full()) cols.push({ id: 'status', header: this.t('people.col.status'), type: 'custom', value: (p) => p.status ?? '', cell: this.statusCell(), priority: 'status', minWidth: 160 });
    return cols;
  });
  protected readonly itemColumns = computed<WcColumn<ReviewItem>[]>(() => [
    { id: 'who', header: this.t('review.col.who'), type: 'custom', value: (i) => i.person.name, cell: this.whoCell(), priority: 'title', width: '40%' },
    { id: 'scope', header: this.t('review.col.scope'), type: 'text', value: (i) => i.scope.name, priority: 'key', hidePriority: 2 },
    { id: 'decision', header: this.t('review.col.decision'), type: 'custom', value: (i) => i.decision ?? '', cell: this.decisionCell(), priority: 'status', minWidth: 230 },
  ]);

  constructor() {
    void this.reload();
  }

  protected t(key: string, params?: Record<string, unknown>): string {
    return this.i18n.translate(`admin.${key}`, params);
  }

  protected readonly ptone = personTone;
  protected readonly itone = itemTone;
  protected readonly quarter = quarterName;
  protected readonly roleNameOf = (code: string): string => this.roleNames()[code] ?? code;
  protected readonly trackPerson =(p: PersonRow) => p.login;
  protected readonly trackItem = (i: ReviewItem) => String(i.id);

  protected async reload(): Promise<void> {
    this.load.set('loading');
    try {
      const [page, opts] = await Promise.all([firstValueFrom(this.api.people()), firstValueFrom(this.api.options())]);
      this.page.set(page);
      this.options.set(opts);
      if (page.counts) {
        const [req, rev] = await Promise.all([firstValueFrom(this.api.requests('all')), firstValueFrom(this.api.currentReview())]);
        this.requests.set(req.items);
        this.review.set(rev);
      }
      this.load.set('ready');
    } catch (e) {
      this.error.set(problemText(e, ''));
      this.load.set('error');
    }
  }

  /** Quietly refreshes after a change in a panel, keeping the page on screen. */
  private async refresh(): Promise<void> {
    try {
      this.page.set(await firstValueFrom(this.api.people()));
      if (this.full()) {
        const [req, rev] = await Promise.all([firstValueFrom(this.api.requests('all')), firstValueFrom(this.api.currentReview())]);
        this.requests.set(req.items);
        this.review.set(rev);
      }
    } catch {
      /* the next full load says what went wrong */
    }
  }

  protected selectTab(id: string): void {
    void this.router.navigate([], { queryParams: { tab: id === 'people' ? null : id }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected tableState(): WcTableState {
    const s = this.load();
    if (s === 'loading') return 'loading';
    if (s === 'error') return 'error';
    if (!this.page()?.items.length) return 'empty';
    return this.rows().length ? 'ready' : 'no-results';
  }

  protected itemState(): WcTableState {
    if (this.load() === 'loading') return 'loading';
    if (!this.rev()?.items.length) return 'empty';
    return this.items().length ? 'ready' : 'no-results';
  }

  // ------------------------------------------------------------------ people

  protected open(login: string): void {
    this.panel.open<PersonPanel, PersonPanelData, boolean>(PersonPanel, {
      data: { login, options: this.options(), changed: () => void this.refresh() },
      modal: true,
      width: 'medium',
      surfaceName: 'admin.person.surface',
    });
  }

  protected add(): void {
    const ref = this.panel.open<AddPersonPanel, AddPersonPanelData, Person>(AddPersonPanel, {
      data: { options: this.options() },
      modal: true,
      surfaceName: 'admin.add.title',
    });
    ref.afterClosed().subscribe((p) => {
      if (!p) return;
      this.toast.show({ tone: 'success', message: this.t('add.done', { name: p.name }) });
      void this.refresh().then(() => this.open(p.login));
    });
  }

  // ------------------------------------------------------------------ requests

  protected async approve(r: GrantRequest): Promise<void> {
    const out = await this.note<GrantRequest>({
      title: this.t('requests.approveTitle', { role: r.roleName, name: r.person.name }),
      subtitle: r.scope.name,
      body: this.t('requests.approveBody'),
      label: this.t('requests.noteOptional'),
      required: false,
      multiline: true,
      maxLength: 400,
      confirmLabel: this.t('requests.approve'),
      fillReason: '',
      failed: this.t('failed'),
      send: (text) => this.api.decide(r.id, 'approve', r.version, text || undefined),
      testId: 'DS-ADM-01__approve',
    });
    if (out === 'stale') return this.staleReload();
    if (out) {
      this.toast.show({ tone: 'success', message: this.t('requests.approved', { name: r.person.name }) });
      await this.refresh();
    }
  }

  protected async reject(r: GrantRequest): Promise<void> {
    const out = await this.note<GrantRequest>({
      title: this.t('requests.rejectTitle', { role: r.roleName, name: r.person.name }),
      subtitle: r.scope.name,
      body: this.t('requests.rejectBody'),
      label: this.t('requests.noteRequired'),
      required: true,
      multiline: true,
      maxLength: 400,
      confirmLabel: this.t('requests.reject'),
      danger: true,
      fillReason: this.t('requests.fillNote'),
      failed: this.t('failed'),
      send: (text) => this.api.decide(r.id, 'reject', r.version, text),
      testId: 'DS-ADM-01__reject',
    });
    if (out === 'stale') return this.staleReload();
    if (out) {
      this.toast.show({ tone: 'success', message: this.t('requests.rejected') });
      await this.refresh();
    }
  }

  protected async withdraw(r: GrantRequest): Promise<void> {
    await this.change(`w${r.id}`, () => this.api.decide(r.id, 'withdraw', r.version), this.t('person.requests.withdrawn'));
  }

  // ------------------------------------------------------------------ the access review

  protected async start(): Promise<void> {
    await this.change('start', () => this.api.startReview(newIdempotencyKey()), this.t('review.started'));
  }

  protected async keep(i: ReviewItem): Promise<void> {
    const r = this.rev();
    if (!r) return;
    await this.change(`k${i.id}`, () => this.api.decideItem(r.id, i.id, r.version, 'KEEP'), '', (next) => this.setReview(next));
  }

  protected async remove(i: ReviewItem): Promise<void> {
    const r = this.rev();
    if (!r) return;
    const out = await this.note<Review>({
      title: this.t('review.removeTitle', { role: i.roleName, name: i.person.name }),
      subtitle: i.scope.name,
      body: this.t('review.removeBody'),
      label: this.t('review.removeLabel'),
      required: true,
      multiline: true,
      maxLength: 400,
      confirmLabel: this.t('review.removeDo'),
      danger: true,
      fillReason: this.t('review.removeFill'),
      failed: this.t('failed'),
      send: (text) => this.api.decideItem(r.id, i.id, r.version, 'REMOVE', text),
      testId: 'DS-ADM-01__remove',
    });
    if (out === 'stale') return this.staleReload();
    if (out) this.setReview(out);
  }

  protected async submit(): Promise<void> {
    const r = this.rev();
    if (!r) return;
    const ok = await this.dialog.confirm({
      tone: 'warning',
      title: this.t('review.submitTitle'),
      body: this.t('review.submitBody', { kept: r.counts.kept, removed: r.counts.removed }),
      confirmLabel: this.t('review.submit'),
    });
    if (!ok) return;
    await this.change('submit', () => this.api.reviewAction(r.id, 'submit', r.version), this.t('review.submitted'));
  }

  protected async confirm(): Promise<void> {
    const r = this.rev();
    if (!r) return;
    const out = await this.note<Review>({
      title: this.t('review.confirmTitle', { period: quarterName(r.period) }),
      body: this.t('review.confirmBody', { removed: r.counts.removed }),
      label: this.t('requests.noteOptional'),
      required: false,
      multiline: true,
      maxLength: 1000,
      confirmLabel: this.t('review.confirm'),
      fillReason: '',
      failed: this.t('failed'),
      send: (text) => this.api.reviewAction(r.id, 'confirm', r.version, text || undefined),
      testId: 'DS-ADM-01__confirm',
    });
    if (out === 'stale') return this.staleReload();
    if (out) {
      this.toast.show({ tone: 'success', message: this.t('review.confirmed') });
      await this.refresh();
    }
  }

  protected async sendBack(): Promise<void> {
    const r = this.rev();
    if (!r) return;
    const out = await this.note<Review>({
      title: this.t('review.returnTitle'),
      body: this.t('review.returnBody'),
      label: this.t('requests.noteRequired'),
      required: true,
      multiline: true,
      maxLength: 1000,
      confirmLabel: this.t('review.return'),
      fillReason: this.t('requests.fillNote'),
      failed: this.t('failed'),
      send: (text) => this.api.reviewAction(r.id, 'return', r.version, text),
      testId: 'DS-ADM-01__return',
    });
    if (out === 'stale') return this.staleReload();
    if (out) {
      this.toast.show({ tone: 'success', message: this.t('review.returned') });
      this.setReview(out);
    }
  }

  protected openCount(r: Review): number {
    return r.items.filter((i) => !i.decision && !i.ended).length;
  }

  private setReview(r: Review): void {
    this.review.update((s) => (s ? { ...s, review: r, actions: [] } : s));
  }

  // ------------------------------------------------------------------ plumbing

  private async change<T>(id: string, call: () => Observable<T>, done: string, apply?: (v: T) => void): Promise<void> {
    if (this.busy()) return;
    this.busy.set(id);
    try {
      const v = await firstValueFrom(call());
      if (apply) apply(v);
      else await this.refresh();
      if (done) this.toast.show({ tone: 'success', message: done });
    } catch (e) {
      if (isStale(e)) await this.staleReload();
      else this.toast.show({ tone: 'error', message: problemText(e, this.t('failed')) });
    } finally {
      this.busy.set(null);
    }
  }

  private async note<T>(d: NoteDialogData<T>): Promise<T | 'stale' | null> {
    const ref = this.dialog.open<NoteDialog<T>, NoteDialogData<T>, NoteDialogResult<T>>(NoteDialog, { data: d, size: 'medium' });
    const r = await firstValueFrom(ref.afterClosed());
    if (!r) return null;
    return r.kind === 'stale' ? 'stale' : r.value;
  }

  private async staleReload(): Promise<void> {
    await this.refresh();
    this.stale.set(true);
  }
}
