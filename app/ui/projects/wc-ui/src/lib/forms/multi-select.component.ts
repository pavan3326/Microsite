import { WcLabelPipe } from '../core/text';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import {
  ChangeDetectionStrategy,
  Component,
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
import { LucideCheck, LucideChevronDown, LucideSearch, LucideX } from '@lucide/angular';
import { wcUniqueId } from '../core/id';
import { WcIcon } from '../core/icon.component';
import { WcOption } from '../core/types';
import { WC_EMPTY_FIELD_STATE, WcFieldControl, WcFieldState } from './field-control';

/**
 * B4.8 Multi-select. Selected values show as removable chips in the box ("+3 more" when they
 * overflow); the panel has search (above 10 options), "Select all (n)" / "Clear", checkbox options,
 * a "n selected" footer and an optional maximum. Listbox with aria-multiselectable; Space toggles,
 * Ctrl+A selects all, Esc closes, Backspace in the box removes the last chip.
 */
@Component({
  selector: 'wc-multi-select',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: WcFieldControl, useExisting: forwardRef(() => WcMultiSelect) }],
  templateUrl: './multi-select.component.html',
  styleUrl: './multi-select.component.scss',
})
export class WcMultiSelect<T = string> extends WcFieldControl implements ControlValueAccessor {
  readonly options = input.required<WcOption<T>[]>();
  /** Defaults to the library's "Select". */
  readonly placeholder = input<string>('');
  readonly max = input<number | null>(null);
  readonly searchable = input<boolean | 'auto'>('auto');
  /** How many chips show before "+n more". */
  readonly visibleChips = input<number>(2);
  readonly value = model<T[]>([]);

  override readonly missingVerb = 'Select' as const;
  readonly controlId = wcUniqueId('wc-multi');
  protected readonly listId = wcUniqueId('wc-multi-list');
  readonly fieldState = signal<WcFieldState>(WC_EMPTY_FIELD_STATE);
  private readonly i18n = inject(TranslocoService);
  protected readonly searchLabel = computed(() => {
    const field = this.fieldState().label;
    return field ? this.i18n.translate('wc.multiSelect.searchField', { field }) : this.i18n.translate('wc.multiSelect.searchOptions');
  });
  readonly ngControl = inject(NgControl, { self: true, optional: true });
  private readonly cvaDisabled = signal(false);
  readonly disabled = this.cvaDisabled.asReadonly();
  readonly readonly = signal(false).asReadonly();
  readonly empty = computed(() => this.value().length === 0);
  readonly focused = signal(false);

  protected readonly open = signal(false);
  protected readonly query = signal('');
  protected readonly active = signal(0);
  protected readonly icons = { chevron: LucideChevronDown, check: LucideCheck, search: LucideSearch, x: LucideX };
  protected readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 },
  ];
  private readonly trigger = viewChild.required<ElementRef<HTMLElement>>('trigger');
  protected readonly triggerWidth = signal(280);

  protected readonly showSearch = computed(() =>
    this.searchable() === 'auto' ? this.options().length > 10 : this.searchable() === true,
  );
  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    return q ? this.options().filter((o) => o.label.toLowerCase().includes(q)) : this.options();
  });
  protected readonly selectedOptions = computed(() => this.options().filter((o) => this.value().includes(o.value)));
  protected readonly chips = computed(() => this.selectedOptions().slice(0, this.visibleChips()));
  protected readonly overflow = computed(() => Math.max(0, this.selectedOptions().length - this.visibleChips()));
  protected readonly atMax = computed(() => this.max() !== null && this.value().length >= this.max()!);

  private onChange: (v: T[]) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  constructor() {
    super();
    if (this.ngControl) {
      this.ngControl.valueAccessor = this;
    }
  }

  writeValue(v: T[] | null): void {
    this.value.set(v ?? []);
  }
  registerOnChange(fn: (v: T[]) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(d: boolean): void {
    this.cvaDisabled.set(d);
  }
  focus(): void {
    this.trigger().nativeElement.focus();
  }

  protected isSelected(o: WcOption<T>): boolean {
    return this.value().includes(o.value);
  }

  protected optionDisabled(o: WcOption<T>): boolean {
    return !!o.disabled || (this.atMax() && !this.isSelected(o));
  }

  protected toggleOpen(): void {
    if (this.disabled()) {
      return;
    }
    if (!this.open()) {
      this.triggerWidth.set(Math.max(280, this.trigger().nativeElement.getBoundingClientRect().width));
      this.active.set(0);
    }
    this.open.update((o) => !o);
  }

  protected close(): void {
    if (this.open()) {
      this.open.set(false);
      this.query.set('');
      this.onTouched();
      this.trigger().nativeElement.focus();
    }
  }

  protected toggle(o: WcOption<T>): void {
    if (this.optionDisabled(o)) {
      return;
    }
    const next = this.isSelected(o) ? this.value().filter((v) => v !== o.value) : [...this.value(), o.value];
    this.set(next);
  }

  protected remove(o: WcOption<T>, event?: Event): void {
    event?.stopPropagation();
    this.set(this.value().filter((v) => v !== o.value));
  }

  protected selectAll(): void {
    const room = this.max() ?? Infinity;
    const current = new Set(this.value());
    for (const o of this.filtered()) {
      if (!o.disabled && current.size < room) {
        current.add(o.value);
      }
    }
    this.set([...current]);
  }

  protected clear(): void {
    this.set([]);
  }

  private set(next: T[]): void {
    this.value.set(next);
    this.onChange(next);
  }

  protected onTriggerKey(e: KeyboardEvent): void {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!this.open()) {
        this.toggleOpen();
      }
    } else if (e.key === 'Backspace' && this.selectedOptions().length) {
      const last = this.selectedOptions()[this.selectedOptions().length - 1];
      this.remove(last);
    }
  }

  protected onPanelKey(e: KeyboardEvent): void {
    const list = this.filtered();
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      this.active.update((i) => Math.min(list.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      this.active.update((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' || (e.key === ' ' && !(e.target instanceof HTMLInputElement))) {
      e.preventDefault();
      const o = list[this.active()];
      if (o) {
        this.toggle(o);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      this.close();
    } else if (e.key === 'a' && (e.ctrlKey || e.metaKey) && !(e.target instanceof HTMLInputElement)) {
      e.preventDefault();
      this.selectAll();
    }
  }

  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  protected focusPanel(): void {
    setTimeout(() => {
      const el = this.panel()?.nativeElement;
      el?.querySelector<HTMLElement>('input, [role="listbox"]')?.focus();
    });
  }

  protected optionId(i: number): string {
    return `${this.listId}-o${i}`;
  }
}
