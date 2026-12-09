import { AfterViewInit, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, computed, input, signal, viewChild } from '@angular/core';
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
      <nav #bar class="dr-tabs" [class.has-more-end]="moreEnd()" [class.has-more-start]="moreStart()" (scroll)="measure()" [attr.aria-label]="'room.common.pagesHere' | transloco" data-testid="DR-ROOM__tabs">
        @for (t of tabs(); track t.screenId) {
          <a [routerLink]="ctx.route(t.screenId)" [attr.aria-current]="t.screenId === current() ? 'page' : null">{{ t.title }}</a>
        }
      </nav>
    }
  `,
})
export class SectionTabs implements AfterViewInit {
  readonly current = input.required<string>();
  protected readonly ctx = roomContext();
  protected readonly tabs = computed(() => this.ctx.siblings(this.current()));
  private readonly destroyRef = inject(DestroyRef);
  private readonly bar = viewChild<ElementRef<HTMLElement>>('bar');
  /** More tabs off either edge (a narrow screen): the edge fades so the row reads as one that scrolls. */
  protected readonly moreEnd = signal(false);
  protected readonly moreStart = signal(false);

  ngAfterViewInit(): void {
    const el = this.bar()?.nativeElement;
    if (!el) return;
    el.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const ro = new ResizeObserver(() => this.measure());
    ro.observe(el);
    this.destroyRef.onDestroy(() => ro.disconnect());
    this.measure();
  }

  protected measure(): void {
    const el = this.bar()?.nativeElement;
    if (!el) return;
    this.moreStart.set(el.scrollLeft > 2);
    this.moreEnd.set(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }
}
