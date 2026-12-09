import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { AdminApi, newIdempotencyKey } from '@wc/api/lib/domains/admin/admin.api';
import type { GroupMember, GroupSlot, LineSummary, OwnerGroup, Person } from '@wc/api/lib/domains/admin/admin.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import type { WcOption } from '@wc/ui/lib/core/types';
import { WcBanner, WcToastService } from '@wc/ui/lib/feedback';
import { WcField, WcInput, WcSelect } from '@wc/ui/lib/forms';
import { WcDialog } from '@wc/ui/lib/overlays';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { problemText } from './admin.shared';
import { NoteDialog, NoteDialogData, NoteDialogResult } from './note.dialog';

type Load = 'loading' | 'ready' | 'error' | 'none';

/**
 * DS-ADM-02 Owner group (SC-A04), one product line at a time.
 *
 * Strategy: each product line has an owner group: the people who own its answers, its pricing, its knowledge and its
 * sign-off. The line's own administrator names who fills each seat; an administrator can do it for any line. Adding
 * someone is a request that someone else approves, exactly as on the people page, so a seat shows who is waiting.
 * Architecture: one page per line, the line picked at the top, the seats as cards, because a line has six seats and the
 * question is always "who covers this one?". Rejected: a matrix of every line by every seat, which hides the waiting
 * requests and does not fit a phone.
 * Interaction: empty seats say so; adding asks for the person, the whole line or one region, and a reason; removing
 * asks for a reason; nobody removes themselves.
 */
@Component({
  selector: 'ds-adm-group',
  imports: [WcPageHeader, WcBanner, WcButton, WcField, WcInput, WcSelect, FormsModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './owner-group.page.html',
  styleUrl: './owner-group.page.scss',
})
export class OwnerGroupPage {
  private readonly api = inject(AdminApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(WcDialog);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });

  protected readonly load = signal<Load>('loading');
  protected readonly error = signal('');
  protected readonly stale = signal(false);
  protected readonly lines = signal<readonly LineSummary[]>([]);
  protected readonly group = signal<OwnerGroup | null>(null);
  protected readonly busy = signal(false);

  // add someone to a seat
  protected readonly adding = signal<string | null>(null);
  private key = newIdempotencyKey();
  protected readonly who = signal<string | null>(null);
  protected readonly where = signal<string>('line');
  protected readonly reason = signal('');
  protected readonly addError = signal('');

  protected readonly lineCode = computed(() => {
    const asked = this.params().get('line');
    const l = this.lines();
    return l.find((x) => x.code === asked)?.code ?? l[0]?.code ?? null;
  });
  protected readonly lineOptions = computed<WcOption<string>[]>(() => this.lines().map((l) => ({ value: l.code, label: l.name })));
  protected readonly candidateOptions = computed<WcOption<string>[]>(() =>
    (this.group()?.candidates ?? []).map((c) => ({ value: c.login, label: c.name, hint: c.jobTitle ?? undefined })),
  );
  protected readonly whereOptions = computed<WcOption<string>[]>(() => [
    { value: 'line', label: this.t('group.wholeLine') },
    ...(this.group()?.regions ?? []).map((r) => ({ value: r.code ?? '', label: r.name })),
  ]);
  protected readonly filled = computed(() => (this.group()?.slots ?? []).filter((s) => s.members.length).length);
  protected readonly addReason = computed(() => {
    if (!this.who()) return this.t('group.fillWho');
    if (!this.reason().trim()) return this.t('person.ask.fillReason');
    return '';
  });

  constructor() {
    void this.start();
  }

  protected t(key: string, params?: Record<string, unknown>): string {
    return this.i18n.translate(`admin.${key}`, params);
  }

  private async start(): Promise<void> {
    this.load.set('loading');
    try {
      const page = await firstValueFrom(this.api.lines());
      // a line administrator looks after their own line; an administrator, any line
      const mine = page.items.filter((l) => l.mine);
      this.lines.set(page.actions.includes('register') || !mine.length ? page.items : mine);
      if (!this.lineCode()) {
        this.load.set('none');
        return;
      }
      await this.reload();
    } catch (e) {
      this.error.set(problemText(e, ''));
      this.load.set('error');
    }
  }

  protected retry(): void {
    void this.start();
  }

  protected async reload(): Promise<void> {
    const code = this.lineCode();
    if (!code) return;
    this.load.set('loading');
    try {
      this.group.set(await firstValueFrom(this.api.group(code)));
      this.load.set('ready');
    } catch (e) {
      this.error.set(problemText(e, ''));
      this.load.set('error');
    }
  }

  private async refresh(): Promise<void> {
    const code = this.lineCode();
    if (code) this.group.set(await firstValueFrom(this.api.group(code)));
  }

  protected pick(code: string | null): void {
    if (!code || code === this.lineCode()) return;
    this.adding.set(null);
    void this.router.navigate([], { queryParams: { line: code }, queryParamsHandling: 'merge', replaceUrl: true }).then(() => this.reload());
  }

  protected startAdd(s: GroupSlot): void {
    this.adding.set(s.role);
    this.who.set(null);
    this.where.set('line');
    this.reason.set('');
    this.addError.set('');
    this.key = newIdempotencyKey();
  }

  protected async add(s: GroupSlot): Promise<void> {
    const g = this.group();
    if (!g || this.busy() || this.addReason()) return;
    this.busy.set(true);
    this.addError.set('');
    try {
      const w = this.where();
      const scope = w === 'line' ? { kind: 'productLine' as const, code: g.productLine.code } : { kind: 'region' as const, code: w, productLine: g.productLine.code };
      await firstValueFrom(this.api.requestRole(this.who()!, { role: s.role, scope, reason: this.reason().trim() }, this.key));
      this.adding.set(null);
      await this.refresh();
      this.toast.show({ tone: 'success', message: this.t('group.asked') });
    } catch (e) {
      this.addError.set(problemText(e, this.t('failed')));
    } finally {
      this.busy.set(false);
    }
  }

  protected async rename(): Promise<void> {
    const g = this.group();
    if (!g) return;
    const r = await this.note<OwnerGroup>({
      title: this.t('group.renameTitle'),
      subtitle: g.productLine.name,
      body: '',
      label: this.t('group.name'),
      initial: g.name,
      required: true,
      multiline: false,
      maxLength: 200,
      confirmLabel: this.t('group.renameDo'),
      fillReason: this.t('group.fillName'),
      failed: this.t('failed'),
      send: (text) => this.api.renameGroup(g.productLine.code, g.version, text),
      testId: 'DS-ADM-02__rename',
    });
    if (r === 'stale') return this.staleReload();
    if (r) {
      this.group.set(r);
      this.toast.show({ tone: 'success', message: this.t('group.renamed') });
    }
  }

  protected async remove(s: GroupSlot, m: GroupMember): Promise<void> {
    const r = await this.note<Person>({
      title: this.t('group.removeTitle', { name: m.person.name }),
      subtitle: `${s.roleName}, ${m.scope.name}`,
      body: this.t('person.revoke.body'),
      label: this.t('person.revoke.label'),
      required: true,
      multiline: true,
      maxLength: 400,
      confirmLabel: this.t('group.removeDo'),
      danger: true,
      fillReason: this.t('person.revoke.fill'),
      failed: this.t('failed'),
      send: (text) => this.api.revoke(m.grantId, m.version, text),
      testId: 'DS-ADM-02__remove',
    });
    if (r === 'stale') return this.staleReload();
    if (r) {
      await this.refresh();
      this.toast.show({ tone: 'success', message: this.t('group.removed', { name: m.person.name }) });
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
