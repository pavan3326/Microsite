import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, input, model, output, signal, viewChild } from '@angular/core';
import { LucideSearch, LucideX } from '@lucide/angular';
import { wcUniqueId } from '../core/id';
import { WcIcon } from '../core/icon.component';
import { formatNumber } from '../format/format';

/**
 * B4.13 Search field: in-page quick search over a list (LT-04). Debounce 300 ms, 2-character
 * minimum (one character runs no search), clear button, Esc clears, the result count is announced.
 * `query` updates on every keystroke; `searched` emits the debounced query ('' when cleared).
 */
@Component({
  selector: 'wc-search-field',
  imports: [WcIcon, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-search-field', role: 'search', '[attr.aria-label]': 'scope()' },
  template: `
    <div class="wc-search__box">
      <wc-icon [icon]="icons.search" size="xs" class="wc-search__icon" />
      <input #input
        type="search"
        class="wc-search__input"
        [id]="id"
        [placeholder]="scope()"
        [attr.aria-label]="scope()"
        [value]="query()"
        (input)="onInput($any($event.target).value)"
        (keydown.escape)="clear()"
      />
      @if (query()) {
        <button type="button" class="wc-search__clear" [attr.aria-label]="'wc.searchField.clear' | transloco" (click)="clear()">
          <wc-icon [icon]="icons.x" size="xs" />
        </button>
      }
      <span class="wc-search__border" aria-hidden="true"></span>
    </div>
    <span class="wc-visually-hidden" aria-live="polite">{{ announcement() }}</span>
  `,
  styles: `
    :host { display: flex; align-items: center; gap: var(--wc-space-3); width: 100%; max-width: 320px; }
    .wc-search__box {
      position: relative; display: flex; align-items: center; gap: var(--wc-space-2); flex: 1 1 auto; min-width: 0;
      height: max(38px, var(--wc-target-min)); padding: 0 6px 0 12px; border-radius: var(--wc-radius-control); background: var(--color-container);
    }
    .wc-search__border {
      position: absolute; inset: 0; border: 1px solid var(--wc-field-border-rest); border-radius: var(--wc-radius-control);
      pointer-events: none; transition: border-color var(--wc-motion-control) ease;
    }
    .wc-search__box:hover .wc-search__border { border-color: var(--wc-field-border-hover); }
    .wc-search__box:focus-within .wc-search__border { border: 2px solid var(--wc-field-border-focus); }
    .wc-search__icon { color: var(--color-icon-default); }
    .wc-search__input {
      flex: 1 1 auto; min-width: 0; height: 100%; border: 0; outline: none; background: none;
      font: var(--wc-type-body-m); color: var(--color-body-m);
    }
    .wc-search__input::placeholder { color: var(--color-input-default-text); }
    .wc-search__input::-webkit-search-cancel-button { display: none; }
    .wc-search__clear {
      display: inline-grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 0;
      border-radius: var(--wc-radius-inner); background: none; color: var(--color-icon-default); cursor: pointer;
    }
    .wc-search__clear:hover { background: var(--color-aurum-50); }
    @media (min-width: 1440px) { :host { max-width: var(--wc-field-w-l); } }
    @media (max-width: 599.98px) { :host { max-width: none; } }
  `,
})
export class WcSearchField {
  /** Placeholder and accessible name: "Search by account, client name or reference". */
  readonly scope = input.required<string>();
  readonly debounce = input<number>(300);
  readonly minChars = input<number>(2);
  readonly resultCount = input<number | null>(null);
  /** The plural noun in the announced count ("12 accounts found"); defaults to "results". */
  readonly noun = input<string>('');
  private readonly i18n = inject(TranslocoService);
  readonly query = model<string>('');
  readonly searched = output<string>();

  protected readonly id = wcUniqueId('wc-search');
  protected readonly icons = { search: LucideSearch, x: LucideX };
  protected readonly announcement = signal('');
  private readonly inputEl = viewChild.required<ElementRef<HTMLInputElement>>('input');
  private timer: ReturnType<typeof setTimeout> | undefined;
  private lastEmitted = '';

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected onInput(text: string): void {
    this.query.set(text);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.emit(text.trim()), this.debounce());
  }

  private emit(q: string): void {
    const effective = q.length >= this.minChars() ? q : '';
    if (effective === this.lastEmitted) {
      return;
    }
    this.lastEmitted = effective;
    this.searched.emit(effective);
    setTimeout(() => {
      const n = this.resultCount();
      this.announcement.set(
        n === null ? '' : this.i18n.translate('wc.searchField.found', { count: formatNumber(n), noun: this.noun() || this.i18n.translate('wc.searchField.results') }),
      );
    }, 600);
  }

  clear(): void {
    clearTimeout(this.timer);
    this.query.set('');
    this.emit('');
    this.inputEl().nativeElement.focus();
  }

  focus(): void {
    this.inputEl().nativeElement.focus();
  }
}
