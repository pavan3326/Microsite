import { WcLabelPipe } from '../core/text';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ComponentType } from '@angular/cdk/portal';
import {
  ChangeDetectionStrategy,
  Component,
  Injectable,
  computed,
  inject,
  input,
  signal,
  Injector,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogActions,
  MatDialogConfig,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { LucideCheck, LucideInfo, LucideTriangleAlert, LucideX } from '@lucide/angular';
import { firstValueFrom } from 'rxjs';
import { WcButton } from '../actions/button.component';
import { WcBreakpoints } from '../core/breakpoints';
import { WcIcon } from '../core/icon.component';

/** 4-Dec-2026: `large` (up to 1280 px, nearly full height) for content opened large to read, such as an expanded dashboard tile. */
export type WcDialogSize = 'small' | 'medium' | 'wide' | 'large';

const WIDTH: Record<WcDialogSize, string> = { small: '400px', medium: '560px', wide: '880px', large: 'min(1280px, calc(100vw - 48px))' };

export interface WcDialogOpenOptions<D> {
  data?: D;
  size?: WcDialogSize;
  /** Returns true when the dialog holds unsaved input: Esc and Close then ask "Discard your changes?". */
  dirtyCheck?: () => boolean;
  /** Surface name for the discard prompt ("Add asset"). */
  surfaceName?: string;
  role?: 'dialog' | 'alertdialog';
  autoFocus?: string;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
}

export type WcConfirmTone = 'danger' | 'warning' | 'info';

export interface WcConfirmOptions {
  tone?: WcConfirmTone;
  /** "{Verb} {object name}?" (DA-02). */
  title: string;
  /** Consequence, scope, what is kept; "This cannot be undone." when irreversible (DA-03). */
  body: string;
  /** "{Verb} {object}" (DA-04) - never OK/Yes. */
  confirmLabel: string;
  cancelLabel?: string;
  /** Typed confirmation (DA-07): the value to type, e.g. a report reference or a count. */
  typedValue?: string;
  /** "Type the report reference to continue". */
  typedReason?: string;
}

/**
 * B8.1 Dialog service. Sizes 400 / 560 / 880; full screen on phones (RS-06). Never stacked (SF-05).
 * Dialogs holding input use disableClose; Esc and the close button run the discard guard.
 */
@Injectable({ providedIn: 'root' })
export class WcDialog {
  private readonly dialog = inject(MatDialog);
  private readonly bp = inject(WcBreakpoints);
  // Resolved on use, so injecting WcDialog never requires the text service.
  private readonly injector = inject(Injector);

  open<C, D = unknown, R = unknown>(component: ComponentType<C>, options: WcDialogOpenOptions<D> = {}): MatDialogRef<C, R> {
    const full = this.bp.isXs();
    const config: MatDialogConfig<D> = {
      data: options.data,
      width: full ? '100vw' : WIDTH[options.size ?? 'medium'],
      maxWidth: full ? '100vw' : 'calc(100vw - 32px)',
      height: full ? '100%' : options.size === 'large' ? 'calc(100vh - 64px)' : undefined,
      maxHeight: full ? '100%' : options.size === 'large' ? 'calc(100vh - 64px)' : 'calc(100vh - 96px)',
      panelClass: ['wc-dialog-pane', full ? 'wc-dialog-pane--full' : `wc-dialog-pane--${options.size ?? 'medium'}`],
      backdropClass: 'wc-overlay-backdrop',
      role: options.role ?? 'dialog',
      autoFocus: options.autoFocus ?? 'first-tabbable',
      restoreFocus: true,
      ariaLabelledBy: options.ariaLabelledBy,
      ariaDescribedBy: options.ariaDescribedBy,
      disableClose: true,
    };
    const ref = this.dialog.open<C, D, R>(component, config);
    const guardedClose = async () => {
      if (options.dirtyCheck?.()) {
        const discard = await this.confirmDiscard(options.surfaceName);
        if (!discard) {
          return;
        }
      }
      ref.close();
    };
    ref.keydownEvents().subscribe((e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void guardedClose();
      }
    });
    (ref as MatDialogRef<C, R> & { wcGuardedClose?: () => Promise<void> }).wcGuardedClose = guardedClose;
    return ref;
  }

  /** B8.2 Confirmation dialog. Focus starts on Cancel; Enter never confirms by default (DA-05). */
  confirm(options: WcConfirmOptions): Promise<boolean> {
    const ref = this.open<WcConfirmDialog, WcConfirmOptions, boolean>(WcConfirmDialog, {
      data: options,
      size: 'small',
      role: 'alertdialog',
      autoFocus: '.wc-confirm__cancel',
      ariaLabelledBy: 'wc-confirm-title',
      ariaDescribedBy: 'wc-confirm-text',
    });
    return firstValueFrom(ref.afterClosed()).then((r) => r === true);
  }

  /** B8.3 discard template: "Discard your changes?" [Keep editing] [Discard changes]. `surfaceName` defaults to "this form". */
  confirmDiscard(surfaceName = '', changedFields?: number): Promise<boolean> {
    const i18n = this.injector.get(TranslocoService);
    const t = (key: string, params?: Record<string, unknown>) => i18n.translate(key, params);
    const surface = surfaceName || t('wc.discard.thisForm');
    const key = !changedFields ? 'wc.discard.bodyUnsaved' : changedFields === 1 ? 'wc.discard.bodyChanged.one' : 'wc.discard.bodyChanged.other';
    return this.confirm({
      tone: 'warning',
      title: t('wc.discard.title'),
      body: t(key, { count: changedFields ?? 0, surface }),
      confirmLabel: t('wc.discard.confirm'),
      cancelLabel: t('common.keepEditing'),
    });
  }
}

