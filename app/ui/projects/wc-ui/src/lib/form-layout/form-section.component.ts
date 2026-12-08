import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, inject, input } from '@angular/core';
import { wcUniqueId } from '../core/id';
import { WcLabelPipe } from '../core/text';
import { WcFormLayout } from './form-layout.component';

/**
 * Form section (08 §2): a card with a title and a one-line purpose, its fields on a 12-column grid.
 * Give each field a width with `wcSpan` (postcode 4, name 6, free text 12 - the default); spans
 * collapse to full width when the card is narrower than a phone. Registers with the enclosing
 * `wc-form-layout` for the navigator's scroll-spy and jump; `sectionId` is also the element id.
 */
@Component({
  selector: 'wc-form-section',
  imports: [WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-form-section', '[id]': 'sectionId()', '[class.wc-form-section--quiet]': 'quiet()' },
  template: `
    <section class="wc-fs" [attr.aria-labelledby]="headingId">
      <header class="wc-fs__head">
        <div class="wc-fs__titles">
          <h2 class="wc-fs__title" [id]="headingId" tabindex="-1" data-wc-section-heading>{{ heading() | wcLabel }}</h2>
          @if (purpose()) {
            <p class="wc-fs__purpose">{{ purpose() | wcLabel }}</p>
          }
        </div>
        <ng-content select="[wcSectionActions]" />
      </header>
      <div class="wc-form-grid"><ng-content /></div>
    </section>
  `,
  styles: `
    :host { display: block; min-width: 0; scroll-margin-top: var(--wc-form-scroll-offset, var(--wc-space-6)); }
    .wc-fs {
      display: flex; flex-direction: column; gap: var(--wc-space-5); padding: var(--wc-space-6);
      border-radius: var(--wc-radius-card); background: var(--color-container);
      box-shadow: 0 0 0 1px var(--color-slate-100), var(--wc-elevation-1);
    }
    :host(.wc-form-section--quiet) .wc-fs { box-shadow: 0 0 0 1px var(--color-slate-200); }
    .wc-fs__head { display: flex; align-items: flex-start; gap: var(--wc-space-3); }
    .wc-fs__titles { display: flex; flex: 1 1 auto; flex-direction: column; gap: var(--wc-space-1); min-width: 0; }
    .wc-fs__title { margin: 0; font: var(--wc-type-sh1); color: var(--color-heading); outline: none; }
    .wc-fs__title:focus-visible { outline: var(--wc-focus-ring-width) solid var(--wc-color-focus-ring); outline-offset: 2px; border-radius: var(--wc-radius-inner); }
    .wc-fs__purpose { margin: 0; font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    @media (max-width: 599.98px) { .wc-fs { padding: var(--wc-space-4); gap: var(--wc-space-4); } }
  `,
})
export class WcFormSection {
  /** The section's id: the navigator entry's id and the element id. */
  readonly sectionId = input.required<string>();
  readonly heading = input.required<string>();
  /** One line on what the section is for. */
  readonly purpose = input<string>('');
  /** A lighter card, for optional detail sections. */
  readonly quiet = input<boolean>(false);

  protected readonly headingId = wcUniqueId('wc-form-section');

  constructor() {
    const layout = inject(WcFormLayout, { optional: true });
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroy = inject(DestroyRef);
    if (layout) {
      afterNextRender(() => {
        const unregister = layout.register(this.sectionId(), el);
        destroy.onDestroy(unregister);
      });
    }
  }
}
