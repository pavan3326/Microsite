import { WcLabelPipe } from '../core/text';
import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterRenderEffect, computed, inject, input, model, signal, viewChild, viewChildren } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { wcUniqueId } from '../core/id';

export interface WcTab {
  id: string;
  label: string;
  count?: number;
  /** Non-empty = inactive (disabled) tab; the reason shows in a focusable tooltip. */
  disabled?: string;
  /** `nav` mode: the route this tab links to. */
  route?: string;
  /** `nav` mode: query parameters carried on the link (e.g. the adviser being viewed, GAP-42). */
  queryParams?: Record<string, string>;
}

/**
 * B2.2 Tabs: peer views of one context. Symphony states: default Slate 950, selected Aurum 700
 * 700-weight with a 2 px indicator, inactive (disabled) Slate 400. Custom tablist (not mat-tab-group)
 * so inactive tabs stay focusable with their reason, and counts are part of the tab name.
 * Arrow keys move, Home/End jump, selection follows focus. Scrolls horizontally when narrow.
 */
@Component({
  selector: 'wc-tabs',
  imports: [MatTooltip, RouterLink, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-tabs' },
  template: `
    @if (mode() === 'content') {
      <!-- eslint-disable-next-line @angular-eslint/template/interactive-supports-focus -- roving tabindex lives on the tabs -->
      <div #list class="wc-tabs__list" role="tablist" [class.has-more-start]="more().start" [class.has-more-end]="more().end" [attr.aria-label]="label() || ('wc.tabs.label' | transloco)" (keydown)="onKey($event)" (scroll)="measure()">
        @for (t of tabs(); track t.id; let i = $index) {
          <button #tab
            type="button"
            role="tab"
            class="wc-tabs__tab"
            [id]="tabId(t)"
            [class.is-selected]="t.id === current()"
            [attr.aria-selected]="t.id === current()"
            [attr.aria-controls]="panelId"
            [attr.aria-disabled]="t.disabled ? 'true' : null"
            [attr.aria-label]="t.count !== undefined ? t.label + ', ' + t.count : null"
            [tabindex]="t.id === current() ? 0 : -1"
            [matTooltip]="t.disabled ?? ''"
            (click)="choose(t)"
          >
            {{ t.label | wcLabel }}
            @if (t.count !== undefined) {
              <span class="wc-tabs__count" aria-hidden="true">{{ t.count }}</span>
            }
          </button>
        }
      </div>
      <div class="wc-tabs__panel" role="tabpanel" [id]="panelId" [attr.aria-labelledby]="currentTabId()" tabindex="0">
        <ng-content />
      </div>
    } @else {
      <nav #list class="wc-tabs__list" [class.has-more-start]="more().start" [class.has-more-end]="more().end" [attr.aria-label]="label() || ('wc.tabs.label' | transloco)" (scroll)="measure()">
        @for (t of tabs(); track t.id) {
          @if (t.disabled) {
            <span class="wc-tabs__tab" role="link" aria-disabled="true" tabindex="0" [matTooltip]="t.disabled">{{ t.label | wcLabel }}</span>
          } @else {
            <a
              class="wc-tabs__tab"
              [routerLink]="t.route"
              [queryParams]="t.queryParams ?? null"
              [class.is-selected]="t.id === current()"
              [attr.aria-current]="t.id === current() ? 'page' : null"
              (click)="selected.set(t.id)"
            >
              {{ t.label | wcLabel }}
              @if (t.count !== undefined) {
                <span class="wc-tabs__count">{{ t.count }}</span>
              }
            </a>
          }
        }
      </nav>
    }
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .wc-tabs__list {
      display: flex; gap: 0; overflow-x: auto; scrollbar-width: none;
      box-shadow: inset 0 -1px 0 var(--color-divider);
    }
    .wc-tabs__list::-webkit-scrollbar { display: none; }
    /* 30-Nov-2026 UX fix 10: on a phone the tabs that do not fit were hidden with no sign they exist. The edge that
       has more tabs behind it now fades out, so the strip reads as scrollable (logical: flips in right-to-left). */
    .wc-tabs__list.has-more-end { mask-image: linear-gradient(to right, #000 calc(100% - 48px), transparent); }
    .wc-tabs__list.has-more-start { mask-image: linear-gradient(to left, #000 calc(100% - 48px), transparent); }
    .wc-tabs__list.has-more-start.has-more-end { mask-image: linear-gradient(to right, transparent, #000 48px, #000 calc(100% - 48px), transparent); }
    :host-context([dir='rtl']) .wc-tabs__list.has-more-end { mask-image: linear-gradient(to left, #000 calc(100% - 48px), transparent); }
    :host-context([dir='rtl']) .wc-tabs__list.has-more-start { mask-image: linear-gradient(to right, #000 calc(100% - 48px), transparent); }
    :host-context([dir='rtl']) .wc-tabs__list.has-more-start.has-more-end { mask-image: linear-gradient(to right, transparent, #000 48px, #000 calc(100% - 48px), transparent); }
    .wc-tabs__tab {
      position: relative; display: inline-flex; align-items: center; gap: 6px; flex: none;
      height: max(44px, var(--wc-target-min)); padding: 0 16px; border: 0; background: none;
      color: var(--color-tab-default); font: var(--wc-type-body-m); text-decoration: none; white-space: nowrap; cursor: pointer;
      transition: color var(--wc-motion-control) ease, background-color var(--wc-motion-control) ease;
    }
    .wc-tabs__tab:hover { color: var(--color-tab-selected); background: var(--color-aurum-50); }
    .wc-tabs__tab:focus-visible { outline-offset: -2px; }
    .wc-tabs__tab.is-selected { color: var(--color-tab-selected); font-weight: 700; }
    .wc-tabs__tab.is-selected::after {
      content: ''; position: absolute; inset-inline-start: 0; inset-inline-end: 0; bottom: 0; height: 2px; background: var(--color-tab-selected);
    }
    .wc-tabs__tab[aria-disabled='true'] { color: var(--color-tab-inactive); background: none; cursor: not-allowed; }
    .wc-tabs__count {
      display: inline-grid; place-items: center; min-width: 20px; height: 18px; padding: 0 6px; border-radius: var(--wc-radius-pill);
      background: var(--color-slate-100); color: var(--color-slate-800); font: 700 0.75rem/1 var(--wc-font-family);
      font-variant-numeric: var(--wc-numeric);
    }
    .is-selected .wc-tabs__count { background: var(--color-aurum-100); color: var(--color-aurum-900); }
    .wc-tabs__panel { padding-top: var(--wc-space-4); }
    .wc-tabs__panel:focus-visible { outline-offset: 2px; }
  `,
})
export class WcTabs {
  readonly tabs = input.required<WcTab[]>();
  readonly selected = model<string>('');
  readonly mode = input<'content' | 'nav'>('content');
  /** The tab list's accessible name; defaults to the library's "Views". */
  readonly label = input<string>('');

  protected readonly panelId = wcUniqueId('wc-tabpanel');
  private readonly prefix = wcUniqueId('wc-tab');
  private readonly tabEls = viewChildren<ElementRef<HTMLButtonElement>>('tab');
  private readonly listEl = viewChild<ElementRef<HTMLElement>>('list');
  /** 30-Nov-2026 UX fix 10: whether tabs are hidden past the start / end edge (drives the fade cue). */
  protected readonly more = signal({ start: false, end: false });
  protected readonly current = computed(() => this.selected() || this.tabs().find((t) => !t.disabled)?.id || '');
  protected readonly currentTabId = computed(() => `${this.prefix}-${this.current()}`);

  constructor() {
    // 30-Nov-2026 UX fix 10: keep the fade cue in step with the strip's width, and bring the selected tab into view
    // (on a phone "Audit" sat off-screen with nothing to say it was the page you were on).
    let ro: ResizeObserver | undefined;
    inject(DestroyRef).onDestroy(() => ro?.disconnect());
    afterRenderEffect(() => {
      const el = this.listEl()?.nativeElement;
      this.current();
      if (!el) return;
      if (!ro && typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(() => this.measure());
        ro.observe(el);
      }
      const on = el.querySelector<HTMLElement>('.is-selected');
      if (on && el.scrollWidth > el.clientWidth) {
        const box = el.getBoundingClientRect();
        const tab = on.getBoundingClientRect();
        if (tab.left < box.left || tab.right > box.right) el.scrollLeft += tab.left - box.left - (box.width - tab.width) / 2;
      }
      this.measure();
    });
  }

  /** Recompute the overflow edges. scrollLeft is negative in right-to-left, so the distance is taken as absolute. */
  protected measure(): void {
    const el = this.listEl()?.nativeElement;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const x = Math.abs(el.scrollLeft);
    const next = { start: max > 1 && x > 1, end: max > 1 && x < max - 1 };
    const cur = this.more();
    if (cur.start !== next.start || cur.end !== next.end) this.more.set(next);
  }

  protected tabId(t: WcTab): string {
    return `${this.prefix}-${t.id}`;
  }

  protected choose(t: WcTab): void {
    if (!t.disabled) {
      this.selected.set(t.id);
    }
  }

  protected onKey(e: KeyboardEvent): void {
    const enabled = this.tabs().filter((t) => !t.disabled);
    const idx = enabled.findIndex((t) => t.id === this.current());
    let next = -1;
    if (e.key === 'ArrowRight') {
      next = (idx + 1) % enabled.length;
    } else if (e.key === 'ArrowLeft') {
      next = (idx - 1 + enabled.length) % enabled.length;
    } else if (e.key === 'Home') {
      next = 0;
    } else if (e.key === 'End') {
      next = enabled.length - 1;
    }
    if (next >= 0) {
      e.preventDefault();
      const t = enabled[next];
      this.selected.set(t.id);
      const i = this.tabs().indexOf(t);
      this.tabEls()[i]?.nativeElement.focus();
    }
  }
}
