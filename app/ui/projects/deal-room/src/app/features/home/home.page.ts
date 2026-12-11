import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import {
  LucideArrowRight, LucideBoxes, LucideCalendarCheck, LucideCirclePlay, LucideFileLock, LucideFileText, LucideListChecks, LucideMap,
  LucideMessagesSquare, LucideNetwork, LucidePalette, LucideServer, LucideSlidersHorizontal,
} from '@lucide/angular';
import { RoomApi } from '@wc/api/lib/domains/room/room.api';
import type { Room } from '@wc/api/lib/domains/room/room.models';
import { WcSessionService } from '@wc/core';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcIcon } from '@wc/ui/lib/core/icon.component';
import { WcIconRef } from '@wc/ui/lib/core/types';
import { WcAvatar } from '@wc/ui/lib/data/avatar.component';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcDatePipe } from '@wc/ui/lib/format/pipes';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { DsThemeService } from '../../core/theme/theme';
import { ROOM, isOverdue, roomContext } from '../room/room-context';

const ICONS: Record<string, WcIconRef> = {
  'DR-ROOM-02': LucideMap,
  'DR-ROOM-03': LucideNetwork,
  'DR-ROOM-04': LucideListChecks,
  'DR-ROOM-05': LucideSlidersHorizontal,
  'DR-ROOM-06': LucidePalette,
  'DR-ROOM-07': LucideServer,
  'DR-ROOM-08': LucideFileLock,
  'DR-ROOM-09': LucideMessagesSquare,
  'DR-ROOM-10': LucideCalendarCheck,
  'DR-ROOM-11': LucideFileText,
  'DR-ROOM-12': LucideBoxes,
  'DR-ROOM-13': LucideCirclePlay,
};

const VALUE_ORDER = ['DR-ROOM-04', 'DR-ROOM-02', 'DR-ROOM-05', 'DR-ROOM-10', 'DR-ROOM-09', 'DR-ROOM-11', 'DR-ROOM-07', 'DR-ROOM-08', 'DR-ROOM-13', 'DR-ROOM-12', 'DR-ROOM-06', 'DR-ROOM-03'];

type BuyerLensId = 'sponsor' | 'business' | 'it' | 'ops' | 'procurement';

interface BuyerLensProfile {
  readonly id: BuyerLensId;
  readonly label: string;
  readonly headline: string;
  readonly summary: string;
  readonly highlights: readonly string[];
  readonly priorityOrder: readonly string[];
}

const BUYER_LENSES: readonly BuyerLensProfile[] = [
  {
    id: 'sponsor',
    label: 'Executive sponsor',
    headline: 'A transformation worth investing in.',
    summary: 'Focus on business ambition, measurable value, transformation roadmap, and mutual milestones.',
    highlights: ['Executive briefing', 'Business value & commercial proposal', 'Mutual milestones', 'Approved evidence'],
    priorityOrder: ['DR-ROOM-11', 'DR-ROOM-10', 'DR-ROOM-04', 'DR-ROOM-02', 'DR-ROOM-05', 'DR-ROOM-09'],
  },
  {
    id: 'business',
    label: 'Business evaluator',
    headline: 'Evaluate journeys, fitment, and day-one capabilities.',
    summary: 'Explore customer journeys, mapped functional capabilities, requirements fitment, and interactive product demos.',
    highlights: ['Product experience journeys', 'Requirements & fitment', 'Capability map', 'Feature selection'],
    priorityOrder: ['DR-ROOM-02', 'DR-ROOM-03', 'DR-ROOM-04', 'DR-ROOM-05', 'DR-ROOM-13', 'DR-ROOM-09'],
  },
  {
    id: 'it',
    label: 'IT & security',
    headline: 'Composable architecture, cloud residency, and security assurance.',
    summary: 'Review hosting topology, resilience tiers, mutual NDA & security packs, and sandbox technical readiness.',
    highlights: ['Hosting & resilience', 'Security & compliance pack', 'API & integration readiness', 'Sandbox setup'],
    priorityOrder: ['DR-ROOM-07', 'DR-ROOM-08', 'DR-ROOM-12', 'DR-ROOM-04', 'DR-ROOM-09', 'DR-ROOM-10'],
  },
  {
    id: 'ops',
    label: 'Operations',
    headline: 'Straight-through processing, controls, and operational resilience.',
    summary: 'Inspect operational workflows, compliance checks, exception handling, and phased cutover milestones.',
    highlights: ['Operations journeys', 'Straight-through controls', 'Mutual delivery plan', 'Support & SLAs'],
    priorityOrder: ['DR-ROOM-02', 'DR-ROOM-10', 'DR-ROOM-04', 'DR-ROOM-07', 'DR-ROOM-08', 'DR-ROOM-09'],
  },
  {
    id: 'procurement',
    label: 'Procurement',
    headline: 'Transparent scope, commercial terms, and governed approvals.',
    summary: 'Compare commercial versions, hosting estimates, mutual NDA documentation, and contract clarifications.',
    highlights: ['Commercial proposal & terms', 'Hosting cost estimate', 'NDA & legal pack', 'Q&A audit trail'],
    priorityOrder: ['DR-ROOM-11', 'DR-ROOM-08', 'DR-ROOM-07', 'DR-ROOM-05', 'DR-ROOM-09', 'DR-ROOM-10'],
  },
];

