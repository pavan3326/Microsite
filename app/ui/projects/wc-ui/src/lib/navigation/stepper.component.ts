import { WcLabelPipe } from '../core/text';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  viewChild,
  viewChildren,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { LucideCheck, LucideChevronDown, LucideClock, LucideLock } from '@lucide/angular';
import { WcBreakpoints } from '../core/breakpoints';
import { WcIcon } from '../core/icon.component';
import { WcPopover } from '../overlays/popover.directive';

export type WcStepState = 'complete' | 'current' | 'available' | 'locked' | 'error' | 'submitted';

export interface WcStep {
  id: string;
  label: string;
  state: WcStepState;
  route?: string;
  subLabel?: string;
  lockedReason?: string;
  errorCount?: number;
}


/**
 * B9.13 Stepper (Symphony node states): complete = Success 500 fill with a check; current = Aurum 200
 * fill with a Slate 300 ring; available = white with an Aurum 200 ring; locked = Slate 25 with a lock
 * and the reason as sub-label; error = 2 px Error 600 ring; submitted = Info 100 with a clock.
 * Vertical (onboarding, 280 px) or horizontal (meetings). Below 1024 px it becomes the compact bar
 * "Step 6 of 12 · AML / KYC" that opens the full list in a sheet (RS-09). Each step is a link when it
 * has a route (deep-linkable, Back works) or emits `stepSelect`.
 */
@Component({
  selector: 'wc-stepper',
  imports: [WcIcon, RouterLink, WcPopover, NgTemplateOutlet, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-stepper',
    '[class]': '"wc-stepper--" + (compact() ? "compact" : orientation())',
  },
  templateUrl: './stepper.component.html',
  styleUrl: './stepper.component.scss',
})
export class WcStepper {
  readonly steps = input.required<WcStep[]>();
  readonly orientation = input<'vertical' | 'horizontal'>('vertical');
  /** The steps' accessible name; defaults to the library's "Steps". */
  readonly label = input<string>('');
  /** Force the compact bar regardless of width (e.g. inside a narrow column). */
  readonly forceCompact = input<boolean>(false);
  readonly stepSelect = output<WcStep>();

  private readonly bp = inject(WcBreakpoints);
  private readonly i18n = inject(TranslocoService);
  protected readonly navLabel = computed(() => this.label() || this.i18n.translate('wc.stepper.label'));
  protected readonly compact = computed(() => this.forceCompact() || this.bp.belowMd());
  protected readonly icons = { check: LucideCheck, lock: LucideLock, clock: LucideClock, chevron: LucideChevronDown };
  protected readonly currentIndex = computed(() => Math.max(0, this.steps().findIndex((s) => s.state === 'current')));
  protected readonly currentStep = computed(() => this.steps()[this.currentIndex()]);
  protected readonly completeCount = computed(() => this.steps().filter((s) => s.state === 'complete').length);
  private readonly items = viewChildren<ElementRef<HTMLElement>>('stepEl');
  private readonly sheet = viewChild(WcPopover);

  protected stateText(s: WcStep, i: number): string {
    const params = { n: i + 1, step: s.label, state: this.i18n.translate(`wc.stepper.state.${s.state}`), reason: s.lockedReason ?? '' };
    return this.i18n.translate(s.lockedReason ? 'wc.stepper.stepAriaReason' : 'wc.stepper.stepAria', params);
  }

  protected sub(s: WcStep): string {
    if (s.state === 'locked') {
      return s.lockedReason ?? s.subLabel ?? '';
    }
    if (s.state === 'error' && s.errorCount) {
      return this.i18n.translate(s.errorCount === 1 ? 'wc.stepper.errors.one' : 'wc.stepper.errors.other', { count: s.errorCount });
    }
    return s.subLabel ?? '';
  }

  protected activate(s: WcStep): void {
    if (s.state !== 'locked') {
      this.stepSelect.emit(s);
      this.sheet()?.close(false);
    }
  }

  protected onKey(e: KeyboardEvent, i: number): void {
    const vertical = this.orientation() === 'vertical' || this.compact();
    const nextKey = vertical ? 'ArrowDown' : 'ArrowRight';
    const prevKey = vertical ? 'ArrowUp' : 'ArrowLeft';
    let t = -1;
    if (e.key === nextKey) {
      t = Math.min(this.steps().length - 1, i + 1);
    } else if (e.key === prevKey) {
      t = Math.max(0, i - 1);
    } else if (e.key === 'Home') {
      t = 0;
    } else if (e.key === 'End') {
      t = this.steps().length - 1;
    }
    if (t >= 0) {
      e.preventDefault();
      this.items()[t]?.nativeElement.focus();
    }
  }
}
