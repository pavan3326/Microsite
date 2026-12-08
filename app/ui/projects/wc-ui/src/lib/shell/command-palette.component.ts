import { WcLabelPipe } from '../core/text';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  input,
  model,
  output,
  signal,
  viewChild,
  inject,
} from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { LucideSearch } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { WcPaletteGroup, WcPaletteItem } from './shell.models';

/**
 * Global search and command palette (03 B8.8, PP-GLB-02, 04 KB-04). Presentational: the application
 * supplies the groups (e.g. Recently viewed · Clients · Accounts · Commands)
 * and reacts to `queryChange`. Keyboard: ↑/↓ move, Enter opens, Ctrl/⌘+Enter opens in a new tab,
 * Esc closes. ">" limits results to commands. Full screen on phones (01 D11).
 */
@Component({
  selector: 'wc-command-palette',
  imports: [A11yModule, WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-shell-palette-host' },
  template: `
    <div class="wc-shell-backdrop wc-shell-backdrop--light" (click)="closed.emit()" aria-hidden="true"></div>
    <div
      class="wc-shell-palette"
      role="dialog"
      aria-modal="true"
      [attr.aria-label]="'wc.palette.label' | transloco"
      cdkTrapFocus
      (keydown)="onKey($event)"
      data-testid="PP-GLB-02__palette"
    >
      <div class="wc-shell-palette__input">
        <wc-icon [icon]="searchIcon" size="sm" />
        <input #input
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls="wc-palette-list"
          aria-autocomplete="list"
          [attr.aria-activedescendant]="activeId()"
          [placeholder]="'wc.palette.placeholder' | transloco"
          [value]="query()"
          (input)="onInput($any($event.target).value)"
          autocomplete="off"
          spellcheck="false"
          data-testid="PP-GLB-02__input"
        />
        <button type="button" class="wc-shell-palette__close" (click)="closed.emit()" [attr.aria-label]="'wc.palette.close' | transloco" data-testid="PP-GLB-02__close">
          <kbd>{{ 'wc.palette.esc' | transloco }}</kbd>
        </button>
      </div>
      <div class="wc-shell-palette__body" id="wc-palette-list" role="listbox" [attr.aria-label]="'wc.palette.results' | transloco">
        @if (error()) {
          <p class="wc-shell-palette__msg">{{ error() }}</p>
        }
        @if (loading()) {
          <p class="wc-shell-palette__msg" aria-live="polite">{{ 'wc.autocomplete.searching' | transloco }}</p>
        } @else if (noResults()) {
          <p class="wc-shell-palette__msg" data-testid="PP-GLB-02__no-results">
            {{ 'wc.palette.noResults' | transloco: { query: query() } }}
          </p>
        }
        @for (group of groups(); track group.key) {
          @if (group.items.length) {
            <div role="group" class="wc-shell-palette__group" [attr.aria-labelledby]="'wc-pg-' + group.key">
              <div class="wc-shell-palette__glabel" [id]="'wc-pg-' + group.key">{{ group.label | wcLabel }}</div>
              @for (item of group.items; track item.id) {
                @let idx = indexOf(item); <!-- i18n-ok: template variable, not text -->
                <div
                  role="option"
                  class="wc-shell-palette__row"
                  [class.wc-shell-palette__row--active]="idx === active()"
                  [id]="'wc-po-' + idx"
                  [attr.aria-selected]="idx === active()"
                  (mouseenter)="active.set(idx)"
                  tabindex="-1"
                  (click)="pick(item, $event.ctrlKey || $event.metaKey)"
                  (keydown.enter)="pick(item, false)"
                  [attr.data-testid]="'PP-GLB-02__result-' + item.id"
                >
                  <span class="wc-shell-palette__icon"><wc-icon [icon]="item.icon" size="xs" /></span>
                  <span class="wc-shell-palette__text">
                    <span class="wc-shell-palette__title">{{ item.title }}</span>
                    @if (item.subtitle) {
                      <span class="wc-shell-palette__sub">{{ item.subtitle }}</span>
                    }
                  </span>
                  @for (tag of item.tags ?? []; track tag) {
                    <span class="wc-shell-palette__tag">{{ tag | wcLabel }}</span>
                  }
                  @if (item.shortcut?.length) {
                    <span class="wc-shell-palette__keys">
                      @for (k of item.shortcut; track $index) {
                        <kbd>{{ k }}</kbd>
                      }
                    </span>
                  }
                </div>
              }
              @if (group.seeAll && group.total > group.items.length) {
                <button type="button" class="wc-shell-palette__seeall" (click)="seeAll.emit(group.seeAll.route)">
                  {{ group.seeAll.label | wcLabel: { count: group.total } }}
                </button>
              }
            </div>
          }
        }
      </div>
      <div class="wc-shell-palette__foot" aria-hidden="true">
        <span><kbd>↑</kbd><kbd>↓</kbd> {{ 'wc.palette.foot.move' | transloco }}</span>
        <span><kbd>{{ 'wc.palette.enter' | transloco }}</kbd> {{ 'wc.palette.foot.open' | transloco }}</span>
        <span><kbd>{{ modKey() || ('wc.palette.ctrl' | transloco) }}</kbd><kbd>{{ 'wc.palette.enter' | transloco }}</kbd> {{ 'wc.palette.foot.newTab' | transloco }}</span>
        <span><kbd>{{ '>' }}</kbd> {{ 'wc.palette.foot.commands' | transloco }}</span>
      </div>
      <div class="wc-visually-hidden" aria-live="polite">{{ announcement() }}</div>
    </div>
  `,
})
export class WcCommandPalette {
  readonly groups = input.required<readonly WcPaletteGroup[]>();
  readonly query = model('');
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  /** The modifier key's name ("⌘" on a Mac); defaults to the library's "Ctrl". */
  readonly modKey = input('');
  readonly choose = output<{ item: WcPaletteItem; newTab: boolean }>();
  readonly seeAll = output<string>();
  readonly closed = output<void>();

  protected readonly searchIcon = LucideSearch;
  private readonly i18n = inject(TranslocoService);
  protected readonly active = signal(0);
  private readonly inputEl = viewChild<ElementRef<HTMLInputElement>>('input');

  protected readonly flat = computed(() => this.groups().flatMap((g) => g.items));
  protected readonly activeId = computed(() => (this.flat().length ? `wc-po-${this.active()}` : null));
  protected readonly noResults = computed(
    () => this.query().replace(/^>/, '').trim().length >= 2 && !this.loading() && !this.error() && this.flat().length === 0,
  );
  protected readonly announcement = computed(() => {
    const n = this.flat().length;
    return this.loading() ? '' : this.i18n.translate(n === 1 ? 'wc.palette.resultCount.one' : 'wc.palette.resultCount.other', { count: n });
  });

  constructor() {
    afterNextRender(() => this.inputEl()?.nativeElement.focus());
    effect(() => {
      this.groups();
      this.active.set(0);
    });
  }

  protected indexOf(item: WcPaletteItem): number {
    return this.flat().indexOf(item);
  }

  protected onInput(value: string): void {
    this.query.set(value);
  }

  protected pick(item: WcPaletteItem, newTab: boolean): void {
    this.choose.emit({ item, newTab });
  }

  protected onKey(event: KeyboardEvent): void {
    const n = this.flat().length;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (n) this.active.set((this.active() + 1) % n);
        this.scrollActive();
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (n) this.active.set((this.active() - 1 + n) % n);
        this.scrollActive();
        break;
      case 'Enter': {
        const item = this.flat()[this.active()];
        if (item) {
          event.preventDefault();
          this.pick(item, event.ctrlKey || event.metaKey);
        }
        break;
      }
      case 'Escape':
        event.preventDefault();
        this.closed.emit();
        break;
    }
  }

  private scrollActive(): void {
    queueMicrotask(() => document.getElementById(`wc-po-${this.active()}`)?.scrollIntoView({ block: 'nearest' }));
  }
}
