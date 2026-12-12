import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { injectApiUrl } from '@wc/api/lib/common/api-base';
import { WcSessionService } from '@wc/core';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { firstValueFrom } from 'rxjs';

interface ConciergeReply {
  question: string;
  answer: string;
  grounded: boolean;
  citations: { sourceType: string; label: string }[];
  knowledgeGapDetected: boolean;
  suggestedEscalation: boolean;
  injectionGuardTriggered: boolean;
  providerMode: string;
  escalated?: boolean;
}

/**
 * Prospect-facing Grounded AI Solution Concierge (PC-01..PC-09).
 *
 * Strictly grounded in published Deal Room content for the active room only.
 * Unanswered questions can be escalated to the Intellect pursuit team in one click.
 */
@Component({
  selector: 'dr-concierge-panel',
  imports: [FormsModule, WcButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .cc-wrap { display: grid; gap: 0.85rem; padding: 0.25rem 0; }
    .cc-note {
      padding: 0.65rem 0.75rem; border-radius: 8px; background: #f4f8f4; border: 1px solid #d5e2d5;
      font-size: 0.78rem; color: #2b4435; line-height: 1.45;
    }
    .cc-form { display: grid; gap: 0.45rem; }
    .cc-input {
      width: 100%; padding: 0.55rem 0.65rem; border: 1px solid #c5d1c5; border-radius: 7px; font-size: 0.84rem;
    }
    .cc-msg {
      padding: 0.75rem; border-radius: 9px; border: 1px solid #dde6dd; background: #fff; display: grid; gap: 0.4rem;
    }
    .cc-q { font-weight: 700; font-size: 0.82rem; color: #163022; }
    .cc-a { font-size: 0.82rem; color: #2b3f33; line-height: 1.5; }
    .cc-cites { display: flex; flex-wrap: wrap; gap: 0.35rem; }
    .cc-cite {
      font-size: 0.7rem; padding: 0.14rem 0.5rem; border-radius: 999px;
      background: #e9f2ec; color: #1a4731; font-weight: 600;
    }
  `,
  template: `
    <div class="cc-wrap" data-testid="DR-CONCIERGE-PANEL">
      <div class="cc-note">
        <strong>Grounded AI Solution Concierge</strong><br />
        Answers are grounded strictly in the approved materials published in your Deal Room, with source citations.
        Unanswered questions can be routed directly to your Intellect pursuit team.
      </div>

      <form class="cc-form" (ngSubmit)="ask()">
        <textarea
          class="cc-input"
          rows="2"
          [ngModel]="question()"
          (ngModelChange)="question.set($event)"
          name="question"
          placeholder="Ask about proposed capabilities, security residency, architecture, or milestones..."
          data-testid="DR-CONCIERGE-INPUT"
        ></textarea>
        <div style="display: flex; justify-content: flex-end;">
          <button type="submit" wcButton variant="primary" size="small" [disabled]="asking() || !question().trim()" data-testid="DR-CONCIERGE-ASK-BTN">
            {{ asking() ? 'Searching published room...' : 'Ask Concierge' }}
          </button>
        </div>
      </form>

      @for (item of history(); track $index) {
        <article class="cc-msg">
          <div class="cc-q">Q: {{ item.question }}</div>
          <div class="cc-a">{{ item.answer }}</div>
          @if (item.citations.length > 0) {
            <div class="cc-cites">
              @for (c of item.citations; track c.label) {
                <span class="cc-cite">{{ c.label }}</span>
              }
            </div>
          }
          @if (item.suggestedEscalation && !item.escalated) {
            <div>
              <button type="button" wcButton variant="ghost" size="small" (click)="escalate(item)">
                Ask the Intellect team
              </button>
            </div>
          } @else if (item.escalated) {
            <div style="font-size: 0.75rem; color: #1d5a3b; font-weight: 600;">Escalated to your Intellect pursuit team in Q&amp;A.</div>
          }
        </article>
      }
    </div>
  `,
})
export class DealRoomConciergePanel {
  /**
   * DEF-001 (11-Dec-2026): the room used to default to the literal 'ROOM-1001' and the shell passed that literal, so
   * every guest's question went to the demo room whatever room they had signed in to. The room is now the signed-in
   * guest's own room (session officeId, the same source `roomContext()` uses for every room page); the input stays only
   * as an explicit override for hosts that embed the panel for a known room.
   */
  readonly roomId = input<string | undefined>(undefined);
  private readonly session = inject(WcSessionService);
  protected readonly activeRoomId = computed(() => this.roomId() || this.session.user()?.officeId || '');

  private readonly http = inject(HttpClient);
  /**
   * DEF-001 (11-Dec-2026): calls went to the hard-coded prefix /api/deal-studio/v1, which no controller serves (the API
   * is /api/ds/v1, WebConfig.API), so every ask and escalate failed. Worse, because the path was outside the market's
   * API base path, authInterceptor never attached the guest's `Authorization: Bearer` token that RoomController's
   * concierge endpoints require (`rooms.room(auth, roomId)`). Building the URL with the shared `injectApiUrl` helper
   * fixes both: the path follows APP_MARKET.apiBasePath and the bearer token is added by the interceptor.
   */
  private readonly roomsUrl = injectApiUrl('rooms');
  private conciergeUrl(action: 'ask' | 'escalate'): string {
    return this.roomsUrl(`${encodeURIComponent(this.activeRoomId())}/concierge/${action}`);
  }
  private readonly toast = inject(WcToastService);

  protected readonly question = signal('');
  protected readonly asking = signal(false);
  protected readonly history = signal<ConciergeReply[]>([]);

  protected async ask(): Promise<void> {
    const q = this.question().trim();
    if (!q || this.asking() || !this.activeRoomId()) return;
    this.asking.set(true);
    try {
      const res = await firstValueFrom(
        this.http.post<ConciergeReply>(this.conciergeUrl('ask'), { question: q })
      );
      this.history.update((list) => [res, ...list]);
      this.question.set('');
    } catch {
      this.toast.show({ tone: 'error', message: 'Could not reach the AI Solution Concierge right now.' });
    } finally {
      this.asking.set(false);
    }
  }

  protected async escalate(item: ConciergeReply): Promise<void> {
    try {
      await firstValueFrom(
        this.http.post(this.conciergeUrl('escalate'), { question: item.question })
      );
      this.history.update((list) => list.map((m) => (m === item ? { ...m, escalated: true } : m)));
      this.toast.show({ tone: 'success', message: 'Question routed to your Intellect team in Q&A.' });
    } catch {
      this.toast.show({ tone: 'error', message: 'Could not escalate question right now.' });
    }
  }
}
