import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { IdempotentAction } from '@wc/api/lib/common/api-base';
import { RoomApi } from '@wc/api/lib/domains/room/room.api';
import { QUESTION_TOPICS, QuestionTopic, RoomQuestion } from '@wc/api/lib/domains/room/room.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import type { WcOption } from '@wc/ui/lib/core/types';
import { WcBanner } from '@wc/ui/lib/feedback';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { WcField } from '@wc/ui/lib/forms/field.component';
import { WcInput } from '@wc/ui/lib/forms/input.directive';
import { WcSegmented } from '@wc/ui/lib/forms/segmented.component';
import { WcDatePipe } from '@wc/ui/lib/format/pipes';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { ROOM, problemText, roomContext } from './room-context';
import { SectionTabs } from './section-tabs.component';

type Show = 'all' | 'answered' | 'waiting';

const TOPIC_KEY: Record<QuestionTopic, string> = {
  product: 'room.questions.topicProduct',
  technical: 'room.questions.topicTechnical',
  commercial: 'room.questions.topicCommercial',
  plan: 'room.questions.topicPlan',
};

/**
 * DR-ROOM-09 Questions. Ask first (topic and the question; the whole buying team sees questions and answers), then
 * the room's questions newest first, each with our answer or a quiet "waiting" note. Every guest role asks; our side
 * answers from the Studio in a later slice. One Send press is one question, even if the network makes it retry.
 */
@Component({
  selector: 'dr-questions',
  imports: [WcPageHeader, WcSegmented, WcField, WcInput, WcButton, WcBanner, WcSkeleton, WcState, FormsModule, TranslocoPipe, WcDatePipe, SectionTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./room.scss', './questions.page.scss'],
  templateUrl: './questions.page.html',
})
export class QuestionsPage {
  private readonly api = inject(RoomApi);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  private readonly send = new IdempotentAction();
  protected readonly ctx = roomContext();
  protected readonly ROOM = ROOM;

  protected readonly items = signal<readonly RoomQuestion[]>([]);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly show = signal<Show>('all');
  protected readonly topic = signal<QuestionTopic | null>(null);
  protected readonly text = signal('');
  protected readonly sending = signal(false);
  protected readonly formError = signal('');

  protected readonly canAsk = computed(() => this.ctx.works(ROOM.questions));
  protected readonly topicOptions = computed<WcOption<QuestionTopic>[]>(() => QUESTION_TOPICS.map((t) => ({ value: t, label: this.i18n.translate(TOPIC_KEY[t]) })));
  protected readonly showOptions = computed<WcOption<Show>[]>(() => {
    const n = (s: Show) => this.items().filter((q) => s === 'all' || q.status === s).length;
    return [
      { value: 'all', label: `${this.i18n.translate('room.questions.all')} (${n('all')})` },
      { value: 'answered', label: `${this.i18n.translate('room.questions.answered')} (${n('answered')})` },
      { value: 'waiting', label: `${this.i18n.translate('room.questions.waiting')} (${n('waiting')})` },
    ];
  });
  protected readonly shown = computed(() => this.items().filter((q) => this.show() === 'all' || q.status === this.show()));

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    if (!this.items().length) this.state.set('loading');
    try {
      this.items.set((await firstValueFrom(this.api.listQuestions(this.ctx.roomId()))).items);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected topicLabel(t: QuestionTopic): string {
    return this.i18n.translate(TOPIC_KEY[t]);
  }

  protected async ask(): Promise<void> {
    const text = this.text().trim();
    const topic = this.topic();
    if (!topic || !text) {
      this.formError.set(this.i18n.translate(!topic ? 'room.questions.needTopic' : 'room.questions.needText'));
      return;
    }
    this.formError.set('');
    this.sending.set(true);
    const body = { text, topic };
    try {
      const q = await firstValueFrom(this.api.askQuestion(this.ctx.roomId(), body, this.send.key(body)));
      this.send.done();
      this.items.update((list) => [q, ...list]);
      this.text.set('');
      this.topic.set(null);
      this.show.set('all');
      this.toast.show({ tone: 'success', message: this.i18n.translate('room.questions.sent') });
    } catch (e) {
      this.formError.set(problemText(e, this.i18n.translate('room.questions.failed')));
    } finally {
      this.sending.set(false);
    }
  }
}
