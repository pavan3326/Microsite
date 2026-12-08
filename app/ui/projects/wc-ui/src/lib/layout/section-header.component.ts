import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { WcLabelPipe } from '../core/text';
import { WcSkeleton } from '../feedback/skeleton.component';

/**
 * Section header for a page inside the record frame (CR-F7-03): the record frame already renders the
 * page's H1 and breadcrumb (01 §6), so a section page takes an H2 title, its status beside it
 * (`[wcSectionMeta]`) and its actions on the right (`[wcSectionActions]`). Actions wrap below the
 * title on narrow screens (RS-01). The title takes focus programmatically (tabindex -1) after a route
 * change. `title` may be a text key or the feature's own text.
 */
@Component({
  selector: 'wc-section-header',
  imports: [WcSkeleton, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-section-header' },
  template: `
    <div class="wc-sh__titles">
      @if (loading()) {
        <wc-skeleton width="280px" height="28px" />
      } @else {
        <h2 class="wc-sh__title" tabindex="-1">{{ title() | wcLabel }}</h2>
      }
      <ng-content select="[wcSectionMeta]" />
    </div>
    <div class="wc-sh__actions"><ng-content select="[wcSectionActions]" /></div>
  `,
  styles: `
    :host { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--wc-space-3) var(--wc-space-4); padding-top: var(--wc-space-2); }
    .wc-sh__titles { display: flex; flex-wrap: wrap; align-items: center; gap: var(--wc-space-2) var(--wc-space-3); min-width: 0; }
    .wc-sh__title { margin: 0; font: var(--wc-type-h2); color: var(--color-heading); overflow-wrap: anywhere; }
    .wc-sh__title:focus { outline: none; }
    .wc-sh__title:focus-visible { outline: 2px solid var(--wc-color-focus-ring); outline-offset: 2px; border-radius: var(--wc-radius-inner); }
    .wc-sh__actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--wc-space-3); margin-inline-start: auto; }
    .wc-sh__actions:empty { display: none; }
  `,
})
export class WcSectionHeader {
  readonly title = input.required<string>();
  /** Shows a title skeleton while the section's record loads. */
  readonly loading = input<boolean>(false);
}
