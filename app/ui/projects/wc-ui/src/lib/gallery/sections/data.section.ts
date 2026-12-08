import { sampleTime } from '../gallery.data';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { LucideArrowRight, LucideBell, LucideWallet } from '@lucide/angular';
import { WcIcon } from '../../core/icon.component';
import { WcLink } from '../../actions/link.component';
import { WC_STATUS_TONE } from '../../core/status';
import { WcAsAt } from '../../data/as-at.component';
import { WcAvatar, WcAvatarGroup } from '../../data/avatar.component';
import { WcBadge } from '../../data/badge.component';
import { WcCard } from '../../data/card.component';
import { WcChip } from '../../data/chip.component';
import { WcDescriptionList, WcPair } from '../../data/description-list.component';
import { WcKpiTile } from '../../data/kpi-tile.component';
import { WcMoney } from '../../data/money.component';
import { WcSeverityMarker } from '../../data/severity.component';
import { WcStatusChip } from '../../data/status-chip.component';
import { WcTimeline } from '../../data/timeline.component';
import { G_TIMELINE, G_TODAY, G_VALUATION_DATE } from '../gallery.data';
import { GALLERY_STYLES } from '../gallery.styles';
import { WC_MARKET } from '../../format/market';
import { WcDateTimePipe, WcFinancialYearPipe } from '../../format/pipes';

/** Gallery: B5 data display and B9.4-B9.6, B9.10, B9.19. */
@Component({
  selector: 'wc-gallery-data',
  imports: [WcCard, WcKpiTile, WcMoney, WcAsAt, WcBadge, WcStatusChip, WcSeverityMarker, WcDescriptionList, WcAvatar, WcAvatarGroup, WcChip, WcTimeline, WcLink, WcIcon, WcDateTimePipe, WcFinancialYearPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './data.section.html',
  styles: [
    GALLERY_STYLES,
    `.f-money { width: 100%; border-collapse: collapse; } .f-money td { padding: 6px 8px; border-bottom: 1px solid var(--color-divider); } .f-money td:last-child { text-align: right; }
     .f-bell { position: relative; display: inline-grid; place-items: center; width: 38px; height: 38px; border-radius: var(--wc-radius-control); background: var(--color-slate-25); }`,
  ],
})
export class WcGalleryData {
  protected readonly today = G_TODAY;
  protected readonly market = inject(WC_MARKET);
  /** 18:45 UTC on 5 Oct 2026: still 5 Oct in London, already 6 Oct (00:15) in India. */
  protected readonly nearMidnight = '2026-10-05T18:45:00Z';
  protected readonly valuation = G_VALUATION_DATE;
  protected readonly stale = sampleTime(2026, 8, 28, 17, 30);
  protected readonly timeline = G_TIMELINE;
  protected readonly walletIcon = LucideWallet;
  protected readonly arrow = LucideArrowRight;
  protected readonly bellIcon = LucideBell;
  protected readonly collapsed = signal(false);
  protected readonly statuses = Object.keys(WC_STATUS_TONE).slice(0, 30);
  protected readonly toggles = signal({ overdue: true, due: false, snoozed: false });
  protected readonly applied = signal(['Stage: Plan', 'Manager: Sample Manager A', 'Documents: Expiring']);

  protected readonly clientPairs: WcPair[] = [
    { term: 'Client reference', value: 'CL-2026-004187', copyable: true },
    { term: 'Date of birth', value: '1968-03-27', kind: 'date' },
    { term: 'Tax identifier', value: 'ABCDE1234F', masked: true, maskedText: '•••••1234F' },
    { term: 'Tax residence', value: 'India' },
    { term: 'Employment', value: 'Consultant, sample employer' },
    { term: 'Annual income (gross)', value: 142500, kind: 'money' },
    { term: 'Middle name', value: null },
    { term: 'Power of attorney', value: null, na: true },
    { term: 'Internal note', value: 'Prefers contact by email' },
  ];

  protected readonly orderPairs: WcPair[] = [
    { term: 'Order', value: 'ORD-2026-18842', copyable: true },
    { term: 'Amount', value: 25000, kind: 'money' },
    { term: 'Management fee', value: 1.5, kind: 'percent' },
    { term: 'Trade date', value: '2026-09-28', kind: 'date' },
    { term: 'Settlement', value: null, unknown: true },
  ];

  protected toggle(key: 'overdue' | 'due' | 'snoozed', on: boolean): void {
    this.toggles.update((t) => ({ ...t, [key]: on }));
  }

  protected remove(label: string): void {
    this.applied.update((a) => a.filter((x) => x !== label));
  }
}
