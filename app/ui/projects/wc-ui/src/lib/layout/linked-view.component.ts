import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, Directive, ElementRef, TemplateRef, computed, contentChild, effect, inject, input, output, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { WcBreakpoints } from '../core/breakpoints';

/** The detail (the chart panel) of a `wc-linked-view`: `<ng-template wcLinkedDetail let-id>…</ng-template>`. */
@Directive({ selector: 'ng-template[wcLinkedDetail]' })
export class WcLinkedDetail {
  readonly template = inject<TemplateRef<{ $implicit: string | null }>>(TemplateRef);
}

/** How long the arrow keys may run before the selection is written to the URL (and the chart is read), in ms. */
export const WC_LINKED_KEY_DEBOUNCE_MS = 150;

/**
 * Linked list and chart (PMS N13; `docs/ux/patterns/linked_list_and_chart.md`): a list (the master) beside a detail
 * (a chart panel) that redraws for the selected row — no drawer, no navigation. This component owns the behaviour once:
 *
 * - **Selection** is single and never empty: the row named by `?sel=` (the `param` input), else the first of `ids`. A
 *   `sel` that is not in the list falls back to the first row and rewrites the URL. A pointer selection is a history
 *   entry, so Back returns to the previous one and a shared link opens on it.
 * - **Keyboard**: the list reports arrow-key moves (`select({ via: 'keyboard' })`); the mark moves at once (`selected`),
 *   the URL and `settled` — what the host reads its chart from — follow after 150 ms, so holding Down does not queue reads.
 * - **Loading**: bind `busy` while the detail's read is in flight; whatever carries `wcLinkedDim` stays at 40% (the
 *   previous chart under the new title) and a thin progress line appears after 400 ms. Never a blank.
 * - **Announcement**: a polite live region reads "{name} selected, chart updated", then `sentence`, once the read lands.
 * - **Layout**: list 7/12, detail 5/12 and sticky; below 1024 px the detail sits above the list; on a phone it is not
 *   drawn here — pass `cardDetail()` to the list (`wc-data-table [activeDetail]`) and it opens under the selected card.
 *
 * The list is projected content: a `wc-data-table` with `[activeId]="lv.selected()"`, `(activate)="lv.select($event)"`,
 * `(openRow)="lv.open.emit($event)"`. The detail is `<ng-template wcLinkedDetail>`.
 */
@Component({
  selector: 'wc-linked-view',
  imports: [NgTemplateOutlet, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-linked-view',
    '[class.wc-linked-view--phone]': 'phone()',
    '[class.wc-linked-view--solo]': '!showsDetail()',
  },
  styleUrl: './linked-view.component.scss',
  template: `
    <div class="wc-lv__list"><ng-content /></div>
    @if (showsDetail() && detail(); as d) {
      <aside class="wc-lv__detail" [class.is-busy]="busy()" [attr.aria-busy]="busy() ? 'true' : null" [attr.aria-label]="'wc.linkedView.detail' | transloco: { name: selectedName() }" data-testid="wc-linked-view__detail">
        <div class="wc-lv__progress" aria-hidden="true"></div>
        <ng-container *ngTemplateOutlet="d.template; context: { $implicit: settled() }" />
      </aside>
    }
    <span class="wc-visually-hidden" aria-live="polite" data-testid="wc-linked-view__live">{{ announcement() }}</span>
  `,
})
export class WcLinkedView {
  /** Row ids in list order (the current sort, filters and page). */
  readonly ids = input<readonly string[]>([]);
  /** The query parameter that carries the selection. */
  readonly param = input<string>('sel');
  /** A row's name for the announcement and the detail's label. */
  readonly nameOf = input<(id: string) => string>((id) => id);
  /** The detail's read is in flight: the previous chart stays, dimmed. */
  readonly busy = input<boolean>(false);
  /** The panel's one-sentence answer; read out after "{name} selected, chart updated". */
  readonly sentence = input<string>('');
  /** False: no detail at all (a state with nothing to chart); the list takes the full width. */
  readonly hasDetail = input<boolean>(true);
  /** Enter on the selected row: open the full record. */
  readonly open = output<string>();

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly bp = inject(WcBreakpoints);
  private readonly i18n = inject(TranslocoService);
  private readonly query = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  protected readonly detail = contentChild(WcLinkedDetail);

  /** An arrow-key move not yet written to the URL. */
  private readonly pending = signal<string | null>(null);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly asked = computed(() => this.query().get(this.param()));

