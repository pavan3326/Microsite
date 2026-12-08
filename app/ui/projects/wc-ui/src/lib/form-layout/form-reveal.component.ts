import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { LucidePlus } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { WcLabelPipe } from '../core/text';

/**
 * "Add more details" (08 §1, quick create + progressive disclosure): a full-width affordance under the
 * quick core that reveals the optional sections in place - never a second page. `description` lists
 * what is inside so nobody has to open it to find out. Set `controls` to the revealed region's id.
 */
@Component({
  selector: 'wc-form-reveal',
  imports: [WcIcon, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-form-reveal' },
  template: `
    <button type="button" class="wc-fr" [attr.aria-expanded]="expanded()" [attr.aria-controls]="controls() || null" (click)="reveal.emit()">
      <span class="wc-fr__icon"><wc-icon [icon]="plus" size="sm" /></span>
      <span class="wc-fr__text">
        <span class="wc-fr__title">{{ label() | wcLabel }}</span>
        @if (description()) {
          <span class="wc-fr__desc">{{ description() | wcLabel }}</span>
        }
      </span>
    </button>
  `,
  styles: `
    :host { display: block; }
    .wc-fr {
      display: flex; align-items: center; gap: var(--wc-space-4); width: 100%; padding: var(--wc-space-4) var(--wc-space-5);
      border: 1px dashed var(--color-slate-300); border-radius: var(--wc-radius-card); background: transparent;
      color: inherit; text-align: start; cursor: pointer;
      transition: background-color var(--wc-motion-control) var(--wc-ease-standard), border-color var(--wc-motion-control) var(--wc-ease-standard);
    }
    .wc-fr:hover { border-color: var(--color-aurum-500); background: var(--color-container); }
    .wc-fr:focus-visible { outline: var(--wc-focus-ring-width) solid var(--wc-color-focus-ring); outline-offset: 2px; }
    .wc-fr__icon {
      display: inline-grid; place-items: center; flex: none; width: 36px; height: 36px; border-radius: var(--wc-radius-pill);
      background: var(--color-aurum-100); color: var(--color-aurum-900);
    }
    .wc-fr__text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .wc-fr__title { font: var(--wc-type-body-m-bold); color: var(--color-slate-950); }
    .wc-fr__desc { font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
  `,
})
export class WcFormReveal {
  readonly label = input.required<string>();
  readonly description = input<string>('');
  readonly expanded = input<boolean>(false);
  /** The id of the region this reveals (aria-controls). */
  readonly controls = input<string>('');
  readonly reveal = output<void>();

  protected readonly plus = LucidePlus;
}
