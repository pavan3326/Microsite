import { WcLabelPipe } from '../core/text';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  contentChild,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { FormGroupDirective, NgForm, Validators } from '@angular/forms';
import { MatTooltip } from '@angular/material/tooltip';
import { LucideCircleHelp, LucideCircleX, LucideLock, LucideTriangleAlert } from '@lucide/angular';
import { Subscription } from 'rxjs';
import { wcUniqueId } from '../core/id';
import { WcIcon } from '../core/icon.component';
import { WC_ERROR_MESSAGES, WcErrorMessages, resolveErrorMessage, wcSetMissingVerb } from './error-messages';
import { WcFieldControl } from './field-control';

export type WcFieldLayout = 'stacked' | 'inline' | 'no-label';
export type WcFieldWidth = 'xs' | 's' | 'm' | 'l' | 'full';

/**
 * B4.1 Field shell. Gives every input its Symphony geometry (label above, 38 px box, 8 x 12 padding,
 * radius 8, border as an absolute overlay so state changes never resize the box), the required
 * asterisk, hint, error or warning message, and the character count. Works with Reactive Forms and
 * ngModel: the error state is read from the control (touched-and-invalid for structured identifiers,
 * otherwise after the form is submitted - ER-05).
 *
 * Anatomy follows 08 §3 (supersedes 04 ER-04 order): label on top, then the box, then the error or
 * warning message, then the hint and the counter on one line - so side-by-side fields always align.
 */
@Component({
  selector: 'wc-field',
  imports: [WcIcon, MatTooltip, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-field',
    '[class]': '"wc-field--" + layout() + " wc-field--w-" + width()',
  },
  template: `
    <div class="wc-field__label-row">
      <label
        class="wc-field__label"
        [class.wc-visually-hidden]="layout() === 'no-label'"
        [id]="labelId"
        [attr.for]="control()?.controlId ?? null"
        >{{ label() | wcLabel }}@if (isRequired()) {<span class="wc-field__asterisk" aria-hidden="true"> *</span>}</label
      >
      @if (info()) {
        <button type="button" class="wc-field__info" [matTooltip]="info()" [attr.aria-label]="'wc.field.about' | transloco: { label: label() }">
          <wc-icon [icon]="helpIcon" size="xs" />
        </button>
      }
    </div>
    <div class="wc-field__main">
      <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events, @angular-eslint/template/interactive-supports-focus -- pointer convenience only: the control inside is the focus target -->
      <div
        class="wc-field__box"
        [class.is-focused]="control()?.focused()"
        [class.is-disabled]="control()?.disabled()"
        [class.is-readonly]="control()?.readonly() || locked()"
        [class.is-error]="!!errorText()"
        [class.is-warning]="!errorText() && !!warning()"
        (click)="containerClick($event)"
      >
        <ng-content />
        @if (locked()) {
          <wc-icon class="wc-field__lock" [icon]="lockIcon" size="xs" />
        }
        <span class="wc-field__border" aria-hidden="true"></span>
      </div>
      @if (errorText()) {
        <div class="wc-field__message wc-field__message--error" [id]="messageId">
          <wc-icon [icon]="errorIcon" size="xs" /><span><span class="wc-visually-hidden">{{ 'wc.field.errorPrefix' | transloco }} </span>{{ errorText() }}</span>
        </div>
      } @else if (warning()) {
        <div class="wc-field__message wc-field__message--warning" [id]="messageId">
          <wc-icon [icon]="warningIcon" size="xs" /><span><span class="wc-visually-hidden">{{ 'wc.field.warningPrefix' | transloco }} </span>{{ warning() }}</span>
        </div>
      }
      @if (hint() || maxLength()) {
        <div class="wc-field__footer">
          @if (hint()) {
            <div class="wc-field__hint" [id]="hintId">{{ hint() | wcLabel }}</div>
          }
          @if (maxLength()) {
            <div class="wc-field__count" [id]="countId" [class.is-over]="isOver()">
              {{ 'wc.field.count' | transloco: { length: length(), max: maxLength() } }}
            </div>
          }
        </div>
      }
    </div>
  `,
  styleUrl: './field.component.scss',
})
export class WcField {
  readonly label = input.required<string>();
  readonly hint = input<string>('');
  readonly info = input<string>('');
  /** null = derive from Validators.required on the bound control. */
  readonly required = input<boolean | null>(null);
  readonly layout = input<WcFieldLayout>('stacked');
  readonly width = input<WcFieldWidth>('full');
  readonly maxLength = input<number | null>(null);
  /** Soft, non-blocking check (ER-10). */
  readonly warning = input<string>('');
  /** Locked by lifecycle, maker-checker or presentation: read-only + lock icon; say why in the hint. */
  readonly locked = input<boolean>(false);
  readonly validateOn = input<'blur' | 'submit' | 'auto'>('auto');
  readonly errorMessages = input<WcErrorMessages>({});

