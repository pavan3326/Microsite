import { WcLabelPipe } from '../core/text';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  forwardRef,
  inject,
  input,
  model,
  signal,
  viewChild,
} from '@angular/core';
import { ControlValueAccessor, NgControl } from '@angular/forms';
import { MatAutocomplete, MatAutocompleteSelectedEvent, MatAutocompleteTrigger } from '@angular/material/autocomplete';
import { MatOption } from '@angular/material/core';
import { LucideSearch, LucideX } from '@lucide/angular';
import { Observable, Subject, catchError, debounceTime, map, of, switchMap, tap } from 'rxjs';
import { wcUniqueId } from '../core/id';
import { WcIcon } from '../core/icon.component';
import { WcOption } from '../core/types';
import { WC_EMPTY_FIELD_STATE, WcFieldControl, WcFieldState } from './field-control';

type SearchState = 'idle' | 'loading' | 'results' | 'empty' | 'error';

/**
 * B4.7 Combobox / autocomplete: type to find one item in a long or server-side list (fund search,
 * person lookup, account picker). matAutocomplete attached to a native input; debounce 300 ms and
 * a 2-character minimum; loading ("Searching…" after 300 ms), no-results, error-with-retry and
 * "Showing 10 of 240" status rows. The matched text is emphasised in each option.
 * An option with `disabled` (PMS 7 Oct 2026, CR-ORD-02: a name on the restricted list) is shown greyed with its
 * `hint` ("On the restricted list") and cannot be chosen by pointer or keyboard.
 */
@Component({
  selector: 'wc-autocomplete',
  imports: [MatAutocomplete, MatAutocompleteTrigger, MatOption, WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: WcFieldControl, useExisting: forwardRef(() => WcAutocomplete) }],
  template: `
    <wc-icon class="wc-ac__lead" [icon]="icons.search" size="xs" />
    <input #inputEl
      class="wc-input"
      type="text"
      autocomplete="off"
      [id]="controlId"
      [value]="text()"
      [placeholder]="placeholder()"
      [disabled]="disabled()"
      [matAutocomplete]="auto"
      [attr.aria-describedby]="fieldState().describedBy"
      [attr.aria-invalid]="fieldState().invalid ? 'true' : null"
      [attr.aria-required]="fieldState().required ? 'true' : null"
      (input)="onInput($any($event.target).value)"
      (focus)="onFocus()"
      (blur)="onBlur()"
      (keydown.arrowdown)="onArrowDown()"
      (keydown.escape)="onEscape()"
    />
    @if (text()) {
      <button type="button" class="wc-ac__clear" [attr.aria-label]="'wc.autocomplete.clear' | transloco" (click)="clear()">
        <wc-icon [icon]="icons.x" size="xs" />
      </button>
    }
    <span class="wc-visually-hidden" aria-live="polite">{{ announcement() }}</span>
    <mat-autocomplete #auto="matAutocomplete" class="wc-ac-panel" [displayWith]="displayFn" (optionSelected)="select($event)">
      @switch (state()) {
        @case ('loading') {
          <mat-option [disabled]="true" class="wc-ac__status">{{ 'wc.autocomplete.searching' | transloco }}</mat-option>
        }
        @case ('error') {
          <mat-option [disabled]="true" class="wc-ac__status">
            {{ 'wc.autocomplete.error' | transloco }}
            <button type="button" class="wc-ac__retry" (mousedown)="$event.preventDefault()" (click)="retry()">{{ 'common.tryAgain' | transloco }}</button>
          </mat-option>
        }
        @case ('empty') {
          <mat-option [disabled]="true" class="wc-ac__status">{{ noResultsText() }}</mat-option>
        }
        @case ('results') {
          @for (o of results(); track $index) {
            <mat-option [value]="o" [disabled]="!!o.disabled" [class.wc-ac__opt--disabled]="!!o.disabled">
              <span class="wc-ac__opt">
                <span>
                  @for (part of highlight(o.label); track $index) {
                    @if (part.match) {<strong>{{ part.text }}</strong>} @else {<span>{{ part.text }}</span>}
                  }
                </span>
                @if (o.hint) {
                  <small>{{ o.hint | wcLabel }}</small>
                }
              </span>
            </mat-option>
          }
          @if (total() > results().length) {
            <mat-option [disabled]="true" class="wc-ac__status">{{ 'wc.autocomplete.showing' | transloco: { shown: results().length, total: total() } }}</mat-option>
          }
        }
      }
    </mat-autocomplete>
  `,
  styles: `
    :host { display: flex; align-items: center; gap: var(--wc-space-2); flex: 1 1 auto; min-width: 0; }
    .wc-ac__lead { color: var(--color-icon-default); }
    .wc-ac__clear {
      display: inline-grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 0;
      border-radius: var(--wc-radius-inner); background: none; color: var(--color-icon-default); cursor: pointer;
    }
    .wc-ac__clear:hover { background: var(--color-aurum-50); }
    .wc-ac__opt { display: flex; flex-direction: column; line-height: 1.25; padding-block: 4px; }
    .wc-ac__opt small { font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    .wc-ac__opt--disabled .wc-ac__opt, .wc-ac__opt--disabled .wc-ac__opt small { color: var(--wc-color-text-disabled); }
    .wc-ac__retry { margin-inline-start: 8px; padding: 0; border: 0; background: none; color: var(--color-text-link); font-weight: 700; cursor: pointer; }
  `,
})
export class WcAutocomplete<T = unknown> extends WcFieldControl implements ControlValueAccessor {
  readonly search = input.required<(q: string) => Observable<{ items: WcOption<T>[]; total?: number }>>();
  readonly placeholder = input<string>('');
  /**
   * Characters typed before a search runs. 0 (4-Dec-2026, eMACH Insights sweep) lists the first options on focus or
   * ArrowDown, before anything is typed, for a short catalogue a person browses rather than recalls.
   */
  readonly minChars = input<number>(2);
  readonly debounce = input<number>(300);
  /** "No funds match 'baillie'" - `{q}` is replaced by the query. Defaults to the library's "No results match '…'". */
  readonly noResults = input<string>('');
  readonly value = model<WcOption<T> | null>(null);