  /** The selection the chart is read for: the URL's when it is in the list, else the first row. Null only with no rows. */
  readonly settled = computed<string | null>(() => {
    const ids = this.ids();
    const a = this.asked();
    return a && ids.includes(a) ? a : (ids[0] ?? null);
  });
  /** The row to mark: follows the arrow keys at once. */
  readonly selected = computed<string | null>(() => {
    const p = this.pending();
    return p && this.ids().includes(p) ? p : this.settled();
  });
  protected readonly selectedName = computed(() => (this.selected() ? this.nameOf()(this.selected()!) : ''));
  readonly phone = this.bp.isXs;
  protected readonly showsDetail = computed(() => this.hasDetail() && !this.phone() && this.settled() !== null);
  /** On a phone: the detail template for `wc-data-table [activeDetail]` (under the selected card); otherwise null. */
  readonly cardDetail = computed(() => (this.phone() && this.hasDetail() ? (this.detail()?.template ?? null) : null));

  protected readonly announcement = signal('');
  /** A selection whose announcement waits for its read to land. */
  private readonly due = signal<string | null>(null);
  private last: string | null = null;

  constructor() {
    // A `sel` that left the list (filtered out, not entitled, another page): the first row, and the URL says so.
    effect(() => {
      const ids = this.ids();
      const a = this.asked();
      if (!ids.length || a === null || ids.includes(a)) return;
      untracked(() => void this.router.navigate([], { relativeTo: this.route, queryParams: { [this.param()]: ids[0] }, queryParamsHandling: 'merge', replaceUrl: true }));
    });
    effect(() => {
      const s = this.settled();
      untracked(() => {
        if (this.pending() === s) this.pending.set(null);
        if (s === this.last) return;
        const first = this.last === null;
        this.last = s;
        // Arrival is not announced; a change is, after the host has had a turn to start its read.
        if (!first && s !== null) setTimeout(() => this.due.set(s));
      });
    });
    effect(() => {
      const id = this.due();
      if (id === null || this.busy() || id !== this.settled()) return;
      const sentence = this.sentence();
      untracked(() => {
        const head = this.i18n.translate('wc.linkedView.selected', { name: this.nameOf()(id) });
        this.announcement.set(sentence ? `${head}. ${sentence}` : `${head}.`);
        this.due.set(null);
      });
    });
    inject(DestroyRef).onDestroy(() => this.timer && clearTimeout(this.timer));
  }

  /** Select a row: from `wc-data-table (activate)`, or by id (a pointer selection). */
  select(to: string | { id: string; via: 'pointer' | 'keyboard' }): void {
    const id = typeof to === 'string' ? to : to.id;
    const keyboard = typeof to !== 'string' && to.via === 'keyboard';
    if (this.timer) clearTimeout(this.timer);
    if (!this.ids().includes(id)) return;
    if (!keyboard) {
      this.pending.set(null);
      this.write(id);
      return;
    }
    this.pending.set(id);
    this.timer = setTimeout(() => this.write(id), WC_LINKED_KEY_DEBOUNCE_MS);
  }

  private write(id: string): void {
    this.timer = null;
    if (id === this.settled()) return; // already selected (the first row is implied without a parameter)
    void this.router.navigate([], { relativeTo: this.route, queryParams: { [this.param()]: id }, queryParamsHandling: 'merge' });
  }
}

/**
 * Marks what dims while the linked view's read is in flight (the chart and its figures — not the title).
 * Wave 11 (28 Oct 2026, WCAG 1.4.3): nothing dims while the content is a loading message (a `role="status"` child) —
 * there is no earlier chart to keep, and at 40% the message itself read 2.03:1 (axe, My team › Team).
 */
@Directive({ selector: '[wcLinkedDim]', host: { class: 'wc-linked-dim', '[class.is-busy]': 'dimmed()', '[style.opacity]': 'dimmed() ? 0.4 : null', '[style.transition]': '"opacity 120ms ease"' } })
export class WcLinkedDim {
  protected readonly view = inject(WcLinkedView);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected dimmed(): boolean {
    return this.view.busy() && !this.host.nativeElement.querySelector(':scope > [role="status"]');
  }
}

/** The keyboard hint under a linked list: "↑ ↓ change the selection · Enter {open}". Not shown on a phone. */
@Component({
  selector: 'wc-linked-hint',
  imports: [TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-linked-hint' },
  styleUrl: './linked-hint.scss',
  template: `<kbd>↑</kbd><kbd>↓</kbd><span>{{ 'wc.linkedView.keys.move' | transloco }} ·</span><kbd>{{ 'wc.linkedView.keys.enter' | transloco }}</kbd><span>{{ open() }}</span>`,
})
export class WcLinkedHint {
  /** What Enter (and the name link) opens, e.g. "or the name opens the accounts table". */
  readonly open = input.required<string>();
}
