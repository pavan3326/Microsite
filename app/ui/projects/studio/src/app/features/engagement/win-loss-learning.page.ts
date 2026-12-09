import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { EngagementApi } from '@wc/api/lib/domains/engagement/engagement.api';
import type { LearningLesson, LessonDestination, WinLossLearning } from '@wc/api/lib/domains/engagement/engagement.models';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { WcSkeleton, WcState } from '@wc/ui/lib/feedback';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { pursuitContext } from '../pursuit/pursuit-context';

const DESTINATIONS: readonly LessonDestination[] = ['template', 'answer-library', 'playbook'];

@Component({
  selector: 'ds-win-loss-learning',
  imports: [DatePipe, FormsModule, TranslocoPipe, WcPageHeader, WcSkeleton, WcState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './engagement.scss',
  templateUrl: './win-loss-learning.page.html',
})
export class WinLossLearningPage {
  private readonly api = inject(EngagementApi);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = pursuitContext();
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly data = signal<WinLossLearning | null>(null);
  protected readonly error = signal('');
  protected readonly destinations = DESTINATIONS;
  protected readonly notes = signal<Record<string, string>>({});
  protected readonly targets = signal<Record<string, LessonDestination>>({});
  protected readonly saving = signal<Record<string, boolean>>({});
  protected readonly canWrite = this.ctx.hasRole('SOP');

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    this.error.set('');
    try {
      this.data.set(await firstValueFrom(this.api.getWinLossLearning()));
      this.state.set('ready');
    } catch (error) {
      this.error.set(this.problemDetail(error));
      this.state.set('error');
    }
  }

  protected setNote(id: string, value: string): void {
    this.notes.update((items) => ({ ...items, [id]: value }));
  }

  protected setTarget(id: string, value: string): void {
    if (DESTINATIONS.includes(value as LessonDestination)) {
      this.targets.update((items) => ({ ...items, [id]: value as LessonDestination }));
    }
  }

  protected target(id: string): LessonDestination {
    return this.targets()[id] ?? 'playbook';
  }

  protected async record(lesson: LearningLesson): Promise<void> {
    const note = this.notes()[lesson.id]?.trim() ?? '';
    if (!this.canWrite || lesson.applied || note.length < 4 || this.saving()[lesson.id]) return;
    this.saving.update((items) => ({ ...items, [lesson.id]: true }));
    try {
      const updated = await firstValueFrom(this.api.recordLearningAction(lesson.id, lesson.version, { destination: this.target(lesson.id), note }));
      this.data.update((current) => current ? {
        ...current,
        lessons: current.lessons.map((item) => item.id === updated.id ? updated : item),
      } : current);
      this.toast.show({ tone: 'success', message: this.i18n.translate('engagement.learning.recordedToast') });
    } catch (error) {
      this.toast.show({ tone: 'error', message: this.problemDetail(error) || this.i18n.translate('engagement.common.actionError') });
    } finally {
      this.saving.update((items) => ({ ...items, [lesson.id]: false }));
    }
  }

  protected outcomeLabel(outcome: string): string {
    return `engagement.learning.outcome.${outcome}`;
  }

  protected problemDetail(error: unknown): string {
    if (error && typeof error === 'object') {
      const value = error as { error?: { detail?: string }; message?: string };
      return value.error?.detail ?? value.message ?? '';
    }
    return '';
  }
}
