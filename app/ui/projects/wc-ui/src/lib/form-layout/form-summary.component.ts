import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { LucideChevronDown } from '@lucide/angular';
import { wcUniqueId } from '../core/id';
import { WcIcon } from '../core/icon.component';
import { WcLabelPipe } from '../core/text';
import { WcFormLayout } from './form-layout.component';

/**
 * Form summary (08 §2): the live panel beside the form - derived values, checks, what happens on
 * save, the errors left. The feature projects `wc-form-summary-item`s. Sticky on the right in the
 * wide and medium bands; in the narrow band a collapsible card above the action bar whose header
 * shows `headline` (the one thing to know, e.g. "2 required items left") while collapsed.
 */
@Component({
  selector: 'wc-form-summary',
  imports: [WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-form-summary', '[class.is-collapsible]': 'collapsible()', '[class.is-open]': 'open()' },
  template: `
    <aside class="wc-fsum" [attr.aria-labelledby]="id">
      @if (collapsible()) {
        <button type="button" class="wc-fsum__toggle" [attr.aria-expanded]="open()" [attr.aria-controls]="id + '-body'" (click)="open.set(!open())">
          <span class="wc-fsum__titles">
            <span class="wc-fsum__title" [id]="id">{{ (heading() || 'wc.formSummary.title') | wcLabel }}</span>
            @if (headline() && !open()) {
              <span class="wc-fsum__headline">{{ headline() | wcLabel }}</span>
            }
          </span>
          <wc-icon class="wc-fsum__chevron" [icon]="chevron" size="sm" />
          <span class="wc-visually-hidden">{{ (open() ? 'wc.formSummary.hide' : 'wc.formSummary.show') | transloco }}</span>
        </button>
      } @else {
        <h2 class="wc-fsum__title wc-fsum__title--static" [id]="id">{{ (heading() || 'wc.formSummary.title') | wcLabel }}</h2>
      }
      <div class="wc-fsum__body" [id]="id + '-body'" [hidden]="collapsible() && !open()">
        <ng-content />
      </div>
    </aside>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .wc-fsum {
      display: flex; flex-direction: column; border-radius: var(--wc-radius-card); background: var(--color-container);
      box-shadow: 0 0 0 1px var(--color-slate-100), var(--wc-elevation-1); overflow: hidden;
    }
    .wc-fsum__title { font: var(--wc-type-sh2); color: var(--color-heading); }
    .wc-fsum__title--static { margin: 0; padding: var(--wc-space-5) var(--wc-space-5) var(--wc-space-2); }
    .wc-fsum__toggle {
      display: flex; align-items: center; gap: var(--wc-space-3); width: 100%; min-height: 56px; padding: var(--wc-space-3) var(--wc-space-5);
      border: 0; background: none; color: inherit; text-align: start; cursor: pointer;
    }
    .wc-fsum__toggle:focus-visible { outline: var(--wc-focus-ring-width) solid var(--wc-color-focus-ring); outline-offset: -2px; }
    .wc-fsum__titles { display: flex; flex: 1 1 auto; flex-direction: column; gap: 2px; min-width: 0; }
    .wc-fsum__headline { font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    .wc-fsum__chevron { flex: none; color: var(--color-icon-default); transition: transform var(--wc-motion-control) var(--wc-ease-standard); }
    :host(.is-open) .wc-fsum__chevron { transform: rotate(180deg); }
    .wc-fsum__body { display: flex; flex-direction: column; padding: 0 var(--wc-space-5) var(--wc-space-3); }
    .wc-fsum__body[hidden] { display: none; }
  `,
})
export class WcFormSummary {
  readonly heading = input<string>('');
  /** Shown in the collapsed header in the narrow band. */
  readonly headline = input<string>('');

  private readonly layout = inject(WcFormLayout, { optional: true });
  protected readonly id = wcUniqueId('wc-form-summary');
  protected readonly chevron = LucideChevronDown;
  protected readonly collapsible = computed(() => this.layout?.mode() === 'narrow');
  protected readonly open = signal(false);
}
