import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  LucideArrowLeftRight,
  LucideCalendarClock,
  LucideClipboardCheck,
  LucidePercent,
  LucideShieldCheck,
  LucideUserPlus,
} from '@lucide/angular';
import { WcSaveState } from '../../core/types';
import { WcChartCard } from '../../domain/chart-card.component';
import { WcDotStrip, WcStripDot } from '../../domain/dot-strip.component';
import { WcDumbbellCell, wcDumbbellDomain } from '../../domain/dumbbell-cell.component';
import { WcDocumentList } from '../../domain/document-list.component';
import { WcGrounding } from '../../domain/grounding.component';
import { WcNudgeStrip } from '../../domain/nudge-strip.component';
import { WcQueueRow } from '../../domain/queue-row.component';
import { WcQueueTile } from '../../domain/queue-tile.component';
import { WcRecordHeader } from '../../domain/record-header.component';
import { WcApprovalStatusCard, WcMakerChecker } from '../../domain/status-cards.component';
import { WcSparkline } from '../../domain/sparkline.component';
import { WcStatusChipSet } from '../../domain/status-chip-set.component';
import { WcLockedNotice, WcSaveStateIndicator, WcStepFooter } from '../../domain/workflow.component';
import { WcToastService } from '../../feedback/toast.service';
import { G_AUM_CATEGORIES, G_AUM_SERIES, G_DOCUMENTS, G_GROUNDING, G_QUEUE, G_TODAY, G_VALUATION_DATE, sampleTime } from '../gallery.data';
import { GALLERY_STYLES } from '../gallery.styles';