interface ProductJourneyPreview {
  readonly id: 'digital-investment' | 'rm-advisory' | 'operations';
  readonly label: string;
  readonly tagline: string;
  readonly steps: readonly { readonly step: string; readonly detail: string }[];
  readonly proofPoints: readonly string[];
}

const PRODUCT_JOURNEYS: readonly ProductJourneyPreview[] = [
  {
    id: 'digital-investment',
    label: 'Digital investment',
    tagline: 'End-to-end digital onboarding, suitability profiling, and goal-based portfolio execution.',
    steps: [
      { step: '01 · Discover', detail: 'Co-branded wealth portal with instant goal simulation and risk profiling.' },
      { step: '02 · Assess', detail: 'Automated KYC, real-time regulatory suitability checks, and portfolio health diagnostics.' },
      { step: '03 · Invest', detail: 'One-tap multi-asset order execution with live holdings and performance attribution.' },
    ],
    proofPoints: ['Real-time suitability guardrails', 'Multi-currency asset coverage', 'Co-branded mobile & web UX'],
  },
  {
    id: 'rm-advisory',
    label: 'RM advisory',
    tagline: 'Unified relationship manager cockpit combining client 360, AI next-best-actions, and proposal packs.',
    steps: [
      { step: '01 · Prepare', detail: 'AI-synthesised client brief highlighting cash drag, drift alerts, and upcoming maturities.' },
      { step: '02 · Advise', detail: 'Interactive portfolio rebalancing with instant what-if stress testing and fee transparency.' },
      { step: '03 · Commit', detail: 'Compliant client proposal generation with digital consent capture and full audit log.' },
    ],
    proofPoints: ['Client 360 relationship view', 'Automated drift & rebalance alerts', 'Compliant advisory audit trail'],
  },
  {
    id: 'operations',
    label: 'Operations',
    tagline: 'Straight-through order routing, corporate actions, reconciliation, and regulatory reporting.',
    steps: [
      { step: '01 · Validate', detail: 'Pre-trade limit, mandate, and liquidity checks executed automatically in milliseconds.' },
      { step: '02 · Settle', detail: 'ISO 20022 / FIX custodian connectivity with automated break detection and exception queues.' },
      { step: '03 · Report', detail: 'Scheduled client statements, fee billing, and regulator-ready audit exports.' },
    ],
    proofPoints: ['99%+ straight-through processing', 'Automated break resolution', 'Regulator-ready audit evidence'],
  },
];

