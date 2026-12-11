import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { AdminApi, newIdempotencyKey } from '@wc/api/lib/domains/admin/admin.api';
import type { AccessOptions, Grant, GrantRequest, Person, ScopeKind } from '@wc/api/lib/domains/admin/admin.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import type { WcOption } from '@wc/ui/lib/core/types';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcBanner, WcToastService } from '@wc/ui/lib/feedback';
import { WcField, WcInput, WcSelect } from '@wc/ui/lib/forms';
import { WC_SIDE_PANEL_DATA, WcDialog, WcSidePanelRef, WcSidePanelShell } from '@wc/ui/lib/overlays';
import { firstValueFrom } from 'rxjs';
import { isStale, orderGrants, orderRequests, personTone, problemText, quarterName, requestTone } from './admin.shared';
import { NoteDialog, NoteDialogData, NoteDialogResult } from './note.dialog';

export interface PersonPanelData {
  readonly login: string;
  readonly options: AccessOptions | null;
  /** Called after every change, so the page behind stays true while the panel is open. */
  readonly changed: () => void;
}

type Mode = 'view' | 'edit' | 'ask';

/**
 * One person (DS-ADM-01, side panel): who they are, the roles they hold and where, the roles asked for them. An
 * administrator edits the details, asks for a role (someone else approves it), removes a role with a reason, or marks
 * the person as left, which ends every role at once. Security reads it all. Nobody acts on their own record: the
 * service leaves those buttons out, and a refusal shows its own sentence.
 */
