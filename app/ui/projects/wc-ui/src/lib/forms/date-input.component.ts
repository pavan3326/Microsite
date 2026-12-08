import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { ChangeDetectionStrategy, Component, computed, forwardRef, input, signal, viewChild, inject } from '@angular/core';
import { MatCalendar } from '@angular/material/datepicker';
import { LucideCalendar } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { formatDate } from '../format/format';
import { WcFieldControl } from './field-control';
import { WC_INPUT_ATTRS, WcParseResult, WcTextControlBase } from './text-control-base';
import { formatWcDateInput, parseWcDate, provideWcDateAdapter } from './market-date';

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * B9.26 Date input. Typed entry, day first (UK and India), is fully usable without the calendar; on blur it
 * normalises to `29/09/2026`. The calendar (mat-calendar in a CDK overlay, the market's date adapter) opens from
 * the trailing Aurum calendar button. Value is a local Date (no time).
 */
@Component({
  selector: 'wc-date-input',
  imports: [WcIcon, MatCalendar, CdkConnectedOverlay, CdkOverlayOrigin, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: WcFieldControl, useExisting: forwardRef(() => WcDateInput) }, provideWcDateAdapter()],
  template: `
    <input ${WC_INPUT_ATTRS} class="wc-input wc-input--numeric" inputmode="numeric" autocomplete="off" />
    <button
      type="button"
      class="wc-date__toggle"
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      [disabled]="disabled() || readonly()"
      [attr.aria-label]="toggleLabel()"
      [attr.aria-expanded]="open()"
      (click)="open.set(!open())"
    >
      <wc-icon [icon]="calendarIcon" size="xs" />
    </button>
    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin"
      [cdkConnectedOverlayOpen]="open()"
      [cdkConnectedOverlayPositions]="positions"
      [cdkConnectedOverlayHasBackdrop]="true"
      cdkConnectedOverlayBackdropClass="cdk-overlay-transparent-backdrop"
      (backdropClick)="open.set(false)"
      (detach)="open.set(false)"
      (overlayKeydown)="$event.key === 'Escape' && open.set(false)"
      (attach)="focusCalendar()"
    >
      <div class="wc-date__panel" role="dialog" [attr.aria-label]="'wc.dateInput.chooseDate' | transloco">
        <mat-calendar #cal
          [selected]="value()"
          [startAt]="value() ?? today"
          [minDate]="minDate()"
          [maxDate]="maxDate()"
          [dateFilter]="dateFilter()"
          (selectedChange)="pick($event)"
        />
      </div>
    </ng-template>
  `,
  styles: `
    :host { display: flex; align-items: center; gap: var(--wc-space-2); flex: 1 1 auto; min-width: 0; }
    .wc-date__toggle {
      display: inline-grid; place-items: center; flex: none; width: 28px; height: 28px; padding: 0;
      border: 0; border-radius: var(--wc-radius-inner); background: none; color: var(--color-icon-action); cursor: pointer;
    }
    .wc-date__toggle:hover { background: var(--color-aurum-50); }
    .wc-date__toggle:disabled { color: var(--color-icon-disabled); cursor: not-allowed; }
    .wc-date__panel {
      width: 296px; border: 1px solid var(--color-divider); border-radius: var(--wc-radius-card);
      background: var(--color-container); box-shadow: var(--wc-elevation-2);
    }
  `,
})
export class WcDateInput extends WcTextControlBase<Date> {
  override readonly validateOnBlur = true;
  readonly min = input<Date | null>(null);
  readonly max = input<Date | null>(null);
  readonly pastOnly = input<boolean>(false);
  readonly futureOnly = input<boolean>(false);
  readonly dateFilter = input<(d: Date | null) => boolean>(() => true);

  protected readonly open = signal(false);
  protected readonly calendarIcon = LucideCalendar;
  private readonly i18n = inject(TranslocoService);
  /** "Choose date of birth", or "Choose date" without a label. */
  protected readonly toggleLabel = computed(() => {
    const label = this.fieldState().label;
    return label ? this.i18n.translate('wc.dateInput.choose', { field: label.toLowerCase() }) : this.i18n.translate('wc.dateInput.chooseDate');
  });
  protected readonly today = startOfDay(new Date());
  protected readonly positions: ConnectedPosition[] = [
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 8 },
    { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -8 },
  ];
  protected readonly minDate = computed(() => this.min() ?? (this.futureOnly() ? this.today : null));
  protected readonly maxDate = computed(() => this.max() ?? (this.pastOnly() ? this.today : null));
  private readonly calendar = viewChild<MatCalendar<Date>>('cal');

  protected parse(text: string): WcParseResult<Date> {
    const r = parseWcDate(text, { pastOnly: this.pastOnly() });
    if (r.invalid) {
      return { value: null, error: { wcDate: true } };
    }
    const d = r.date;
    if (d && this.pastOnly() && d >= this.today) {
      return { value: d, error: { wcDatePast: true } };
    }
    if (d && this.futureOnly() && d <= this.today) {
      return { value: d, error: { wcDateFuture: true } };
    }
    const min = this.min();
    const max = this.max();
    if (d && min && d < startOfDay(min)) {
      return { value: d, error: { wcDateMin: { min: formatDate(min) } } };
    }
    if (d && max && d > startOfDay(max)) {
      return { value: d, error: { wcDateMax: { max: formatDate(max) } } };
    }
    return { value: d, error: null };
  }

  protected display(value: Date | null): string {
    return formatWcDateInput(value);
  }

  protected pick(d: Date | null): void {
    this.commit(d);
    this.open.set(false);
    this.focus();
  }

  protected focusCalendar(): void {
    setTimeout(() => this.calendar()?.focusActiveCell());
  }
}