const EXPERIENCE_MAP = [
  { step: '01 · UNDERSTAND', title: 'Executive briefing', desc: 'Business ambition, transformation story & outcomes', screenId: 'DR-ROOM-01' },
  { step: '02 · DISCOVER', title: 'Solution landscape', desc: 'Selected products, capability map & architecture', screenId: 'DR-ROOM-03' },
  { step: '03 · EXPERIENCE', title: 'Product experience', desc: 'Interactive customer journeys & co-branded preview', screenId: 'DR-ROOM-02' },
  { step: '04 · EVALUATE', title: 'Requirements & fit', desc: 'Living RFP responses, fitment status & evidence', screenId: 'DR-ROOM-04' },
  { step: '05 · CONFIGURE', title: 'Scope & proposal', desc: 'Feature selection, hosting estimate & commercial terms', screenId: 'DR-ROOM-11' },
  { step: '06 · COLLABORATE', title: 'Evidence & Q&A', desc: 'Mutual plan, approved docs, Q&A & AI Concierge', screenId: 'DR-ROOM-09' },
] as const;

const rankWithOrder = (id: string, order: readonly string[]) => {
  const idx = order.indexOf(id);
  return idx >= 0 ? idx + 1 : (VALUE_ORDER.indexOf(id) + 20 || 99);
};

/**
 * DR-ROOM-01 Room home (also DR-HOM-01, the room's own page). Where every guest lands, whatever their role:
 * a note from the deal lead, what we heard, the next step from the plan, the pages this guest can open (in order
 * of value, their own work tagged), and our team. It is the hub: Read pages open from here, by the scope pack's menu rule.
 */
@Component({
  selector: 'dr-home',
  imports: [WcPageHeader, WcButton, RouterLink, TranslocoPipe, WcIcon, WcAvatar, WcStatusChip, WcSkeleton, WcState, WcDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../room/room.scss', './home.page.scss'],
  templateUrl: './home.page.html',
})
export class HomePage {
  private readonly api = inject(RoomApi);
  private readonly session = inject(WcSessionService);
  private readonly i18n = inject(TranslocoService);
  private readonly theme = inject(DsThemeService);
  protected readonly ctx = roomContext();
  protected readonly ROOM = ROOM;
  protected readonly arrow = LucideArrowRight;

  protected readonly room = signal<Room | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly today = computed(() => this.session.businessDate() ?? '');
  protected readonly buyerLenses = BUYER_LENSES;
  protected readonly activeLensId = signal<BuyerLensId>('sponsor');
  protected readonly activeLens = computed(() => BUYER_LENSES.find((l) => l.id === this.activeLensId()) ?? BUYER_LENSES[0]);
  protected readonly experienceMap = EXPERIENCE_MAP;
  protected readonly productJourneys = PRODUCT_JOURNEYS;
  protected readonly activeJourneyId = signal<ProductJourneyPreview['id']>('digital-investment');
  protected readonly activeJourney = computed(() => PRODUCT_JOURNEYS.find((j) => j.id === this.activeJourneyId()) ?? PRODUCT_JOURNEYS[0]);
  /** The guest's pages prioritised by the selected buyer lens (access permissions remain enforced separately). */
  protected readonly cards = computed(() => {
    const order = this.activeLens().priorityOrder;
    return [...this.ctx.pages()]
      .sort((a, b) => rankWithOrder(a.screenId, order) - rankWithOrder(b.screenId, order))
      .map((t) => ({ ...t, icon: ICONS[t.screenId] ?? LucideListChecks }));
  });
  protected readonly overdue = computed(() => {
    const n = this.room()?.nextStep;
    return !!n && isOverdue(n.due, this.today());
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const loaded = await firstValueFrom(this.api.getRoom(this.ctx.roomId()));
      this.room.set(loaded);
      this.theme.applyRoomBrand(loaded.brand);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected sideLabel(side: 'bank' | 'intellect'): string {
    return this.i18n.translate(side === 'bank' ? 'room.home.yourSide' : 'room.home.ourSide');
  }
}