@Component({
  selector: 'ds-adm-person',
  imports: [WcSidePanelShell, WcButton, WcBanner, WcField, WcInput, WcSelect, WcStatusChip, FormsModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './person.panel.html',
  styleUrl: './person.panel.scss',
})
export class PersonPanel {
  protected readonly data = inject<PersonPanelData>(WC_SIDE_PANEL_DATA);
  protected readonly ref = inject<WcSidePanelRef<boolean>>(WcSidePanelRef);
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(WcDialog);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);

  protected readonly person = signal<Person | null>(null);
  protected readonly loadError = signal('');
  protected readonly error = signal('');
  protected readonly stale = signal(false);
  protected readonly busy = signal(false);
  protected readonly mode = signal<Mode>('view');

  // details form
  protected readonly name = signal('');
  protected readonly jobTitle = signal('');
  protected readonly email = signal('');

  // ask-for-a-role form
  private key = newIdempotencyKey();
  protected readonly role = signal<string | null>(null);
  protected readonly kind = signal<ScopeKind | null>(null);
  protected readonly code = signal<string | null>(null);
  protected readonly reason = signal('');

  protected readonly grants = computed(() => orderGrants(this.person()?.grants ?? []));
  protected readonly activeCount = computed(() => this.grants().filter((g) => g.active).length);
  protected readonly requests = computed(() => orderRequests(this.person()?.requests ?? []));
  protected readonly can = (a: string) => this.person()?.actions.includes(a) ?? false;
  protected readonly sees = (field: string) => !!this.person()?.access[field];

  protected readonly roleOptions = computed<WcOption<string>[]>(() =>
    (this.data.options?.roles ?? []).map((r) => ({ value: r.code, label: r.name, hint: r.does, group: r.group })),
  );
  protected readonly roleDoes = computed(() => this.data.options?.roles.find((r) => r.code === this.role())?.does ?? '');
  protected readonly kindOptions = computed<WcOption<ScopeKind>[]>(() => {
    const whole = this.data.options?.roles.find((r) => r.code === this.role())?.wholeScope ?? false;
    const kinds: ScopeKind[] = ['global', 'businessUnit', 'productLine', 'region'];
    if (!whole) kinds.push('deal');
    return kinds.map((k) => ({ value: k, label: this.t(`scopeKind.${k}`) }));
  });
  protected readonly codeOptions = computed<WcOption<string>[]>(() => {
    const s = this.data.options?.scopes;
    if (!s) return [];
    switch (this.kind()) {
      case 'businessUnit':
        return s.businessUnits.map((x) => ({ value: x.code, label: x.name }));
      case 'productLine':
        return s.productLines.map((x) => ({ value: x.code, label: x.name }));
      case 'region':
        return s.regions.map((x) => ({ value: x.code, label: x.name }));
      case 'deal':
        return s.deals.map((x) => ({ value: x.code, label: x.name, hint: x.code }));
      default:
        return [];
    }
  });
  protected readonly askReason = computed(() => {
    if (!this.role()) return this.t('person.ask.fillRole');
    if (!this.kind()) return this.t('person.ask.fillScope');
    if (this.kind() !== 'global' && !this.code()) return this.t('person.ask.fillScope');
    if (!this.reason().trim()) return this.t('person.ask.fillReason');
    return '';
  });
  protected readonly editReason = computed(() => (this.name().trim() ? '' : this.t('person.edit.fillName')));

  constructor() {
    void this.load();
  }

  protected t(key: string, params?: Record<string, unknown>): string {
    return this.i18n.translate(`admin.${key}`, params);
  }

  protected tone = personTone;
  protected rtone = requestTone;
  protected quarter = quarterName;

  private async load(): Promise<void> {
    this.loadError.set('');
    try {
      this.person.set(await firstValueFrom(this.api.person(this.data.login)));
    } catch (e) {
      this.loadError.set(problemText(e, this.t('loadError')));
    }
  }

  protected retry(): void {
    void this.load();
  }

  private async staleReload(): Promise<void> {
    await this.load();
    this.mode.set('view');
    this.stale.set(true);
  }

  private done(p: Person, message: string): void {
    this.person.set(p);
    this.mode.set('view');
    this.data.changed();
    this.toast.show({ tone: 'success', message });
  }

  protected setRole(r: string | null): void {
    this.role.set(r);
    if (this.kind() === 'deal' && this.data.options?.roles.find((x) => x.code === r)?.wholeScope) {
      this.kind.set(null);
      this.code.set(null);
    }
  }

  protected setKind(k: ScopeKind | null): void {
    this.kind.set(k);
    this.code.set(null);
  }

  protected startEdit(): void {
    const p = this.person();
    if (!p) return;
    this.name.set(p.name);
    this.jobTitle.set(p.jobTitle ?? '');
    this.email.set(p.email ?? '');
    this.error.set('');
    this.mode.set('edit');
  }

  protected startAsk(): void {
    this.role.set(null);
    this.kind.set(null);
    this.code.set(null);
    this.reason.set('');
    this.key = newIdempotencyKey();
    this.error.set('');
    this.mode.set('ask');
  }

  protected async saveEdit(): Promise<void> {
    const p = this.person();
    if (!p || this.busy() || this.editReason()) return;
    await this.run(async () => {
      const body: Record<string, string> = { name: this.name().trim(), jobTitle: this.jobTitle().trim() };
      if (this.sees('email')) body['email'] = this.email().trim();
      this.done(await firstValueFrom(this.api.updatePerson(p.login, p.version, body)), this.t('person.edit.saved'));
    });
  }

  protected async ask(): Promise<void> {
    const p = this.person();
    if (!p || this.busy() || this.askReason()) return;
    await this.run(async () => {
      const k = this.kind()!;
      await firstValueFrom(
        this.api.requestRole(p.login, { role: this.role()!, scope: k === 'global' ? { kind: k } : { kind: k, code: this.code()! }, reason: this.reason().trim() }, this.key),
      );
      this.done(await firstValueFrom(this.api.person(p.login)), this.t('person.ask.sent'));
    });
  }

  protected async markLeft(): Promise<void> {
    const p = this.person();
    if (!p) return;
    const ok = await this.dialog.confirm({
      tone: 'danger',
      title: this.t('person.left.title', { name: p.name }),
      body: this.t('person.left.body', { count: this.activeCount() }),
      confirmLabel: this.t('person.left.do'),
    });
    if (!ok) return;
    await this.run(async () => this.done(await firstValueFrom(this.api.updatePerson(p.login, p.version, { status: 'LEFT' })), this.t('person.left.done', { name: p.name })));
  }

  protected async revoke(g: Grant): Promise<void> {
    const p = this.person();
    if (!p) return;
    // a line administrator's revoke answers with the grant id only, so the panel always reloads the person
    const r = await this.note<unknown>({
      title: this.t('person.revoke.title', { role: g.roleName }),
      subtitle: `${p.name}, ${g.scope.name}`,
      body: this.t('person.revoke.body'),
      label: this.t('person.revoke.label'),
      required: true,
      multiline: true,
      maxLength: 400,
      confirmLabel: this.t('person.revoke.do'),
      danger: true,
      fillReason: this.t('person.revoke.fill'),
      failed: this.t('failed'),
      send: (text) => this.api.revoke(g.id, g.version, text),
      testId: 'DS-ADM-01__revoke',
    });
    if (r === 'stale') return this.staleReload();
    if (r) this.done(await firstValueFrom(this.api.person(p.login)), this.t('person.revoke.done', { role: g.roleName }));
  }

  protected async withdraw(q: GrantRequest): Promise<void> {
    const p = this.person();
    if (!p) return;
    await this.run(async () => {
      await firstValueFrom(this.api.decide(q.id, 'withdraw', q.version));
      this.done(await firstValueFrom(this.api.person(p.login)), this.t('person.requests.withdrawn'));
    });
  }

  private async note<T>(d: NoteDialogData<T>): Promise<T | 'stale' | null> {
    const ref = this.dialog.open<NoteDialog<T>, NoteDialogData<T>, NoteDialogResult<T>>(NoteDialog, { data: d, size: 'medium' });
    const r = await firstValueFrom(ref.afterClosed());
    if (!r) return null;
    return r.kind === 'stale' ? 'stale' : r.value;
  }

  private async run(fn: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await fn();
    } catch (e) {
      if (isStale(e)) await this.staleReload();
      else this.error.set(problemText(e, this.t('failed')));
    } finally {
      this.busy.set(false);
    }
  }
}
