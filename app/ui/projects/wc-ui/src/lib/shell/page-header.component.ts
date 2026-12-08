import { WcLabelPipe } from '../core/text';
import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, ElementRef, input, model, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideStar } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { WcCrumb } from './shell.models';

/**
 * Page chrome (03 B1.4, 01 §3): breadcrumb (level 3 down), H1, favourite star on records, action bar
 * with one primary on the right. Content projection: `[wcPageActions]`, `[wcPageTabs]`,
 * `[wcPageMeta]` (a status chip beside the title).
 * TODO(wc-ui): swap the breadcrumb to `wc-breadcrumbs` and the star to `wc-favourite` when they ship.
 */
@Component({
  selector: 'wc-page-header',
  imports: [RouterLink, WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-shell-phead' },
  template: `
    @if (crumbs().length) {
      <nav class="wc-shell-crumbs" [attr.aria-label]="'wc.breadcrumbs.label' | transloco">
        <ol>
          @for (crumb of crumbs(); track $index; let last = $last) {
            <li>
              @if (crumb.route && !last) {
                <a [routerLink]="crumb.route">{{ crumb.label | wcLabel }}</a>
              } @else {
                <span [attr.aria-current]="last ? 'page' : null">{{ crumb.label | wcLabel }}</span>
              }
            </li>
          }
        </ol>
      </nav>
    }
    <div class="wc-shell-phead__row">
      <div class="wc-shell-phead__titles">
        <div class="wc-shell-phead__title-line">
          @if (loading()) {
            <span class="wc-shell-phead__skeleton" aria-hidden="true"></span>
          } @else {
            <h1 #heading tabindex="-1" class="wc-shell-phead__h1">
              {{ title() | wcLabel }}
              @if (count() !== null) {
                <span class="wc-shell-phead__count"> · {{ count() }}</span>
              }
            </h1>
          }
          @if (favourite() !== null) {
            <button
              type="button"
              class="wc-shell-fav"
              [class.wc-shell-fav--on]="favourite()"
              [attr.aria-pressed]="favourite()"
              [attr.aria-label]="(favourite() ? 'wc.favourite.remove' : 'wc.favourite.add') | transloco"
              (click)="favourite.set(!favourite())"
              data-testid="wc-page-header--favourite"
            >
              <wc-icon [icon]="star" size="sm" />
            </button>
          }
          <ng-content select="[wcPageMeta]" />
        </div>
        @if (description()) {
          <p class="wc-shell-phead__desc">{{ description() }}</p>
        }
      </div>
      <div class="wc-shell-phead__actions">
        <ng-content select="[wcPageActions]" />
      </div>
    </div>
    <ng-content select="[wcPageTabs]" />
  `,
})
export class WcPageHeader {
  readonly title = input.required<string>();
  readonly count = input<number | null>(null);
  readonly description = input('');
  readonly crumbs = input<readonly WcCrumb[]>([]);
  /** null = no star (only records have one). */
  readonly favourite = model<boolean | null>(null);
  readonly loading = input(false);

  protected readonly star = LucideStar;
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  /** Focus the H1 after navigation (03 B1.4, 04 FC-01). */
  focusHeading(): void {
    this.heading()?.nativeElement.focus({ preventScroll: true });
  }
}
