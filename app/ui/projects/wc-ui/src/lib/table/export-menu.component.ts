import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, InjectionToken, inject, input, output } from '@angular/core';
import { MatDivider } from '@angular/material/divider';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { LucideDownload } from '@lucide/angular';
import { WcIconButton } from '../actions/icon-button.component';
import { WcSpinner } from '../feedback/spinner.component';
import { formatNumber } from '../format/format';

export type WcExportScope = 'selected' | 'page' | 'matching';
export type WcExportFormat = 'csv' | 'xlsx' | 'pdf';

/**
 * The formats a screen offers (CR-F6-03). Provide it on a page whose export contract accepts more than
 * CSV and Excel - e.g. `{ provide: WC_EXPORT_FORMATS, useValue: ['csv', 'xlsx', 'pdf'] }` - and every
 * export menu inside it (including the one in `wc-table-toolbar`) offers them. Default CSV and Excel.
 */
export const WC_EXPORT_FORMATS = new InjectionToken<WcExportFormat[]>('WC_EXPORT_FORMATS');

export interface WcExportRequest {
  scope: WcExportScope;
  format: WcExportFormat;
}

/**
 * B6.8 Export menu: export with an explicit scope (LT-18) - Selected rows (n) (only when rows are
 * selected) · This page · All matching filters - in CSV or Excel, and PDF where the screen offers it
 * (`WC_EXPORT_FORMATS` or `formats`). The export runs server-side (PDF too: the contract renders it); the
 * owner confirms above 5,000 rows and hands long jobs to the notification centre.
 * Decision WS-11 / I-03: an export is an asynchronous job. While the owner's job runs, `preparing` shows
 * "Preparing your export…" as a polite status and disables the trigger, so a second export is not started.
 */
@Component({
  selector: 'wc-export-menu',
  imports: [WcIconButton, WcSpinner, MatMenu, MatMenuItem, MatMenuTrigger, MatDivider, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (preparing()) {
      <span class="wc-export__preparing" role="status" data-testid="wc-export-preparing">
        <wc-spinner size="sm" [delay]="0" [hideLabel]="true" [label]="'wc.exportMenu.preparing' | transloco" />
        {{ 'wc.exportMenu.preparing' | transloco }}
      </span>
    }
    <button wcIconButton variant="tile" [icon]="icon" [label]="'common.export' | transloco" [matMenuTriggerFor]="menu" [disabled]="preparing()" [attr.aria-busy]="preparing() ? 'true' : null"></button>
    <mat-menu #menu="matMenu" xPosition="before">
      @for (f of formats(); track f; let last = $last) {
        <p class="wc-export__group">{{ 'wc.exportMenu.format.' + f | transloco }}</p>
        <!-- 01-Dec-2026 (usability run, a11y): each format repeated the same three names ("This page (1)" three times), so a
             screen reader could not tell Excel from PDF. The visual grouping stays; each item's name now carries its format. -->
        @if (scopes().selected > 0) {
          <button mat-menu-item (click)="export.emit({ scope: 'selected', format: f })" [attr.aria-label]="'wc.exportMenu.selectedAria' | transloco: { format: ('wc.exportMenu.format.' + f | transloco), count: fmt(scopes().selected) }">{{ 'wc.exportMenu.selected' | transloco: { count: fmt(scopes().selected) } }}</button>
        }
        <button mat-menu-item (click)="export.emit({ scope: 'page', format: f })" [attr.aria-label]="'wc.exportMenu.pageAria' | transloco: { format: ('wc.exportMenu.format.' + f | transloco), count: fmt(scopes().page) }">{{ 'wc.exportMenu.page' | transloco: { count: fmt(scopes().page) } }}</button>
        <button mat-menu-item (click)="export.emit({ scope: 'matching', format: f })" [attr.aria-label]="'wc.exportMenu.matchingAria' | transloco: { format: ('wc.exportMenu.format.' + f | transloco), count: fmt(scopes().matching) }">{{ 'wc.exportMenu.matching' | transloco: { count: fmt(scopes().matching) } }}</button>
        @if (!last) {
          <mat-divider />
        }
      }
    </mat-menu>
  `,
  host: { class: 'wc-export-menu' },
  styles: `
    :host { display: inline-flex; align-items: center; gap: 8px; }
    .wc-export__group { margin: 0; padding: 8px 16px 2px; font: var(--wc-type-body-s-bold); color: var(--wc-color-text-secondary); }
    .wc-export__preparing { display: inline-flex; align-items: center; gap: 6px; font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
  `,
})
export class WcExportMenu {
  readonly scopes = input<{ selected: number; page: number; matching: number }>({ selected: 0, page: 0, matching: 0 });
  readonly formats = input<WcExportFormat[]>(inject(WC_EXPORT_FORMATS, { optional: true }) ?? ['csv', 'xlsx']);
  /** True while the owner's export job runs (Decision WS-11 / I-03). */
  readonly preparing = input<boolean>(false);
  readonly export = output<WcExportRequest>();

  protected readonly icon = LucideDownload;
  protected readonly fmt = formatNumber;
}
