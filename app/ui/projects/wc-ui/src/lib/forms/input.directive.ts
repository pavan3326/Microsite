import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import {
  DestroyRef,
  Directive,
  ElementRef,
  Injector,
  OnInit,
  computed,
  forwardRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { NgControl } from '@angular/forms';
import { wcUniqueId } from '../core/id';
import { WC_EMPTY_FIELD_STATE, WcFieldControl, WcFieldState } from './field-control';

/**
 * B4.3 Text input / B4.4 Text area - `<wc-field label="Surname"><input wcInput formControlName="surname" /></wc-field>`.
 * A directive on the native element (DefaultValueAccessor stays in charge of the value).
 * Trims leading and trailing spaces on blur. Set `autocomplete` on every personal-data field (WCAG 1.3.5).
 */
@Directive({
  selector: 'input[wcInput], textarea[wcInput]',
  providers: [{ provide: WcFieldControl, useExisting: forwardRef(() => WcInput) }],
  host: {
    class: 'wc-input',
    '[id]': 'controlId',
    '[attr.aria-describedby]': 'fieldState().describedBy',
    '[attr.aria-invalid]': 'fieldState().invalid ? "true" : null',
    '[attr.aria-required]': 'fieldState().required ? "true" : null',
    '[attr.aria-readonly]': 'readonlyAttr() ? "true" : null',
    '(focus)': 'focused.set(true)',
    '(blur)': 'onBlur()',
    '(input)': 'onInput()',
  },
})
export class WcInput extends WcFieldControl implements OnInit {
  readonly trim = input<boolean>(true);

  private readonly el = inject<ElementRef<HTMLInputElement | HTMLTextAreaElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  readonly controlId = this.el.nativeElement.id || wcUniqueId('wc-input');
  readonly focused = signal(false);
  readonly fieldState = signal<WcFieldState>(WC_EMPTY_FIELD_STATE);
  private readonly text = signal('');
  override readonly textLength = computed(() => this.text().length);
  readonly empty = computed(() => this.text().length === 0);
  private readonly disabledSignal = signal(false);
  readonly disabled = this.disabledSignal.asReadonly();
  private readonly readonlySignal = signal(false);
  readonly readonly = this.readonlySignal.asReadonly();
  protected readonly readonlyAttr = this.readonly;
  ngControl: NgControl | null = null;

  ngOnInit(): void {
    this.ngControl = this.injector.get(NgControl, null, { self: true, optional: true });
    const el = this.el.nativeElement;
    this.readonlySignal.set(el.readOnly);
    const sync = () => {
      this.text.set(el.value ?? '');
      this.disabledSignal.set(el.disabled);
      this.readonlySignal.set(el.readOnly);
    };
    queueMicrotask(sync);
    const sub = this.ngControl?.control?.events.subscribe(() => queueMicrotask(sync));
    const mo = new MutationObserver(sync);
    mo.observe(el, { attributes: true, attributeFilter: ['disabled', 'readonly'] });
    this.destroyRef.onDestroy(() => {
      sub?.unsubscribe();
      mo.disconnect();
    });
  }

  protected onInput(): void {
    this.text.set(this.el.nativeElement.value);
  }

  protected onBlur(): void {
    this.focused.set(false);
    const el = this.el.nativeElement;
    if (this.trim() && el.value !== el.value.trim()) {
      el.value = el.value.trim();
      el.dispatchEvent(new Event('input'));
    }
  }

  focus(): void {
    this.el.nativeElement.focus();
  }
}

/**
 * B4.4 Text area with CDK autosize: min 3 rows, max 12, then scrolls.
 * `<textarea wcInput wcAutosize [minRows]="3" [maxRows]="12"></textarea>`
 */
@Directive({
  selector: 'textarea[wcAutosize]',
  hostDirectives: [
    {
      directive: CdkTextareaAutosize,
      inputs: ['cdkAutosizeMinRows: minRows', 'cdkAutosizeMaxRows: maxRows'],
    },
  ],
})
export class WcAutosize {
  constructor() {
    const autosize = inject(CdkTextareaAutosize, { self: true });
    autosize.minRows = 3;
    autosize.maxRows = 12;
  }
}
