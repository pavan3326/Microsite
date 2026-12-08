import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, inject, Injector, input, model, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { LucideSparkles } from '@lucide/angular';
import { wcUniqueId } from '../core/id';
import { WcIcon } from '../core/icon.component';
import { WcLabelPipe } from '../core/text';

/**
 * Derived value (08 §3): a value the system works out (segment, eligibility) shown read-only with its
 * source and an "Override" link. Override reveals the projected editable control(s) - typically the
 * select plus a required reason - and moves focus into them; "Use the derived value" hides them again
 * and emits `useDerivedValue` so the owner clears its override controls.
 */
@Component({
  selector: 'wc-derived-value',
  imports: [WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-derived-value', '[class.is-overridden]': 'overridden()' },
  template: `
    <span class="wc-dv__label" [id]="id + '-label'">{{ label() | wcLabel }}</span>
    <div class="wc-dv__box" role="group" [attr.aria-labelledby]="id + '-label'" [attr.aria-describedby]="source() ? id + '-src' : null">
      <wc-icon class="wc-dv__icon" [icon]="icon" size="xs" />
      <span class="wc-dv__value" [class.is-empty]="!value()" aria-live="polite">{{ value() || (emptyText() | wcLabel) }}</span>
      @if (!overridden() && !locked()) {
        <button type="button" class="wc-dv__link" [attr.aria-expanded]="false" [attr.aria-controls]="id + '-edit'" (click)="override()">
          {{ overrideLabel() || ('wc.derivedValue.override' | transloco) }}
        </button>
      }
    </div>
    @if (source()) {
      <div class="wc-dv__source" [id]="id + '-src'">{{ source() | wcLabel }}</div>
    }
    @if (overridden()) {
      <div class="wc-dv__edit" [id]="id + '-edit'">
        <ng-content />
        <button type="button" class="wc-dv__link wc-dv__reset" (click)="useDerived()">
          {{ resetLabel() || ('wc.derivedValue.reset' | transloco) }}
        </button>
      </div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: var(--wc-space-2); min-width: 0; }
    .wc-dv__label { font: var(--wc-type-label); color: var(--color-subheading); }
    .wc-dv__box {
      display: flex; align-items: center; gap: var(--wc-space-2); min-height: var(--wc-field-height); padding: 0 4px 0 12px;
      border-radius: var(--wc-radius-control); background: var(--color-slate-25); box-shadow: inset 0 0 0 1px var(--color-slate-100);
    }
    .wc-dv__icon { flex: none; color: var(--color-aurum-700); }
    .wc-dv__value { flex: 1 1 auto; min-width: 0; font: var(--wc-type-body-m-bold); color: var(--color-slate-950); }
    .wc-dv__value.is-empty { font: var(--wc-type-body-m); color: var(--wc-color-text-secondary); }
    .wc-dv__link {
      flex: none; min-height: var(--wc-target-min); padding: 0 var(--wc-space-2); border: 0; border-radius: var(--wc-radius-inner);
      background: none; color: var(--color-text-link); font: var(--wc-type-body-s-bold); text-decoration: underline;
      text-underline-offset: 3px; cursor: pointer;
    }
    .wc-dv__link:hover { color: var(--color-aurum-900); background: var(--color-aurum-50); }
    .wc-dv__link:focus-visible { outline: var(--wc-focus-ring-width) solid var(--wc-color-focus-ring); outline-offset: 1px; }
    .wc-dv__source { font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    .wc-dv__edit {
      display: flex; flex-direction: column; gap: var(--wc-space-4); margin-top: var(--wc-space-2); padding: var(--wc-space-4);
      border-inline-start: 3px solid var(--color-aurum-400); border-radius: var(--wc-radius-inner); background: var(--color-aurum-50);
    }
    .wc-dv__reset { align-self: flex-start; padding-inline: 0; }
  `,
})
export class WcDerivedValue {
  readonly label = input.required<string>();
  /** The derived value as display text (already formatted); empty shows `emptyText`. */
  readonly value = input<string>('');
  /** Where the value comes from ("From estimated investable assets of £750,000"). */
  readonly source = input<string>('');
  readonly emptyText = input<string>('');
  readonly overrideLabel = input<string>('');
  readonly resetLabel = input<string>('');
  /** No override offered (read-only screens, or a role that may not override). */
  readonly locked = input<boolean>(false);
  readonly overridden = model<boolean>(false);
  readonly useDerivedValue = output<void>();

  protected readonly id = wcUniqueId('wc-derived');
  protected readonly icon = LucideSparkles;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected override(): void {
    this.overridden.set(true);
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>('.wc-dv__edit input, .wc-dv__edit [role="combobox"], .wc-dv__edit textarea, .wc-dv__edit button')?.focus(),
      { injector: this.injector },
    );
  }

  protected useDerived(): void {
    this.overridden.set(false);
    this.useDerivedValue.emit();
    // The reset link disappears with the editor: return focus to the Override link.
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('.wc-dv__link')?.focus(), { injector: this.injector });
  }
}
