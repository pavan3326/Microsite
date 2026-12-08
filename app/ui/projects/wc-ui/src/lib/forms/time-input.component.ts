import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { ChangeDetectionStrategy, Component, ElementRef, computed, forwardRef, inject, input, signal, viewChild } from '@angular/core';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LucideClock } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { wcUniqueId } from '../core/id';
import { WcFieldControl } from './field-control';
import { WC_INPUT_ATTRS, WcParseResult, WcTextControlBase } from './text-control-base';

/** Minutes since midnight for a stored `HH:mm`, or null. */
export function wcTimeToMinutes(value: string | null | undefined): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** The stored form, `HH:mm` (24-hour), for minutes since midnight. */
export function wcMinutesToTime(minutes: number): string {
  const t = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

/** The display form (16.2, 03 B4.14): 12-hour, lower case, no space, minutes kept for editing — `9:00am`, `5:30pm`. */
export function wcTimeDisplay(value: string | null): string {
  const mins = wcTimeToMinutes(value);
  if (mins === null) return '';
  const h = Math.floor(mins / 60);
  const m = String(mins % 60).padStart(2, '0');
  return `${h % 12 === 0 ? 12 : h % 12}:${m}${h < 12 ? 'am' : 'pm'}`;
}

/**
 * Reads a typed time: `17:30`, `1730`, `9`, `9.30`, `5:30pm`, `5pm`, `5:30 PM`, `midday`, `noon`,
 * `midnight`. Returns the stored `HH:mm`, or null when the text is not a time.
 */
export function wcParseTime(text: string): string | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, '');
  if (t === 'midday' || t === 'noon') return '12:00';
  if (t === 'midnight') return '00:00';
  const m = /^(\d{1,2})(?:[:.]?(\d{2}))?(am|pm|a|p)?$/.exec(t);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] === undefined ? 0 : Number(m[2]);
  const suffix = m[3]?.charAt(0);
  if (min > 59) return null;
  if (suffix) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (suffix === 'p' ? 12 : 0);
  } else if (h > 23) {
    return null;
  }
  return wcMinutesToTime(h * 60 + min);
}

/** `15` or `'15m'` / `'1h'` as minutes (03 B4.14 `interval`). */
function intervalMinutes(v: number | string): number {
  if (typeof v === 'number') return v > 0 ? v : 15;
  const m = /^(\d+)\s*(m|h)?$/.exec(v.trim());
  if (!m) return 15;
  const n = Number(m[1]) * (m[2] === 'h' ? 60 : 1);
  return n > 0 ? n : 15;
}

/**
 * B4.14 Time input. Typed entry always works ("5:30pm" or "17:30"); the value is the stored `HH:mm`
 * (24-hour, local London time — the owner joins it to the date). Arrow Up / Down step by `interval`
 * (snapping to the interval), Page Up / Down by an hour, within `min` / `max`; the field is a
 * spinbutton (WAI-ARIA) with the time as its value text. The trailing clock button opens a list of
 * slots at the interval (a listbox: arrows, Home / End, Enter to choose, Escape to close). Outside
 * `min` / `max` is an error stating the limit.
 */
