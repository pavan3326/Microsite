import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LucideCheck } from '@lucide/angular';
import { RoomApi } from '@wc/api/lib/domains/room/room.api';
import type { Plan, PlanStep } from '@wc/api/lib/domains/room/room.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcIcon } from '@wc/ui/lib/core/icon.component';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { WcDatePipe } from '@wc/ui/lib/format/pipes';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { ROOM, isOverdue, problemCode, problemText, roomContext } from './room-context';
import { SectionTabs } from './section-tabs.component';

/**
 * DR-ROOM-10 Plan together, the mutual action plan. A progress meter, then the agreed steps in date order: who (your
 * side or ours), by when, done or overdue. The sponsor ticks the bank's steps (and can untick one ticked by mistake);
 * our steps are ticked by our side. The business evaluator reads it.
 */
@Component({
  selector: 'dr-plan',
  imports: [WcPageHeader, WcSkeleton, WcState, WcButton, WcIcon, WcStatusChip, TranslocoPipe, WcDatePipe, SectionTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./room.scss', './plan.page.scss'],
  templateUrl: './plan.page.html',
})
export class PlanPage {
  private readonly api = inject(RoomApi);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = roomContext();
  protected readonly ROOM = ROOM;
  protected readonly check = LucideCheck;

  protected readonly plan = signal<Plan | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly busy = signal<string | null>(null);

  protected readonly works = computed(() => this.ctx.works(ROOM.plan));
  protected readonly steps = computed(() => [...(this.plan()?.steps ?? [])].sort((a, b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id)));
  protected readonly done = computed(() => this.steps().filter((s) => s.done).length);
  protected readonly pct = computed(() => (this.steps().length ? Math.round((this.done() / this.steps().length) * 100) : 0));

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    if (!this.plan()) this.state.set('loading');
    try {
      this.plan.set(await firstValueFrom(this.api.getPlan(this.ctx.roomId())));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected overdue(s: PlanStep): boolean {
    return !s.done && isOverdue(s.due, this.plan()?.businessDate ?? '');
  }

  /** A late step on the bank's side reads as its date, in a neutral tone; lateness is ours to call out on our own steps. */
  protected late(s: PlanStep): 'ours' | 'yours' | null {
    if (!this.overdue(s)) return null;
    return s.side === 'bank' ? 'yours' : 'ours';
  }

  /** Ticks or unticks a step; the toast offers Undo, which sends the opposite tick against the new version. */
  protected async tick(s: PlanStep, undoing = false): Promise<void> {
    const p = this.plan();
    if (!p || !s.canTick || this.busy()) return;
    this.busy.set(s.id);
    const next = !s.done;
    try {
      const after = await firstValueFrom(this.api.tickStep(this.ctx.roomId(), s.id, next, p.version));
      this.plan.set(after);
      const changed = after.steps.find((x) => x.id === s.id);
      this.toast.show({
        tone: 'success',
        message: this.i18n.translate(undoing ? 'room.plan.undone' : next ? 'room.plan.ticked' : 'room.plan.unticked'),
        undo: undoing || !changed ? undefined : () => void this.tick(changed, true),
      });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('room.plan.failed')) });
      if (problemCode(e) === 'VERSION-STALE' || problemCode(e) === 'ROOM-STEP-STATE') void this.load();
    } finally {
      this.busy.set(null);
    }
  }
}
