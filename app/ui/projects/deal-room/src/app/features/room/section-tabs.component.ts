import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { roomContext } from './room-context';

/**
 * The pages of one room section this guest can open, as tabs above the page. Shown only when there are two or more.
 * The menu keeps the scope pack's rule (Work pages only), so a Read page in the same section is one tap away here.
 */
@Component({
  selector: 'dr-section-tabs',
  imports: [RouterLink, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './room.scss',
  template: `
    @if (tabs().length > 1) {
      <nav class="dr-tabs" [attr.aria-label]="'room.common.pagesHere' | transloco" data-testid="DR-ROOM__tabs">
        @for (t of tabs(); track t.screenId) {
          <a [routerLink]="ctx.route(t.screenId)" [attr.aria-current]="t.screenId === current() ? 'page' : null">{{ t.title }}</a>
        }
      </nav>
    }
  `,
})
export class SectionTabs {
  readonly current = input.required<string>();
  protected readonly ctx = roomContext();
  protected readonly tabs = computed(() => this.ctx.siblings(this.current()));
}
