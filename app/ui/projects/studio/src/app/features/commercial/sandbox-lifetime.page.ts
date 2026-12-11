import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { SandboxApi } from '@wc/api/lib/domains/sandbox/sandbox.api';
import type { SandboxRequest } from '@wc/api/lib/domains/sandbox/sandbox.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialContext, commercialProblemText, isConflictError } from './commercial-context';

@Component({
  selector: 'ds-sandbox-lifetime',
  imports: [DatePipe, FormsModule, TranslocoPipe, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./commercial.scss'],
  templateUrl: './sandbox-lifetime.page.html',
})
export class SandboxLifetimePage {
  private readonly api = inject(SandboxApi);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = commercialContext();
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly conflict = signal('');
  protected readonly notice = signal('');
  protected readonly items = signal<readonly SandboxRequest[]>([]);
  protected readonly selectedId = signal('');
  protected readonly days = signal(30);
  protected readonly busy = signal(false);
  protected readonly monthlyCostPerDay = signal(17.4);
  constructor() { void this.load(); }
  protected get current(): SandboxRequest | null { return this.items().find((item) => item.id === this.selectedId()) ?? this.items()[0] ?? null; }
  protected get canOperate(): boolean { return this.ctx.hasRole('OPS'); }
  protected async load(): Promise<void> {
    this.state.set('loading'); this.error.set(''); this.conflict.set(''); this.notice.set('');
    try {
      const result = await firstValueFrom(this.api.listRequests());
      const previousId = this.selectedId();
      const nextId = result.items.some((item) => item.id === previousId) ? previousId : (result.items[0]?.id ?? '');
      this.items.set(result.items); this.monthlyCostPerDay.set(result.monthlyCostPerDay); this.selectedId.set(nextId); this.state.set('ready');
    } catch (e) { this.error.set(commercialProblemText(e, this.i18n.translate('sandbox.common.loadError'))); this.state.set('error'); }
  }
  protected select(id: string): void { this.selectedId.set(id); this.conflict.set(''); this.error.set(''); }
  protected cost(item: SandboxRequest): string {
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 }).format(item.requestedDays * this.monthlyCostPerDay());
  }
  protected async action(item: SandboxRequest, action: 'extend' | 'expire' | 'reclaim'): Promise<void> {
    if (this.busy() || !this.canOperate) return;
    this.busy.set(true); this.error.set(''); this.conflict.set(''); this.notice.set('');
    try {
      const updated = await firstValueFrom(this.api.updateLifecycle(item.id, item.version, action, { days: action === 'extend' ? Number(this.days()) : undefined }));
      this.items.update((rows) => rows.map((row) => row.id === updated.id ? updated : row));
      this.notice.set(this.i18n.translate('sandbox.lifetime.actionSaved'));
    } catch (e) {
      if (isConflictError(e)) {
        this.conflict.set(commercialProblemText(e, this.i18n.translate('sandbox.common.conflictBody')));
      } else {
        this.error.set(commercialProblemText(e, this.i18n.translate('sandbox.common.saveError')));
      }
    }
    finally { this.busy.set(false); }
  }
}
