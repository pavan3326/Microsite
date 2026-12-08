import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, computed, inject, input, model, output } from '@angular/core';
import { MatOption } from '@angular/material/core';
import { MatSelect } from '@angular/material/select';
import { LucideChevronLeft, LucideChevronRight } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { formatNumber } from '../format/format';

export interface WcPageEvent {
  pageIndex: number;
  pageSize: number;
  length: number;
}

/** Page links with ellipses: at most 5 numbered links plus first/last (B6.9). */
export function wcPageWindow(pageIndex: number, pageCount: number): (number | '…')[] {
  if (pageCount <= 7) {
    return Array.from({ length: pageCount }, (_, i) => i);
  }
  const out: (number | '…')[] = [0];
  const start = Math.max(1, Math.min(pageIndex - 1, pageCount - 4));
  const end = Math.min(pageCount - 2, Math.max(pageIndex + 1, 3));
  if (start > 1) {
    out.push('…');
  }
  for (let i = start; i <= end; i++) {
    out.push(i);
  }
  if (end < pageCount - 2) {
    out.push('…');
  }
  out.push(pageCount - 1);
  return out;
}

/**
 * B6.9 Pagination (Symphony table footer + range and page size): "Showing 26–50 of 1,312" and
 * "Rows per page" (left), page links with the active page in Aurum 700 bold (centre), "Go to" (right).
 * On phones it reduces to Previous / "Page 2 of 53" / Next.
 */
@Component({
  selector: 'wc-pagination',
  imports: [WcIcon, MatSelect, MatOption, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-pagination' },
  templateUrl: './pagination.component.html',
  styleUrl: './pagination.component.scss',
})
export class WcPagination {
  readonly length = input.required<number>();
  readonly pageIndex = model<number>(0);
  readonly pageSize = model<number>(25);
  readonly pageSizeOptions = input<number[]>([25, 50, 100]);
  /**
   * 30-Nov-2026 (re-critique: the RM book "Rows per page" select was empty): a page size the caller set that is not one
   * of the options (a dashboard tile pages by 10) is offered too, so the select always shows the size in use.
   */
  protected readonly sizeOptions = computed(() => [...new Set([...this.pageSizeOptions(), this.pageSize()])].sort((a, b) => a - b));
  readonly noun = input<string>('');
  readonly disabled = input<boolean>(false);
  readonly page = output<WcPageEvent>();

  protected readonly icons = { prev: LucideChevronLeft, next: LucideChevronRight };
  private readonly announcer = inject(LiveAnnouncer);
  private readonly i18n = inject(TranslocoService);

  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.length() / this.pageSize())));
  protected readonly window = computed(() => wcPageWindow(this.pageIndex(), this.pageCount()));
  protected readonly range = computed(() => {
    const total = this.length();
    if (total === 0) {
      return this.i18n.translate('wc.pagination.showingNone');
    }
    const from = this.pageIndex() * this.pageSize() + 1;
    const to = Math.min(total, from + this.pageSize() - 1);
    const params = { from: formatNumber(from), to: formatNumber(to), total: formatNumber(total), noun: this.noun() };
    return this.i18n.translate(this.noun() ? 'wc.pagination.showingNoun' : 'wc.pagination.showing', params);
  });
  protected readonly fmt = formatNumber;
  protected readonly isLast = computed(() => this.pageIndex() >= this.pageCount() - 1);

  go(index: number): void {
    const i = Math.max(0, Math.min(this.pageCount() - 1, index));
    if (i === this.pageIndex() || this.disabled()) {
      return;
    }
    this.pageIndex.set(i);
    this.emit();
    this.announcer.announce(this.i18n.translate('wc.pagination.pageOf', { page: i + 1, count: this.pageCount() }), 'polite');
  }

  protected setSize(size: number): void {
    const firstRow = this.pageIndex() * this.pageSize();
    this.pageSize.set(size);
    this.pageIndex.set(Math.floor(firstRow / size));
    this.emit();
  }

  protected goTo(text: string): void {
    const n = parseInt(text, 10);
    if (!Number.isNaN(n)) {
      this.go(n - 1);
    }
  }

  private emit(): void {
    this.page.emit({ pageIndex: this.pageIndex(), pageSize: this.pageSize(), length: this.length() });
  }
}