@Component({
  selector: 'wc-time-input',
  imports: [WcIcon, CdkConnectedOverlay, CdkOverlayOrigin, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: WcFieldControl, useExisting: forwardRef(() => WcTimeInput) }],
  template: `
    <input ${WC_INPUT_ATTRS} class="wc-input wc-input--numeric wc-time__input"
      role="spinbutton"
      inputmode="text"
      autocomplete="off"
      [attr.aria-valuenow]="valueNow()"
      [attr.aria-valuetext]="valueText() || null"
      [attr.aria-valuemin]="min() ? lo() : null"
      [attr.aria-valuemax]="max() ? hi() : null"
      (keydown)="onKeydown($event)"
    />
    <button
      type="button"
      class="wc-time__toggle"
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      [disabled]="disabled() || readonly()"
      [attr.aria-label]="toggleLabel()"
      aria-haspopup="listbox"
      [attr.aria-expanded]="open()"
      [attr.aria-controls]="open() ? listId : null"
      (click)="open() ? close() : openList()"
    >
      <wc-icon [icon]="clockIcon" size="xs" />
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
      (attach)="focusList()"
    >
      <ul #list class="wc-time__list"
        role="listbox"
        tabindex="0"
        [id]="listId"
        [attr.aria-label]="'wc.timeInput.slots' | transloco"
        [attr.aria-activedescendant]="listId + '-' + active()"
        (keydown)="onListKeydown($event)"
      >
        @for (s of slots(); track s.value; let i = $index) {
          <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events, @angular-eslint/template/interactive-supports-focus -- listbox pattern: the list holds focus and keys (aria-activedescendant); the option click is pointer only -->
          <li
            class="wc-time__option"
            role="option"
            [id]="listId + '-' + i"
            [class.is-active]="i === active()"
            [attr.aria-selected]="s.value === value()"
            (click)="pick(s.value)"
            (mouseenter)="active.set(i)"
          >{{ s.label }}</li>
        }
      </ul>
    </ng-template>
  `,
  styles: `
    :host { display: flex; align-items: center; gap: var(--wc-space-2); flex: 1 1 auto; min-width: 0; }
    .wc-time__toggle {
      display: inline-grid; place-items: center; flex: none; width: 28px; height: 28px; padding: 0;
      border: 0; border-radius: var(--wc-radius-inner); background: none; color: var(--color-icon-action); cursor: pointer;
    }
    .wc-time__toggle:hover { background: var(--color-aurum-50); }
    .wc-time__toggle:disabled { color: var(--color-icon-disabled); cursor: not-allowed; }
    .wc-time__list {
      min-width: 140px; max-height: 280px; overflow-y: auto; margin: 0; padding: var(--wc-space-1) 0; list-style: none;
      border: 1px solid var(--color-divider); border-radius: var(--wc-radius-control);
      background: var(--color-container); box-shadow: var(--wc-elevation-2);
    }
    .wc-time__option {
      display: flex; align-items: center; min-height: 36px; padding: 0 var(--wc-space-4);
      font: var(--wc-type-body-m); color: var(--color-body-m); cursor: pointer; font-variant-numeric: tabular-nums;
    }
    .wc-time__option.is-active { background: var(--color-aurum-50); }
    .wc-time__option[aria-selected='true'] { font-weight: 700; color: var(--color-heading); }
    @media (pointer: coarse) {
      .wc-time__toggle { width: var(--wc-target-min); height: var(--wc-target-min); }
      .wc-time__option { min-height: var(--wc-target-min); }
    }
  `,
})
export class WcTimeInput extends WcTextControlBase<string> {
  override readonly validateOnBlur = true;
  /** Step and list interval: minutes, or `'15m'` / `'1h'`. */
  readonly interval = input<number | string>(15);
  /** Earliest allowed time, `HH:mm`. */
  readonly min = input<string | null>(null);
  /** Latest allowed time, `HH:mm`. */
  readonly max = input<string | null>(null);

