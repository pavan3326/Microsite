import { TranslocoPipe } from '@jsverse/transloco';
import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';

/** First tab stop on every page; jumps to `main` (03 B1.7, 04 FC-03, WCAG 2.4.1). */
@Component({
  selector: 'wc-skip-link',
  imports: [TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<a class="wc-shell-skip" [attr.href]="'#' + target()" (click)="skip($event)" data-testid="PP-GLB-01__skip-link">{{ 'wc.skipLink' | transloco }}</a>`,
})
export class WcSkipLink {
  readonly target = input('main');
  private readonly document = inject(DOCUMENT);

  protected skip(event: Event): void {
    event.preventDefault();
    const el = this.document.getElementById(this.target());
    el?.focus();
    el?.scrollIntoView({ block: 'start' });
  }
}