/** Gallery: B9 record and workflow components, with neutral sample data. */
@Component({
  selector: 'wc-gallery-domain',
  imports: [
    WcRecordHeader,
    WcStatusChipSet,
    WcNudgeStrip,
    WcGrounding,
    WcQueueRow,
    WcQueueTile,
    WcMakerChecker,
    WcApprovalStatusCard,
    WcDocumentList,
    WcSaveStateIndicator,
    WcStepFooter,
    WcLockedNotice,
    WcChartCard,
    WcDotStrip,
    WcSparkline,
    WcDumbbellCell,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './domain.section.html',
  styles: [GALLERY_STYLES, `.f-dumbbell { display: grid; grid-template-columns: 9rem minmax(0, 1fr) 11rem; align-items: center; gap: var(--wc-space-3); font: var(--wc-type-body-s); } .f-queue { border-radius: var(--wc-radius-card); overflow: hidden; background: var(--color-container); } .f-pad { padding: var(--wc-card-padding) var(--wc-card-padding) 0; }`],
})
export class WcGalleryDomain {
  private readonly toasts = inject(WcToastService);
  protected readonly today = G_TODAY;
  protected readonly valuation = G_VALUATION_DATE;
  protected readonly grounding = G_GROUNDING;
  protected readonly queue = G_QUEUE;
  protected readonly documents = G_DOCUMENTS;
  protected readonly saveStates: WcSaveState[] = ['saved', 'saving', 'unsaved', 'failed', 'offline', 'conflict'];
  protected readonly savedAt = sampleTime(2026, 9, 6, 10, 42);
  protected readonly nudge = signal<string | null>(null);
  protected readonly continuing = signal(false);

  // The record header's input is still named `household` (see docs/dev/INDIA_CONFIG_BACKLOG.md).
  protected readonly record = {
    name: 'Birch account',
    type: 'Joint',
    adviser: 'Sample Manager A',
    members: [{ name: 'Sample Holder One' }, { name: 'Sample Holder Two' }],
  };
  protected readonly crumbs = [{ label: 'Clients', route: '/' }, { label: 'Accounts', route: '/' }, { label: 'Birch account' }];
  protected readonly statuses = [
    { term: 'Risk profile', label: 'In date', tone: 'success' as const, detail: '4 · Moderate · expires 14 Mar 2027' },
    { term: 'KYC', label: 'Expiring', tone: 'warning' as const, detail: 'Expires 18 Oct 2026' },
    { term: 'Next review', label: 'Overdue', tone: 'error' as const, detail: 'Overdue by 53 days' },
    { term: 'Assets under management', detail: '2,840,500.00 · as at 3 Oct 2026' },
  ];
  protected readonly alerts = [
    { id: 'a1', severity: 'high' as const, nudgeClass: 'compliance' as const, title: 'Review overdue', due: 'Overdue by 53 days', actionLabel: 'Schedule review' },
    { id: 'a2', severity: 'medium' as const, nudgeClass: 'compliance' as const, title: 'KYC expires in 12 days', due: 'Due 18 Oct 2026', actionLabel: 'Request documents' },
    { id: 'a3', severity: 'low' as const, nudgeClass: 'commercial' as const, title: 'Cash above the model allocation', actionLabel: 'Open rebalance' },
  ];
  protected readonly nudges = [
    { id: 'review', label: 'Review overdue', severity: 'high' as const, nudgeClass: 'compliance' as const, households: 12 },
    { id: 'kyc', label: 'KYC expiring', severity: 'medium' as const, nudgeClass: 'compliance' as const, households: 7 },
    { id: 'docs', label: 'Documents expired', severity: 'critical' as const, nudgeClass: 'compliance' as const, households: 2 },
    { id: 'cash', label: 'Cash above model', severity: 'medium' as const, nudgeClass: 'commercial' as const, households: 9 },
    { id: 'drift', label: 'Drift above threshold', severity: 'low' as const, nudgeClass: 'commercial' as const, households: 31 },
  ];
  protected readonly tiles = [
    { q: { id: 'reviews', label: 'Reviews', icon: LucideCalendarClock }, c: { overdue: 3, due: 5 } },
    { q: { id: 'kyc', label: 'KYC', icon: LucideShieldCheck }, c: { overdue: 1, due: 3 } },
    { q: { id: 'approvals', label: 'Approvals', icon: LucideClipboardCheck }, c: { overdue: 0, due: 2 } },
    { q: { id: 'fees', label: 'Fees', icon: LucidePercent }, c: { overdue: 0, due: 1, snoozed: 2 } },
    { q: { id: 'rebalance', label: 'Rebalance', icon: LucideArrowLeftRight }, c: { overdue: 0, due: 0, snoozed: 1 } },
    { q: { id: 'onboarding', label: 'Onboarding', icon: LucideUserPlus }, c: { overdue: 0, due: 2, snoozed: 0 } },
  ];
  protected readonly deskLines = [
    { text: '₹3.2 Cr investible', tone: 'info' as const },
    { text: '2 passive · nearest cure by 27 Oct', tone: 'warning' as const },
  ];
  protected readonly aumCategories = G_AUM_CATEGORIES;
  protected readonly aumSeries = [{ name: 'Assets under management', data: G_AUM_SERIES }];
  protected readonly flows = [
    { name: 'Net inflows', data: [2.1, 1.4, 3.2, 0.9, 1.8, 2.6, 1.1, 0.7, 2.9].map((v) => v * 1_000_000) },
    { name: 'Market movement', data: [0.8, -0.6, -2.9, 1.9, 1.1, 1.2, 0.9, -1.1, 1.4].map((v) => v * 1_000_000) },
  ];
  protected readonly allocation = [{ name: 'Allocation', data: [38.5, 21.0, 14.5, 9.0, 12.0, 5.0] }];
  protected readonly allocationCats = ['Large cap equity', 'Mid cap equity', 'Fixed income', 'Real estate', 'Cash', 'Other'];
  // D-012 (B2): the Highcharts kinds the PMS screens use.
  protected readonly quarters = ['Q3 FY25', 'Q4 FY25', 'Q1 FY26', 'Q2 FY26', 'Q3 FY26', 'Q4 FY26'];
  protected readonly vsBenchmark = [
    { name: 'Strategy', data: [3.2, -1.4, 4.8, 2.1, 5.0, 1.2] },
    { name: 'Nifty 500 TRI', data: [2.6, -2.0, 4.1, 2.4, 3.8, 0.9], benchmark: true },
  ];
  protected readonly nnm = [
    { name: 'New clients', data: [42, 55, 38, 61, 70, 48].map((v) => v * 1_00_00_000) },
    { name: 'Existing clients', data: [18, 22, -6, 25, 30, 12].map((v) => v * 1_00_00_000) },
  ];
  protected readonly strategies = ['Bharat Growth Equity', 'Emerging Leaders', 'Dividend Yield'];
  protected readonly dumbbell = [
    { name: 'Benchmark', data: [11.8, 14.6, 9.9] },
    { name: 'Strategy', data: [14.2, 17.1, 8.4] },
  ];
  protected readonly bridgeSteps = ['Opening', 'New money', 'Outflows', 'Markets', 'Closing'];
  protected readonly bridge = [{ name: 'AUM', data: [1200, 185, -62, 74, null].map((v) => (v === null ? null : v * 1_00_00_000)), totals: [4] }];
  // Dot strip: the place on the axis is percent of its width; the host bins and stacks (level) and names the outliers.
  protected readonly stripDots: WcStripDot[] = [
    { id: 'a', left: 36, level: 0, outside: false, label: 'Account A: 7.30%' },
    { id: 'b', left: 46, level: 0, outside: false, label: 'Account B: 7.80%' },
    { id: 'c', left: 50, level: 0, outside: false, label: 'Account C: 8.00%' },
    { id: 'd', left: 50, level: 1, outside: false, label: 'Account D: 8.02%' },
    { id: 'e', left: 62, level: 0, outside: false, label: 'Account E: 8.60%' },
    { id: 'f', left: 14, level: 0, outside: true, label: 'Account F: 6.20%', tag: 'Account F' },
    { id: 'g', left: 88, level: 0, outside: true, label: 'Account G: 9.90%', tag: 'Account G' },
  ];
  protected readonly stripTicks = [0, 25, 50, 75, 100].map((left) => ({ left, label: `${(5.5 + left / 20).toFixed(2)}%` }));
  protected readonly sparkValues = [1.2, 0.4, -0.6, 0.9, 2.1, null, 3.4, 4.0];
  protected readonly sparkBenchmark = [0.8, 0.6, 0.1, 0.7, 1.4, 1.9, 2.4, 2.6];
  protected readonly dumbbellRows = [
    { name: 'Strategy one', value: 14.2, benchmark: 11.8 },
    { name: 'Strategy two', value: 6.1, benchmark: 8.4 },
    { name: 'Strategy three', value: 9.7, benchmark: 9.1 },
  ];
  protected readonly dumbbellDomain = wcDumbbellDomain(this.dumbbellRows.flatMap((r) => [r.value, r.benchmark]));

  protected readonly bulletRows = [
    { label: 'Equity', value: 59.1, target: 55, bandMin: 50, bandMax: 60, colour: '--graph-color-1' },
    { label: 'Fixed income', value: 21.2, target: 30, bandMin: 25, bandMax: 35, colour: '--graph-color-2', warning: 'Outside tolerance −8.8 pp' },
    { label: 'Cash', value: 6.4, target: 5, bandMin: 2, bandMax: 8, colour: '--graph-color-4' },
  ];

  protected act(label: string): void {
    this.toasts.show({ message: label, tone: 'info' });
  }

  protected cont(): void {
    this.continuing.set(true);
    setTimeout(() => this.continuing.set(false), 1800);
  }
}
