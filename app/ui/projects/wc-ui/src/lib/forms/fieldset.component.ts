import { WcLabelPipe } from '../core/text';
import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LucideCircleX } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';

/**
 * B4.2 Fieldset: related fields under a legend (Personal details, Address, Bank details).
 * One column below 1024 px; 2-3 columns only at MD/LG and only for short related fields (RS-10).
 */
@Component({
  selector: 'wc-fieldset',
  imports: [WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-fieldset', '[class]': '"wc-fieldset--cols-" + columns()' },
  template: `
    <fieldset>
      <legend class="wc-fieldset__legend">{{ legend() }}</legend>
      @if (description()) {
        <p class="wc-fieldset__description">{{ description() | wcLabel }}</p>
      }
      @if (error()) {
        <p class="wc-fieldset__error"><wc-icon [icon]="errorIcon" size="xs" /><span class="wc-visually-hidden">{{ 'wc.field.errorPrefix' | transloco }} </span>{{ error() }}</p>
      }
      <div class="wc-fieldset__grid"><ng-content /></div>
    </fieldset>
  `,
  styles: `
    :host { display: block; }
    fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
    .wc-fieldset__legend { padding: 0; margin-bottom: var(--wc-space-4); font: var(--wc-type-sh2); color: var(--color-subheading); }
    .wc-fieldset__description { margin: calc(var(--wc-space-2) * -1) 0 var(--wc-space-4); color: var(--wc-color-text-secondary); }
    .wc-fieldset__error { display: flex; gap: 6px; align-items: center; margin: 0 0 var(--wc-space-4); color: var(--color-status-error); font: var(--wc-type-body-s-bold); }
    .wc-fieldset__grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--wc-space-4) var(--wc-space-5); }
    @media (min-width: 1024px) {
      :host(.wc-fieldset--cols-2) .wc-fieldset__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      :host(.wc-fieldset--cols-3) .wc-fieldset__grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    }
  `,
})
export class WcFieldset {
  readonly legend = input.required<string>();
  readonly description = input<string>('');
  readonly error = input<string>('');
  readonly columns = input<1 | 2 | 3>(1);
  protected readonly errorIcon = LucideCircleX;
}