/**
 * B8.1 Dialog shell: `<wc-dialog title="Book meeting">body<ng-container wcDialogFooter>…</ng-container></wc-dialog>`.
 * Header (title H3 22/30, optional subtitle, close), scrolling body, footer action bar
 * ([Tertiary] … [Cancel] [Primary]).
 */
@Component({
  selector: 'wc-dialog',
  imports: [MatDialogTitle, MatDialogContent, MatDialogActions, WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-dialog' },
  template: `
    <header class="wc-dialog__header">
      <div class="wc-dialog__titles">
        <h2 mat-dialog-title class="wc-dialog__title">{{ title() | wcLabel }}</h2>
        @if (subtitle()) {
          <p class="wc-dialog__subtitle">{{ subtitle() | wcLabel }}</p>
        }
      </div>
      @if (closable()) {
        <button type="button" class="wc-dialog__close" [attr.aria-label]="'common.close' | transloco" (click)="close()">
          <wc-icon [icon]="closeIcon" size="sm" />
        </button>
      }
    </header>
    <mat-dialog-content class="wc-dialog__body"><ng-content /></mat-dialog-content>
    <mat-dialog-actions class="wc-dialog__footer"><ng-content select="[wcDialogFooter]" /></mat-dialog-actions>
  `,
  styles: `
    :host { display: flex; flex-direction: column; max-height: inherit; height: 100%; }
    .wc-dialog__header { display: flex; align-items: flex-start; gap: var(--wc-space-3); padding: 24px 16px 16px 24px; }
    .wc-dialog__titles { flex: 1 1 auto; min-width: 0; }
    .wc-dialog__title { margin: 0; padding: 0; font: var(--wc-type-h3); color: var(--color-heading); }
    .wc-dialog__title::before { display: none; }
    .wc-dialog__subtitle { margin-top: 2px; color: var(--wc-color-text-secondary); }
    .wc-dialog__close {
      display: inline-grid; place-items: center; flex: none; width: max(32px, var(--wc-target-min)); height: max(32px, var(--wc-target-min));
      padding: 0; border: 0; border-radius: var(--wc-radius-control); background: none; color: var(--color-icon-default); cursor: pointer;
    }
    .wc-dialog__close:hover { background: var(--color-aurum-50); }
    .wc-dialog__body { flex: 1 1 auto; padding: 0 24px 24px; color: var(--color-body-m); }
    .wc-dialog__footer {
      display: flex; justify-content: flex-end; flex-wrap: wrap; gap: var(--wc-space-3);
      min-height: 0; padding: 16px 24px calc(16px + env(safe-area-inset-bottom, 0px)); border-top: 1px solid var(--color-divider);
    }
    .wc-dialog__footer:not(:has(*)) { display: none; }
  `,
})
export class WcDialogShell {
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  readonly closable = input<boolean>(true);

  private readonly ref = inject(MatDialogRef, { optional: true });
  protected readonly closeIcon = LucideX;

  close(): void {
    const guarded = (this.ref as unknown as { wcGuardedClose?: () => Promise<void> } | null)?.wcGuardedClose;
    if (guarded) {
      void guarded();
    } else {
      this.ref?.close();
    }
  }
}

/** B8.2 Confirmation dialog content (opened through WcDialog.confirm). */
@Component({
  selector: 'wc-confirm-dialog',
  imports: [WcButton, WcIcon, FormsModule, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-confirm', '[class]': '"wc-confirm--" + (data.tone ?? "danger")' },
  template: `
    <div class="wc-confirm__body">
      <span class="wc-confirm__badge" aria-hidden="true"><wc-icon [icon]="icon()" size="default" /></span>
      <h2 class="wc-confirm__title" id="wc-confirm-title">{{ data.title | wcLabel }}</h2>
      <p class="wc-confirm__text" id="wc-confirm-text">{{ data.body | wcLabel }}</p>
      @if (data.typedValue) {
        <label class="wc-confirm__typed">
          <span>{{ 'wc.confirm.typeBefore' | transloco }} <strong>{{ data.typedValue }}</strong> {{ 'wc.confirm.typeAfter' | transloco }}</span>
          <input class="wc-confirm__input" [ngModel]="typed()" (ngModelChange)="typed.set($event)" autocomplete="off" />
        </label>
      }
    </div>
    <div class="wc-confirm__footer">
      <button wcButton variant="ghost" type="button" class="wc-confirm__cancel" (click)="ref.close(false)">{{ data.cancelLabel ?? ('common.cancel' | transloco) }}</button>
      <button
        wcButton
        type="button"
        [variant]="data.tone === 'danger' || !data.tone ? 'danger' : 'primary'"
        [disabledReason]="matches() ? '' : typedReason()"
        (click)="ref.close(true)"
      >
        {{ data.confirmLabel | wcLabel }}
      </button>
    </div>
    @if (!matches()) {
      <p class="wc-confirm__reason">{{ typedReason() }}</p>
    }
  `,
  styles: `
    :host { display: block; padding: 24px; text-align: center; }
    .wc-confirm__body { display: flex; flex-direction: column; align-items: center; gap: var(--wc-space-3); }
    .wc-confirm__badge {
      --_c: var(--color-error-600); --_t: var(--color-error-100);
      display: grid; place-items: center; width: 56px; height: 56px; border-radius: var(--wc-radius-pill); background: var(--_t); color: var(--_c);
    }
    :host(.wc-confirm--warning) .wc-confirm__badge { --_c: var(--color-warning-700); --_t: var(--color-warning-100); }
    :host(.wc-confirm--info) .wc-confirm__badge { --_c: var(--color-info-700); --_t: var(--color-info-100); }
    .wc-confirm__title { font: var(--wc-type-h3); color: var(--color-heading); }
    .wc-confirm__text { color: var(--color-body-m); }
    .wc-confirm__typed { display: flex; flex-direction: column; gap: 8px; width: 100%; text-align: start; font: var(--wc-type-label); color: var(--color-subheading); }
    .wc-confirm__input {
      height: 38px; padding: 0 12px; border: 1px solid var(--wc-field-border-rest); border-radius: var(--wc-radius-control); font: var(--wc-type-body-m);
    }
    .wc-confirm__input:focus { outline: none; border-color: var(--wc-field-border-focus); box-shadow: inset 0 0 0 1px var(--wc-field-border-focus); }
    .wc-confirm__footer { display: flex; justify-content: center; flex-wrap: wrap; gap: var(--wc-space-3); margin-top: var(--wc-space-6); }
    .wc-confirm__reason { margin-top: var(--wc-space-2); font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
  `,
})
export class WcConfirmDialog {
  protected readonly data = inject<WcConfirmOptions>(MAT_DIALOG_DATA);
  protected readonly ref = inject<MatDialogRef<WcConfirmDialog, boolean>>(MatDialogRef);
  protected readonly typed = signal('');
  private readonly i18n = inject(TranslocoService);
  protected readonly typedReason = computed(() => this.data.typedReason ?? this.i18n.translate('wc.confirm.typeToContinue', { value: this.data.typedValue }));
  protected readonly matches = computed(
    () => !this.data.typedValue || this.typed().trim().toLowerCase() === this.data.typedValue.trim().toLowerCase(),
  );
  protected readonly icon = computed(() =>
    this.data.tone === 'warning' ? LucideTriangleAlert : this.data.tone === 'info' ? LucideInfo : LucideX,
  );
  protected readonly check = LucideCheck;

  constructor() {
    this.ref.addPanelClass('wc-dialog-pane--confirm');
  }
}
