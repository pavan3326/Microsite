import { WcLabelPipe } from '../core/text';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  forwardRef,
  inject,
  input,
  model,
  signal,
  viewChild,
} from '@angular/core';
import { ControlValueAccessor, NgControl } from '@angular/forms';
import { MatOptgroup, MatOption } from '@angular/material/core';
import { MatSelect, MatSelectTrigger } from '@angular/material/select';
import { LucideCheck, LucideChevronDown } from '@lucide/angular';
import { wcUniqueId } from '../core/id';
import { WcIcon } from '../core/icon.component';
import { WcOption } from '../core/types';
import { WC_EMPTY_FIELD_STATE, WcFieldControl, WcFieldState } from './field-control';

/**
 * B4.6 Select: one value from a short known list (<= 15). mat-select used WITHOUT mat-form-field
 * (03 A.3.1), themed by mat.select-overrides / mat.option-overrides; the Material arrow is made
 * transparent and the Lucide chevron-down is drawn here (rotates 180 degrees when open).
 */
@Component({
  selector: 'wc-select',
  imports: [MatSelect, MatSelectTrigger, MatOption, MatOptgroup, WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: WcFieldControl, useExisting: forwardRef(() => WcSelect) }],
  // 01-Dec-2026 (usability run, a11y): the field label went in as [attr.aria-labelledby], which mat-select overwrites in
  // ngDoCheck with its own value (its aria-labelledby input + the value text), so a select's name was its value ("Select",
  // "DIB (UAE sandbox)") and never its label ("Data source"). The label id now goes through mat-select's input.
  template: `
    <mat-select #sel
      class="wc-select__control"
      [id]="controlId"
      [value]="value()"
      [placeholder]="placeholder() || ('wc.select.placeholder' | transloco)"
      [disabled]="disabled()"
      [compareWith]="compare()"
      [aria-labelledby]="fieldState().labelId ?? ''"
      [aria-describedby]="fieldState().describedBy ?? ''"
      [attr.aria-invalid]="fieldState().invalid ? 'true' : null"
      [required]="fieldState().required"
      panelClass="wc-select-panel"
      [disableOptionCentering]="true"
      (selectionChange)="choose($event.value)"
      (openedChange)="onOpened($event)"
      (focus)="focused.set(true)"
      (blur)="focused.set(open())"
    >
      <!-- The closed box shows the label only; an option's hint is shown in the open list (CR-F6-07). -->
      <mat-select-trigger>{{ selectedLabel() | wcLabel }}</mat-select-trigger>
      @if (options().length === 0) {
        <mat-option [disabled]="true">{{ emptyText() || ('wc.select.empty' | transloco) }}</mat-option>
      }
      @for (g of groups(); track g.name) {
        @if (g.name) {
          <mat-optgroup [label]="g.name">
            @for (o of g.options; track $index) {
              <mat-option [value]="o.value" [disabled]="!!o.disabled">
                <span class="wc-option">
                  <span class="wc-option__text">{{ o.label | wcLabel }}@if (o.hint) {<small>{{ o.hint | wcLabel }}</small>}</span>
                </span>
              </mat-option>
            }
          </mat-optgroup>
        } @else {
          @for (o of g.options; track $index) {
            <mat-option [value]="o.value" [disabled]="!!o.disabled">
              <span class="wc-option">
                <span class="wc-option__text">{{ o.label | wcLabel }}@if (o.hint) {<small>{{ o.hint | wcLabel }}</small>}</span>
              </span>
            </mat-option>
          }
        }
      }
    </mat-select>
    <wc-icon class="wc-select__chevron" [class.is-open]="open()" [icon]="chevron" size="xs" />
  `,
  styles: `
    :host { display: flex; align-items: center; gap: var(--wc-space-2); flex: 1 1 auto; min-width: 0; min-height: 36px; cursor: pointer; }
    .wc-select__control { flex: 1 1 auto; min-width: 0; }
    .wc-select__control:focus-visible { outline: none; }
    /* Wave 11 (WCAG 2.4.7): inside a wc-field the field's frame shows focus; a select used on its own (a decision in a
       table row, e.g. the corporate-action event page) showed nothing, so it draws the ring itself. */
    :host(:has(.wc-select__control:focus-visible)) { outline: 2px solid var(--wc-color-focus-ring); outline-offset: 2px; border-radius: var(--wc-radius-inner); }
    :host-context(.wc-field__box) { outline: none !important; } /* beats the :has() rule's higher specificity */
    .wc-select__chevron { color: var(--color-icon-default); transition: transform var(--wc-motion-control) ease; }
    .wc-select__chevron.is-open { transform: rotate(180deg); }
    .wc-option__text { display: flex; flex-direction: column; }
    .wc-option__text small { font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
  `,
})
export class WcSelect<T = unknown> extends WcFieldControl implements ControlValueAccessor {
  readonly options = input.required<WcOption<T>[]>();
  /** Defaults to the library's "Select". */
  readonly placeholder = input<string>('');
  readonly compareWith = input<((a: T, b: T) => boolean) | null>(null);
  /** Defaults to the library's "No options available". */
  readonly emptyText = input<string>('');
  readonly value = model<T | null>(null);
  // eslint-disable-next-line @angular-eslint/no-input-rename -- mirrors the native attribute name
  readonly readonlyInput = input<boolean>(false, { alias: 'readonly' });

  override readonly missingVerb = 'Select' as const;
  readonly controlId = wcUniqueId('wc-select');
  readonly fieldState = signal<WcFieldState>(WC_EMPTY_FIELD_STATE);
  readonly ngControl = inject(NgControl, { self: true, optional: true });
  private readonly cvaDisabled = signal(false);
  readonly disabled = computed(() => this.cvaDisabled() || this.readonlyInput());
  readonly readonly = computed(() => this.readonlyInput());
  readonly empty = computed(() => this.value() === null || this.value() === undefined);
  readonly focused = signal(false);

  protected readonly open = signal(false);
  protected readonly chevron = LucideChevronDown;
  protected readonly check = LucideCheck;
  private readonly select = viewChild.required<MatSelect>('sel');

  protected readonly compare = computed(() => this.compareWith() ?? ((a: T, b: T) => a === b));
  protected readonly selectedLabel = computed(() => {
    const v = this.value();
    if (v === null || v === undefined) {
      return '';
    }
    const same = this.compare();
    return this.options().find((o) => same(o.value, v))?.label ?? '';
  });
  protected readonly groups = computed(() => {
    const out: { name: string; options: WcOption<T>[] }[] = [];
    for (const o of this.options()) {
      const name = o.group ?? '';
      let g = out.find((x) => x.name === name);
      if (!g) {
        g = { name, options: [] };
        out.push(g);
      }
      g.options.push(o);
    }
    return out;
  });

  private onChange: (v: T | null) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  constructor() {
    super();
    if (this.ngControl) {
      this.ngControl.valueAccessor = this;
    }
  }

  writeValue(v: T | null): void {
    this.value.set(v ?? null);
  }
  registerOnChange(fn: (v: T | null) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(d: boolean): void {
    this.cvaDisabled.set(d);
  }

  focus(): void {
    this.select().focus();
  }

  protected choose(v: T): void {
    this.value.set(v);
    this.onChange(v);
  }

  protected onOpened(isOpen: boolean): void {
    this.open.set(isOpen);
    this.focused.set(isOpen);
    if (!isOpen) {
      this.onTouched();
    }
  }
}
