import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { SandboxApi } from '@wc/api/lib/domains/sandbox/sandbox.api';
import type { SandboxRequest, SandboxRequestList } from '@wc/api/lib/domains/sandbox/sandbox.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialContext, commercialProblemText, isConflictError } from './commercial-context';

@Component({
  selector: 'ds-sandbox-operations',
  imports: [DatePipe, FormsModule, TranslocoPipe, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./commercial.scss'],
  templateUrl: './sandbox-operations.page.html',
})
export class SandboxOperationsPage {
  private readonly api = inject(SandboxApi);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = commercialContext();
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly conflict = signal('');
  protected readonly notice = signal('');
  protected readonly items = signal<readonly SandboxRequest[]>([]);
  protected readonly checklist = signal<SandboxRequestList['day0Checklist']>([]);
  protected readonly selectedId = signal('');
  protected readonly busy = signal(false);
  protected readonly failureNote = signal('');
  constructor() { void this.load(); }
  protected get current(): SandboxRequest | null { return this.items().find((item) => item.id === this.selectedId()) ?? this.items()[0] ?? null; }
  protected get canOperate(): boolean { return this.ctx.hasRole('OPS'); }
  protected async load(): Promise<void> {
    this.state.set('loading'); this.error.set(''); this.conflict.set(''); this.notice.set('');
    try {
      const result = await firstValueFrom(this.api.listRequests());
      const previousId = this.selectedId();
      const nextId = result.items.some((item) => item.id === previousId) ? previousId : (result.items[0]?.id ?? '');
      this.items.set(result.items); this.checklist.set(result.day0Checklist); this.selectedId.set(nextId); this.state.set('ready');
    } catch (e) { this.error.set(commercialProblemText(e, this.i18n.translate('sandbox.common.loadError'))); this.state.set('error'); }
  }
  protected select(id: string): void { this.selectedId.set(id); this.conflict.set(''); this.error.set(''); }
  protected checkFor(item: SandboxRequest, key: string): boolean { return item.readiness.some((check) => check.key === key && check.passed); }
  protected async action(action: 'claim' | 'mark-failed' | 'retry' | 'day0-check', readinessKey?: string, passed?: boolean): Promise<void> {
    const current = this.current;
    if (!current || this.busy() || !this.canOperate) return;
    this.busy.set(true); this.error.set(''); this.conflict.set(''); this.notice.set('');
    try {
      const updated = await firstValueFrom(this.api.updateLifecycle(current.id, current.version, action, {
        note: action === 'mark-failed' ? this.failureNote() : undefined,
        readinessKey,
        passed,
      }));
      this.replace(updated); this.failureNote.set('');
      this.notice.set(this.i18n.translate(action === 'day0-check' ? 'sandbox.operations.checkSaved' : 'sandbox.operations.actionSaved'));
    } catch (e) {
      if (isConflictError(e)) {
        this.conflict.set(commercialProblemText(e, this.i18n.translate('sandbox.common.conflictBody')));
      } else {
        this.error.set(commercialProblemText(e, this.i18n.translate('sandbox.common.saveError')));
      }
    }
    finally { this.busy.set(false); }
  }
  private replace(updated: SandboxRequest): void { this.items.update((rows) => rows.map((row) => row.id === updated.id ? updated : row)); }
}