  protected readonly control = contentChild(WcFieldControl);
  protected readonly labelId = wcUniqueId('wc-field-label');
  protected readonly hintId = wcUniqueId('wc-field-hint');
  protected readonly messageId = wcUniqueId('wc-field-msg');
  protected readonly countId = wcUniqueId('wc-field-count');

  protected readonly helpIcon = LucideCircleHelp;
  protected readonly errorIcon = LucideCircleX;
  protected readonly warningIcon = LucideTriangleAlert;
  protected readonly lockIcon = LucideLock;

  private readonly registry = inject(WC_ERROR_MESSAGES, { optional: true });
  private readonly i18n = inject(TranslocoService);
  private readonly form = inject(FormGroupDirective, { optional: true }) ?? inject(NgForm, { optional: true });
  private readonly tick = signal(0);

  protected readonly isRequired = computed(() => {
    this.tick();
    const explicit = this.required();
    if (explicit !== null) {
      return explicit;
    }
    return !!this.control()?.ngControl?.control?.hasValidator(Validators.required);
  });

  protected readonly errorText = computed(() => {
    this.tick();
    const ctrl = this.control();
    const c = ctrl?.ngControl?.control;
    if (!ctrl || !c || !c.invalid || ctrl.disabled()) {
      return '';
    }
    const mode = this.validateOn();
    const onBlur = mode === 'blur' || (mode === 'auto' && ctrl.validateOnBlur);
    const show = (onBlur && c.touched) || !!this.form?.submitted;
    if (!show) {
      return '';
    }
    return resolveErrorMessage(c.errors, this.label(), this.errorMessages(), this.registry, ctrl.missingVerb, (k, p) =>
      this.i18n.translate(k, p),
    );
  });

  protected readonly isOver = computed(() => this.length() > (this.maxLength() ?? Infinity));
  protected readonly length = computed(() => {
    this.tick();
    const ctrl = this.control();
    if (ctrl?.textLength) {
      return ctrl.textLength();
    }
    const v = ctrl?.ngControl?.value;
    return typeof v === 'string' ? v.length : 0;
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    if (this.form) {
      const sub = this.form.ngSubmit.subscribe(() => this.tick.update((n) => n + 1));
      destroyRef.onDestroy(() => sub.unsubscribe());
    }

    // Recompute the error state whenever the bound control changes value, status or touched state.
    let sub: Subscription | undefined;
    effect((onCleanup) => {
      const ctrl = this.control();
      untracked(() => {
        sub?.unsubscribe();
        const c = ctrl?.ngControl?.control;
        sub = c?.events.subscribe(() => this.tick.update((n) => n + 1));
        if (c && ctrl) {
          wcSetMissingVerb(c, ctrl.missingVerb);
        }
        // The control is created after the first check (ngModel): re-read once it exists.
        queueMicrotask(() => this.tick.update((n) => n + 1));
      });
      onCleanup(() => sub?.unsubscribe());
    });

    // Publish label, description and state to the control's aria attributes.
    effect(() => {
      const ctrl = this.control();
      if (!ctrl) {
        return;
      }
      const ids = [
        this.hint() ? this.hintId : null,
        this.errorText() || this.warning() ? this.messageId : null,
        this.maxLength() ? this.countId : null,
      ].filter(Boolean);
      const state = {
        describedBy: ids.length ? ids.join(' ') : null,
        invalid: !!this.errorText(),
        required: this.isRequired(),
        labelId: this.labelId,
        label: this.label(),
      };
      untracked(() => ctrl.fieldState.set(state));
    });
  }

  protected containerClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (!target.closest('input, textarea, button, select, [role="combobox"]')) {
      this.control()?.focus();
    }
  }
}
