import { WcLabelPipe } from '../core/text';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  LucideArrowLeft,
  LucideCircleDot,
  LucideCircleX,
  LucideCloudCheck,
  LucideCloudOff,
  LucideLock,
  LucideTriangleAlert,
} from '@lucide/angular';
import { WcButton } from '../actions/button.component';
import { WcIcon } from '../core/icon.component';
import { WcIconRef, WcSaveState } from '../core/types';
import { WcSpinner } from '../feedback/spinner.component';
import { formatTime } from '../format/format';

const SAVE_META: Record<WcSaveState, { icon: WcIconRef | null; tone: 'secondary' | 'error' | 'warning' }> = {
  saved: { icon: LucideCloudCheck, tone: 'secondary' },
  saving: { icon: null, tone: 'secondary' },
  unsaved: { icon: LucideCircleDot, tone: 'secondary' },
  failed: { icon: LucideCircleX, tone: 'error' },
  offline: { icon: LucideCloudOff, tone: 'warning' },
  conflict: { icon: LucideTriangleAlert, tone: 'warning' },
};

/**
 * B9.15 Save-state indicator: always shows whether work is saved (FM-11). "Saved" appears only after
 * the server confirms. Announces only failed, offline and conflict (and the first save after a failure).
 */
@Component({
  selector: 'wc-save-state',
  imports: [WcIcon, WcSpinner, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-save-state',
    '[class]': '"wc-save-state--" + meta().tone',
    role: 'status',
    '[attr.aria-live]': 'announce() ? "polite" : "off"',
  },
  template: `
    @if (state() === 'saving') {
      <wc-spinner size="sm" [delay]="300" [hideLabel]="true" [label]="'wc.saveState.saving' | transloco" />
    } @else if (meta().icon) {
      <wc-icon [icon]="meta().icon!" size="xs" />
    }
    <span>{{ text().key | transloco: text().params }}</span>
    @if (state() === 'failed') {
      <button type="button" class="wc-save__retry" (click)="retry.emit()">{{ 'common.tryAgain' | transloco }}</button>
    }
    @if (state() === 'conflict') {
      <button type="button" class="wc-save__retry" (click)="review.emit()">{{ 'wc.saveState.review' | transloco }}</button>
    }
  `,
  styles: `
    :host { display: inline-flex; align-items: center; gap: 4px; font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    :host(.wc-save-state--error) { color: var(--color-status-error); font-weight: 600; }
    :host(.wc-save-state--warning) { color: var(--color-status-warning); font-weight: 600; }
    .wc-save__retry { padding: 0 4px; border: 0; background: none; color: var(--color-text-link); font: var(--wc-type-body-s-bold); cursor: pointer; }
  `,
})
export class WcSaveStateIndicator {
  readonly state = input.required<WcSaveState>();
  readonly savedAt = input<Date | null>(null);
  readonly now = input<Date>(new Date());
  readonly retry = output<void>();
  readonly review = output<void>();

  protected readonly meta = computed(() => SAVE_META[this.state()]);
  protected readonly announce = computed(() => ['failed', 'offline', 'conflict'].includes(this.state()));
  /** The state's text key and parameters (wc.json `wc.saveState.*`). */
  protected readonly text = computed<{ key: string; params?: Record<string, unknown> }>(() => {
    const state = this.state();
    if (state === 'saved') {
      const at = this.savedAt();
      if (!at) {
        return { key: 'wc.saveState.saved' };
      }
      return this.now().getTime() - at.getTime() < 60_000
        ? { key: 'wc.saveState.savedJustNow' }
        : { key: 'wc.saveState.savedAt', params: { time: formatTime(at) } };
    }
    return { key: `wc.saveState.${state}` };
  });
}

/**
 * B9.14 Step footer: [‹ Back] · save state ……… [Save as draft] [Continue] - sticky at the bottom of
 * the content column, respecting the safe area; on phones it sits above the shell's fixed bottom
 * navigation (RS-07, CR-F4-02). Continue stays enabled; validation runs on
 * click (BT-07). The last step's primary is its regulated verb.
 */
