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
import { DateRange, MatCalendar } from '@angular/material/datepicker';
import { LucideCalendarRange, LucideChevronDown } from '@lucide/angular';
import { wcUniqueId } from '../core/id';
import { WcIcon } from '../core/icon.component';
import { formatDate, WcTranslate } from '../format/format';
import { WC_EMPTY_FIELD_STATE, WcFieldControl, WcFieldState } from './field-control';
import { WcDateRange, WcRangePreset, wcDefaultPresets } from './date-range';
import { WC_MARKET } from '../format/market';
import { WcLabelPipe, isWcTextKey } from '../core/text';
import { formatWcDateInput, parseWcDate, provideWcDateAdapter } from './market-date';

/**
 * B9.27 Date range with presets. Trigger shows the preset name ("This tax year", India "This financial
 * year") or the range ("6 Apr 2026 to 5 Apr 2027"); the panel has the market's presets (listbox), a range calendar and typed
 * From / To fields, with Apply / Cancel. Ranges are written with "to" (16.2).
 */
@Component({
  selector: 'wc-date-range-input',
  imports: [WcIcon, MatCalendar, CdkConnectedOverlay, CdkOverlayOrigin, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: WcFieldControl, useExisting: forwardRef(() => WcDateRangeInput) }, provideWcDateAdapter()],
  templateUrl: './date-range-input.component.html',
  styleUrl: './date-range-input.component.scss',
})
export class WcDateRangeInput extends WcFieldControl implements ControlValueAccessor {
  /** Defaults to the market's presets (D-003: financial-year presets follow the market). */
  readonly presets = input<WcRangePreset[]>(wcDefaultPresets(inject(WC_MARKET)));
  readonly min = input<Date | null>(null);
  readonly max = input<Date | null>(null);
  /** Trigger text when no range is set; defaults to the library's "Any date". */
  readonly placeholder = input<string>('');
  readonly value = model<WcDateRange>({ start: null, end: null });

  readonly controlId = wcUniqueId('wc-range');
  readonly fieldState = signal<WcFieldState>(WC_EMPTY_FIELD_STATE);
  readonly ngControl = inject(NgControl, { self: true, optional: true });
  private readonly cvaDisabled = signal(false);
  readonly disabled = this.cvaDisabled.asReadonly();
  readonly readonly = signal(false).asReadonly();
  readonly focused = signal(false);
  readonly empty = computed(() => !this.value().start && !this.value().end);

  protected readonly open = signal(false);
  protected readonly draft = signal<WcDateRange>({ start: null, end: null });
  protected readonly fromText = signal('');
  protected readonly toText = signal('');
  protected readonly icons = { range: LucideCalendarRange, chevron: LucideChevronDown };
  protected readonly positions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 8 },
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 8 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -8 },
  ];
  protected readonly today = new Date();

  private readonly i18n = inject(TranslocoService);
  protected readonly label = computed(() =>
    describeRange(this.value(), this.presets(), this.placeholder() || this.i18n.translate('wc.dateRange.any'), (k, p) =>
      this.i18n.translate(k, p),
    ),
  );
  protected readonly triggerLabel = computed(() => {
    const field = this.fieldState().label;
    return field ? this.i18n.translate('wc.dateRange.triggerAria', { field, value: this.label() }) : this.label();
  });
  protected readonly panelLabel = computed(() => {
    const field = this.fieldState().label;
    return field ? this.i18n.translate('wc.dateRange.choose', { field }) : this.i18n.translate('wc.dateRange.chooseRange');
  });
  protected readonly calendarRange = computed(() => new DateRange<Date>(this.draft().start, this.draft().end));
  protected readonly draftError = computed(() => {
    const r = this.draft();
    if (r.start && r.end && r.end < r.start) {
      return this.i18n.translate('wc.errors.wcDateRange');
    }
    if (this.fromText() && parseWcDate(this.fromText()).invalid) {
      return this.i18n.translate('wc.dateRange.invalidStart');
    }
    if (this.toText() && parseWcDate(this.toText()).invalid) {
      return this.i18n.translate('wc.dateRange.invalidEnd');
    }
    return '';
  });

  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly calendar = viewChild<MatCalendar<Date>>('cal');
  private onChange: (v: WcDateRange) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  constructor() {
    super();
    if (this.ngControl) {
      this.ngControl.valueAccessor = this;
    }
  }

  writeValue(v: WcDateRange | null): void {
    this.value.set(v ?? { start: null, end: null });
  }
  registerOnChange(fn: (v: WcDateRange) => void): void {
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

  protected toggle(): void {
    if (!this.open()) {
      this.setDraft({ ...this.value() });
    }
    this.open.update((o) => !o);
  }

  protected setDraft(r: WcDateRange): void {
    this.draft.set(r);
    this.fromText.set(formatWcDateInput(r.start));
    this.toText.set(formatWcDateInput(r.end));
  }

  protected choosePreset(p: WcRangePreset): void {
    const r = p.range(this.today);
    this.setDraft({ ...r, preset: p.id });
    const cal = this.calendar();
    if (cal) {
      cal.activeDate = r.start;
    }
  }

  protected pickDay(day: Date | null): void {
    if (!day) {
      return;
    }
    const r = this.draft();
    if (!r.start || r.end || day < r.start) {
      this.setDraft({ start: day, end: null });
    } else {
      this.setDraft({ start: r.start, end: day });
    }
  }

  protected typed(which: 'start' | 'end', text: string): void {
    if (which === 'start') {
      this.fromText.set(text);
    } else {
      this.toText.set(text);
    }
    const p = parseWcDate(text);
    if (!p.invalid) {
      this.draft.update((r) => ({ ...r, [which]: p.date, preset: undefined }));
    }
  }

  protected apply(): void {
    if (this.draftError()) {
      return;
    }
    const r = this.draft();
    this.value.set(r);
    this.onChange(r);
    this.close();
  }

  protected close(): void {
    this.open.set(false);
    this.onTouched();
    this.trigger().nativeElement.focus();
  }

  protected isPreset(p: WcRangePreset): boolean {
    return this.draft().preset === p.id;
  }
}

/** Trigger text: the preset name, "6 Apr 2026 to 5 Apr 2027", "From 1 Sep 2026" or the placeholder. */
export function describeRange(v: WcDateRange, presets: WcRangePreset[], placeholder: string, t: WcTranslate): string {
  if (v.preset) {
    const p = presets.find((x) => x.id === v.preset);
    if (p) {
      return isWcTextKey(p.label) ? t(p.label) : p.label;
    }
  }
  if (v.start && v.end) {
    return t('wc.dateRange.between', { start: formatDate(v.start), end: formatDate(v.end) });
  }
  if (v.start) {
    return t('wc.dateRange.fromDate', { date: formatDate(v.start) });
  }
  if (v.end) {
    return t('wc.dateRange.upTo', { date: formatDate(v.end) });
  }
  return placeholder;
}
