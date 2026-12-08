import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { RoomApi } from '@wc/api/lib/domains/room/room.api';
import type { JourneyList } from '@wc/api/lib/domains/room/room.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { ROOM, roomContext } from './room-context';
import { SectionTabs } from './section-tabs.component';

/**
 * DR-ROOM-02 How it works for a business like yours. The journeys our side picked for the room's opportunity type,
 * as cards: who runs it, what it achieves (one line), the steps one tap away, and the shared requirements it answers,
 * each a link into the fit page for a guest who may open it.
 */
@Component({
  selector: 'dr-journeys',
  imports: [WcPageHeader, WcSkeleton, WcState, WcButton, RouterLink, TranslocoPipe, SectionTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./room.scss', './journeys.page.scss'],
  template: `
    <wc-page-header [title]="'room.journeys.title' | transloco" [description]="'room.journeys.intro' | transloco" />
    <div class="dr-page" data-testid="DR-ROOM-02">
      <dr-section-tabs [current]="ROOM.journeys" />
      @switch (state()) {
        @case ('loading') {
          <div class="dr-jy__grid" aria-busy="true" data-testid="DR-ROOM-02__loading">
            <wc-skeleton shape="block" height="180px" /><wc-skeleton shape="block" height="180px" /><wc-skeleton shape="block" height="180px" />
          </div>
        }
        @case ('error') {
          <wc-state variant="error" [heading]="'room.common.loadFailed' | transloco" [body]="'room.common.loadFailedBody' | transloco" data-testid="DR-ROOM-02__error">
            <button wcButton variant="primary" (click)="load()">{{ 'room.common.retry' | transloco }}</button>
          </wc-state>
        }
        @default {
          @if (data(); as d) {
            <p class="dr-jy__type"><span class="dr-planned">{{ d.opportunity }}</span></p>
            @if (!d.items.length) {
              <wc-state variant="first-use" [heading]="'room.journeys.emptyTitle' | transloco" [body]="'room.journeys.emptyBody' | transloco" />
            } @else {
              <ul class="dr-jy__grid" data-testid="DR-ROOM-02__list">
                @for (j of d.items; track j.id; let i = $index) {
                  <li class="dr-card dr-jy__card" [attr.data-testid]="'DR-ROOM-02__journey-' + j.id">
                    <div class="dr-jy__head">
                      <span class="dr-jy__num" aria-hidden="true">{{ i + 1 }}</span>
                      @if (j.who) { <p class="dr-eyebrow">{{ j.who }}</p> }
                    </div>
                    <h2 class="dr-h3">{{ j.title }}</h2>
                    <p class="dr-body">{{ j.outcome }}</p>
                    <details class="dr-jy__steps">
                      <summary class="dr-focus">{{ 'room.journeys.steps' | transloco: { count: j.steps.length } }}</summary>
                      <ol>
                        @for (s of j.steps; track $index) { <li>{{ s }}</li> }
                      </ol>
                    </details>
                    @if (j.requirements?.length) {
                      <div class="dr-jy__reqs">
                        <span class="dr-small">{{ 'room.journeys.matches' | transloco }}</span>
                        @for (ref of j.requirements; track ref) {
                          @if (ctx.canOpen(ROOM.fit)) {
                            <a class="dr-jy__ref dr-focus" [routerLink]="ctx.route(ROOM.fit)" [queryParams]="{ q: ref }">{{ ref }}</a>
                          } @else {
                            <span class="dr-jy__ref">{{ ref }}</span>
                          }
                        }
                      </div>
                    }
                  </li>
                }
              </ul>
            }
          }
        }
      }
    </div>
  `,
})
export class JourneysPage {
  private readonly api = inject(RoomApi);
  protected readonly ctx = roomContext();
  protected readonly ROOM = ROOM;
  protected readonly data = signal<JourneyList | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.data.set(await firstValueFrom(this.api.listJourneys(this.ctx.roomId())));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }
}