  readonly controlId = wcUniqueId('wc-ac');
  readonly fieldState = signal<WcFieldState>(WC_EMPTY_FIELD_STATE);
  readonly ngControl = inject(NgControl, { self: true, optional: true });
  private readonly cvaDisabled = signal(false);
  readonly disabled = this.cvaDisabled.asReadonly();
  readonly readonly = signal(false).asReadonly();
  readonly focused = signal(false);
  protected readonly text = signal('');
  readonly empty = computed(() => this.text() === '');

  protected readonly state = signal<SearchState>('idle');
  protected readonly results = signal<WcOption<T>[]>([]);
  protected readonly total = signal(0);
  protected readonly icons = { search: LucideSearch, x: LucideX };
  private readonly i18n = inject(TranslocoService);
  protected readonly noResultsText = computed(() =>
    this.noResults()
      ? this.noResults().replace('{q}', this.text().trim())
      : this.i18n.translate('wc.autocomplete.noResults', { q: this.text().trim() }),
  );
  protected readonly announcement = computed(() => {
    switch (this.state()) {
      case 'results':
        return this.i18n.translate('wc.autocomplete.results', { count: this.total() || this.results().length });
      case 'empty':
        return this.noResultsText();
      case 'error':
        return this.i18n.translate('wc.autocomplete.unavailable');
      default:
        return '';
    }
  });
  protected readonly displayFn = (o: WcOption<T> | string | null): string =>
    typeof o === 'string' ? o : (o?.label ?? '');

  private readonly inputEl = viewChild.required<ElementRef<HTMLInputElement>>('inputEl');
  private readonly trigger = viewChild(MatAutocompleteTrigger);
  private readonly queries = new Subject<string>();
  private onChange: (v: WcOption<T> | null) => void = () => undefined;
  private onTouched: () => void = () => undefined;
  private loadingTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    super();
    if (this.ngControl) {
      this.ngControl.valueAccessor = this;
    }
    const sub = this.queries
      .pipe(
        debounceTime(this.debounce()),
        tap(() => {
          clearTimeout(this.loadingTimer);
          this.loadingTimer = setTimeout(() => this.state.set('loading'), 300);
        }),
        switchMap((q) =>
          this.search()(q).pipe(
            map((r) => ({ ok: true as const, r })),
            catchError(() => of({ ok: false as const, r: null })),
          ),
        ),
      )
      .subscribe((res) => {
        clearTimeout(this.loadingTimer);
        if (!res.ok || !res.r) {
          this.state.set('error');
          return;
        }
        this.results.set(res.r.items);
        this.total.set(res.r.total ?? res.r.items.length);
        this.state.set(res.r.items.length ? 'results' : 'empty');
        // The panel opened on focus while it had no options; show it once the browse list has arrived.
        if (this.focused() && !this.trigger()?.panelOpen) setTimeout(() => this.trigger()?.openPanel());
      });
    inject(DestroyRef).onDestroy(() => {
      sub.unsubscribe();
      clearTimeout(this.loadingTimer);
    });
  }

  writeValue(v: WcOption<T> | null): void {
    this.value.set(v ?? null);
    this.text.set(v?.label ?? '');
  }
  registerOnChange(fn: (v: WcOption<T> | null) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(d: boolean): void {
    this.cvaDisabled.set(d);
  }
  focus(): void {
    this.inputEl().nativeElement.focus();
  }

  protected onInput(text: string): void {
    this.text.set(text);
    if (this.value()) {
      this.value.set(null);
      this.onChange(null);
    }
    if (text.trim().length >= this.minChars()) {
      this.queries.next(text.trim());
    } else {
      this.state.set('idle');
      this.results.set([]);
    }
  }

  protected select(e: MatAutocompleteSelectedEvent): void {
    const o = e.option.value as WcOption<T>;
    if (o.disabled) {
      return;
    }
    this.value.set(o);
    this.text.set(o.label);
    this.onChange(o);
  }

  protected clear(): void {
    this.text.set('');
    this.value.set(null);
    this.state.set('idle');
    this.results.set([]);
    this.onChange(null);
    this.focus();
  }

  protected retry(): void {
    this.queries.next(this.text().trim());
  }

  protected onEscape(): void {
    if (this.state() === 'idle' && this.text()) {
      this.clear();
    }
  }

  protected onFocus(): void {
    this.focused.set(true);
    this.browse();
  }

  protected onArrowDown(): void {
    this.browse();
  }

  /** With minChars 0, an empty box lists the first options (once; typing narrows them as usual). */
  private browse(): void {
    if (this.minChars() === 0 && !this.text().trim() && this.state() === 'idle') this.queries.next('');
  }

  protected onBlur(): void {
    this.focused.set(false);
    this.onTouched();
  }

  protected highlight(label: string): { text: string; match: boolean }[] {
    const q = this.text().trim();
    const i = q ? label.toLowerCase().indexOf(q.toLowerCase()) : -1;
    if (i < 0) {
      return [{ text: label, match: false }];
    }
    return [
      { text: label.slice(0, i), match: false },
      { text: label.slice(i, i + q.length), match: true },
      { text: label.slice(i + q.length), match: false },
    ].filter((p) => p.text);
  }
}