@Component({
  selector: 'wc-step-footer',
  imports: [WcButton, WcSaveStateIndicator, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-step-footer', role: 'group', '[attr.aria-label]': 'stepActionsLabel', '[class.is-static]': '!sticky()' },
  template: `
    @if (canGoBack()) {
      <button wcButton variant="ghost" [icon]="backIcon" (click)="back.emit()">{{ 'common.back' | transloco }}</button>
    }
    <wc-save-state class="wc-sf__state" [state]="saveState()" [savedAt]="savedAt()" (retry)="retry.emit()" />
    <span class="wc-sf__spacer"></span>
    @if (!readOnly()) {
      <button wcButton variant="tertiary" (click)="saveDraft.emit()">{{ 'wc.stepFooter.saveDraft' | transloco }}</button>
      <button wcButton variant="primary" [loading]="continuing()" [loadingLabel]="'wc.saveState.saving' | transloco" [disabledReason]="offline() ? ('wc.stepFooter.offline' | transloco) : ''" (click)="continue.emit()">
        {{ primaryLabel() || ('common.continue' | transloco) }}
      </button>
    } @else {
      <button wcButton variant="ghost" (click)="continue.emit()">{{ 'wc.stepFooter.nextStep' | transloco }}</button>
    }
  `,
  styles: `
    :host {
      position: sticky; bottom: 0; z-index: var(--wc-z-sticky);
      display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px;
      min-height: 70px; padding: 16px 20px calc(16px + env(safe-area-inset-bottom, 0px));
      border-top: 1px solid var(--color-divider); background: var(--color-container); box-shadow: var(--wc-elevation-1);
    }
    :host(.is-static) { position: static; box-shadow: none; border: 1px solid var(--color-divider); border-radius: var(--wc-radius-control); }
    .wc-sf__spacer { flex: 1 1 auto; }
    @media (max-width: 599.98px) {
      /* Phones (RS-07): the shell's bottom navigation is fixed, so the footer pins above it; the navigation carries the safe area. */
      :host { bottom: calc(var(--wc-shell-bottom-h, 0px) + env(safe-area-inset-bottom, 0px)); padding: 12px 16px; }
      :host(.is-static) { bottom: auto; }
      .wc-sf__state { order: -1; flex-basis: 100%; }
      .wc-sf__spacer { display: none; }
    }
  `,
})
export class WcStepFooter {
  /** The primary button's text; defaults to "Continue" (the last step passes its regulated verb). */
  readonly primaryLabel = input<string>('');
  /** Sticky at the bottom of the content column (default); false for inline previews. */
  readonly sticky = input<boolean>(true);
  readonly saveState = input.required<WcSaveState>();
  readonly savedAt = input<Date | null>(null);
  readonly canGoBack = input<boolean>(true);
  readonly readOnly = input<boolean>(false);
  readonly continuing = input<boolean>(false);
  readonly offline = input<boolean>(false);
  readonly back = output<void>();
  readonly saveDraft = output<void>();
  readonly continue = output<void>();
  readonly retry = output<void>();
  protected readonly backIcon = LucideArrowLeft;
  private readonly i18n = inject(TranslocoService);
  protected readonly stepActionsLabel = this.i18n.translate('wc.stepFooter.label');
}

/**
 * B9.23 Locked-section notice: why a section is unavailable and what unlocks it ("It unlocks when…"),
 * with optional progress towards the gate and the gating action. Sections are shown disabled with
 * the reason, never hidden. `inline` is the dashed box for a locked sub-part.
 */
@Component({
  selector: 'wc-locked-notice',
  imports: [WcIcon, WcButton, RouterLink, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-locked', '[class]': '"wc-locked--" + variant()' },
  template: `
    <wc-icon [icon]="lockIcon" [size]="variant() === 'section' ? 'lg' : 'sm'" class="wc-locked__icon" />
    <div class="wc-locked__text">
      <p class="wc-locked__heading" role="heading" [attr.aria-level]="variant() === 'section' ? 2 : 3">{{ 'wc.lockedNotice.heading' | transloco: { section: section() } }}</p>
      <p class="wc-locked__reason">{{ reason() }}</p>
      @if (progress(); as p) {
        <p class="wc-locked__progress">{{ 'wc.lockedNotice.progress' | transloco: { label: p.label, done: p.done, total: p.total } }}</p>
      }
      @if (whoCanUnlock()) {
        <p class="wc-locked__who">{{ whoCanUnlock() }}</p>
      }
    </div>
    @if (action(); as a) {
      @if (variant() === 'section') {
        <a wcButton variant="primary" [routerLink]="a.route">{{ a.label | wcLabel }}</a>
      } @else {
        <a class="wc-locked__link" [routerLink]="a.route">{{ a.label | wcLabel }}</a>
      }
    }
  `,
  styles: `
    :host(.wc-locked--section) {
      display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 40px 16px; text-align: center;
    }
    :host(.wc-locked--inline) {
      display: flex; align-items: center; flex-wrap: wrap; gap: 12px; padding: 16px;
      border: 1px dashed var(--color-slate-300); border-radius: var(--wc-radius-control);
    }
    .wc-locked__icon { color: var(--color-slate-600); }
    .wc-locked__text { display: flex; flex-direction: column; gap: 4px; max-width: 480px; flex: 1 1 auto; }
    .wc-locked__heading { font: var(--wc-type-sh2); color: var(--color-heading); }
    :host(.wc-locked--section) .wc-locked__heading { font: var(--wc-type-h3); }
    :host(.wc-locked--inline) .wc-locked__heading { font: var(--wc-type-body-m-bold); }
    .wc-locked__reason { color: var(--color-body-m); }
    .wc-locked__progress, .wc-locked__who { font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    .wc-locked__link { color: var(--color-text-link); font-weight: 700; }
  `,
})
export class WcLockedNotice {
  readonly section = input.required<string>();
  /** Always begins "It unlocks when…". */
  readonly reason = input.required<string>();
  readonly progress = input<{ done: number; total: number; label: string } | null>(null);
  readonly action = input<{ label: string; route: string } | null>(null);
  readonly whoCanUnlock = input<string>('');
  readonly variant = input<'section' | 'inline'>('section');
  protected readonly lockIcon = LucideLock;
}