  protected readonly clockIcon = LucideClock;
  protected readonly open = signal(false);
  protected readonly active = signal(0);
  protected readonly listId = wcUniqueId('wc-time-list');
  private readonly i18n = inject(TranslocoService);
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');
  protected readonly positions: ConnectedPosition[] = [
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 8 },
    { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -8 },
  ];

  private readonly step = computed(() => intervalMinutes(this.interval()));
  private readonly lo = computed(() => wcTimeToMinutes(this.min()) ?? 0);
  private readonly hi = computed(() => wcTimeToMinutes(this.max()) ?? 1439);

  /** The slots offered by the list: every interval from `min` to `max`. */
  protected readonly slots = computed(() => {
    const out: { value: string; label: string }[] = [];
    for (let t = this.lo(); t <= this.hi(); t += this.step()) out.push({ value: wcMinutesToTime(t), label: wcTimeDisplay(wcMinutesToTime(t)) });
    return out;
  });

  protected readonly valueNow = computed(() => wcTimeToMinutes(this.value()));
  protected readonly valueText = computed(() => wcTimeDisplay(this.value()));
  /** "Choose start time", or "Choose time" without a label. */
  protected readonly toggleLabel = computed(() => {
    const label = this.fieldState().label;
    return label ? this.i18n.translate('wc.timeInput.choose', { field: label.toLowerCase() }) : this.i18n.translate('wc.timeInput.chooseTime');
  });

  protected parse(text: string): WcParseResult<string> {
    if (text.trim() === '') return { value: null, error: null };
    const v = wcParseTime(text);
    if (v === null) return { value: null, error: { wcTime: true } };
    const mins = wcTimeToMinutes(v)!;
    if (this.min() && mins < this.lo()) return { value: v, error: { wcTimeMin: { min: wcTimeDisplay(this.min()) } } };
    if (this.max() && mins > this.hi()) return { value: v, error: { wcTimeMax: { max: wcTimeDisplay(this.max()) } } };
    return { value: v, error: null };
  }

  protected display(value: string | null): string {
    return wcTimeDisplay(value);
  }

  /** Arrow Up / Down step by the interval (snapping to it); Page Up / Down by an hour; clamped to min / max. */
  protected onKeydown(e: KeyboardEvent): void {
    if (this.disabled() || this.readonly()) return;
    if (e.altKey && e.key === 'ArrowDown') {
      e.preventDefault();
      this.openList();
      return;
    }
    const step = this.step();
    const delta = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : e.key === 'PageUp' ? 60 : e.key === 'PageDown' ? -60 : 0;
    if (!delta) return;
    e.preventDefault();
    const current = wcParseTime(this.text()) !== null ? wcTimeToMinutes(wcParseTime(this.text()))! : this.valueNow();
    let next: number;
    if (current === null) {
      next = this.min() ? this.lo() : 9 * 60;
    } else if (Math.abs(delta) === step && current % step !== 0) {
      next = delta > 0 ? Math.ceil(current / step) * step : Math.floor(current / step) * step;
    } else {
      next = current + delta;
    }
    this.commit(wcMinutesToTime(Math.min(this.hi(), Math.max(this.lo(), next))));
  }

  protected openList(): void {
    const slots = this.slots();
    const now = this.valueNow();
    const i = now === null ? 0 : slots.findIndex((s) => wcTimeToMinutes(s.value)! >= now);
    this.active.set(i < 0 ? slots.length - 1 : i);
    this.open.set(true);
  }

  protected focusList(): void {
    setTimeout(() => {
      const el = this.list()?.nativeElement;
      el?.focus();
      this.scrollActive();
    });
  }

  protected onListKeydown(e: KeyboardEvent): void {
    const last = this.slots().length - 1;
    const moves: Record<string, number> = { ArrowDown: this.active() + 1, ArrowUp: this.active() - 1, Home: 0, End: last, PageDown: this.active() + 4, PageUp: this.active() - 4 };
    if (e.key in moves) {
      e.preventDefault();
      this.active.set(Math.min(last, Math.max(0, moves[e.key])));
      this.scrollActive();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const s = this.slots()[this.active()];
      if (s) this.pick(s.value);
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') e.preventDefault();
      this.close();
    }
  }

  protected pick(value: string): void {
    this.commit(value);
    this.close();
  }

  protected close(): void {
    this.open.set(false);
    this.focus();
  }

  private scrollActive(): void {
    this.list()?.nativeElement.querySelector<HTMLElement>(`#${this.listId}-${this.active()}`)?.scrollIntoView?.({ block: 'nearest' });
  }
}
