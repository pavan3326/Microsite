import { WcLabelPipe } from '../core/text';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { RouterLink } from '@angular/router';
import { LucideCalendarPlus, LucideChevronDown, LucideChevronLeft, LucideChevronRight, LucideEllipsis, LucideSquarePen, LucideStickyNote } from '@lucide/angular';
import { WcButton } from '../actions/button.component';
import { WcIconButton } from '../actions/icon-button.component';
import { WcFavourite } from '../actions/menu.component';
import { WcBreakpoints } from '../core/breakpoints';
import { WcIcon } from '../core/icon.component';
import { WcMenuItem } from '../core/types';
import { WcAvatarGroup } from '../data/avatar.component';
import { WcStatusChip } from '../data/status-chip.component';
import { WcSkeleton } from '../feedback/skeleton.component';
import { WcBreadcrumbs, WcBreadcrumb } from '../navigation/breadcrumbs.component';
import { WcAlert, WcRecordAlerts } from './record-alerts.component';
import { WcStatusChipSet, WcStatusItem } from './status-chip-set.component';

export interface WcHouseholdSummary {
  name: string;
  /** Individual · Joint · Trust · Company … */
  type: string;
  adviser: string;
  members: { name: string }[];
}

/**
 * Where the record sits in the list it was opened from (04 NV-07, CR-F2-02): "3 of 25" with Previous and
 * Next links that follow that list's sort and filters. Null when the record was opened any other way.
 */
export interface WcRecordPosition {
  /** 1-based. */
  index: number;
  total: number;
  previous: string | null;
  next: string | null;
  /** The list's name for the accessible label, e.g. "Client book". */
  listLabel?: string;
}

/**
 * B9.1 Record header of the household record - identity (breadcrumb, H1 name, client
 * type, adviser, members), actions (next action as the one primary, Book meeting, Raise task,
 * Log note, More), the status chip set and the record alerts (most
 * severe first). The full header scrolls away and never changes size on scroll; once it has left the
 * view a fixed compact bar (identity, most severe status, primary action, More) fades in,
 * driven by an IntersectionObserver - so no scroll-linked layout change can loop. Below 1024 px the full
 * header shows identity and the most severe status with the rest behind "Details" (RS-08).
 * `--wc-record-header-height` is the pinned bar's height while shown, else 0.
 *
 * eMACH PMS, 6 Oct 2026: the lifecycle band and Present mode were removed with WealthConnect's UK components.
 * The household / adviser wording is listed in docs/dev/INDIA_CONFIG_BACKLOG.md.
 */
@Component({
  selector: 'wc-record-header',
  imports: [
    WcButton,
    WcIconButton,
    WcFavourite,
    RouterLink,
    WcIcon,
    WcAvatarGroup,
    WcStatusChip,
    WcBreadcrumbs,
    WcStatusChipSet,
    WcRecordAlerts,
    WcSkeleton,
    MatMenu,
    MatMenuItem,
    MatMenuTrigger,
    TranslocoPipe,
    WcLabelPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-record-header',
    '[class.is-narrow]': 'narrow()',
    '[attr.aria-label]': 'household().name',
  },
  templateUrl: './record-header.component.html',
  styleUrl: './record-header.component.scss',
})
export class WcRecordHeader {
  readonly household = input.required<WcHouseholdSummary>();
  readonly crumbs = input<WcBreadcrumb[]>([]);
  readonly statuses = input<WcStatusItem[]>([]);
  readonly alerts = input<WcAlert[]>([]);
  readonly nextAction = input<{ id: string; label: string } | null>(null);
  readonly moreActions = input<WcMenuItem[]>([]);
  readonly variant = input<'household' | 'onboarding-case'>('household');
  readonly loading = input<boolean>(false);
  readonly readOnly = input<boolean>(false);
  /**
   * Actions that stay available on a read-only header (CR-F2-02 (4)), e.g. a supervisor's section-specific
   * set; shown as ghost buttons.
   */
  readonly readOnlyActions = input<WcMenuItem[]>([]);
  /** Favourite star beside the name (PP-REC-01, CR-F2-02); null = no star. Optimistic: the host reverts on failure. */
  readonly favourite = input<boolean | null>(null);
  readonly favouriteChange = output<boolean>();
  /** "3 of 25" with Previous / Next (04 NV-07); null when not opened from a list. */
  readonly position = input<WcRecordPosition | null>(null);
  /** @deprecated No effect: the header no longer condenses on scroll (a separate compact bar pins instead). */
  readonly noCondense = input<boolean>(false);
  readonly action = output<string>();
  readonly alertAct = output<WcAlert>();
  readonly alertWhy = output<WcAlert>();

  private readonly bp = inject(WcBreakpoints);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly icons = {
    more: LucideEllipsis,
    meeting: LucideCalendarPlus,
    task: LucideSquarePen,
    note: LucideStickyNote,
    chevron: LucideChevronDown,
    previous: LucideChevronLeft,
    next: LucideChevronRight,
  };
  protected readonly detailsOpen = signal(false);
  /**
   * Condensed header (identity, stage, most severe status; the rest behind "Details"): below 1024 px wide,
   * and on short viewports such as a 1366 × 768 laptop, so the record's content starts above the fold.
   */
  protected readonly narrow = computed(() => this.bp.belowMd() || this.bp.short());
  /** True while the full header has scrolled out of view and the compact bar is pinned. */
  protected readonly pinned = signal(false);
  /** The compact bar is fixed; it is placed over this header's column. */
  protected readonly barBox = signal({ left: 0, width: 0 });
  /** The most severe status for the narrow header and the compact bar (ST-05 order). */
  protected readonly topStatus = computed(() => {
    const order = ['error', 'warning', 'pending', 'info', 'success', 'neutral'];
    const items = this.statuses().filter((s) => s.label);
    return [...items].sort((a, b) => order.indexOf(a.tone ?? 'neutral') - order.indexOf(b.tone ?? 'neutral'))[0];
  });

  private readonly full = viewChild<ElementRef<HTMLElement>>('full');
  private readonly bar = viewChild<ElementRef<HTMLElement>>('bar');

  constructor() {
    const destroyRef = inject(DestroyRef);
    const host = this.el.nativeElement;
    let io: IntersectionObserver | null = null;
    let observed: HTMLElement | null = null;

    const measure = () => {
      const r = host.getBoundingClientRect();
      this.barBox.set({ left: Math.round(r.left), width: Math.round(r.width) });
    };
    const publishHeight = () => {
      const h = this.pinned() ? (this.bar()?.nativeElement.offsetHeight ?? 0) : 0;
      document.documentElement.style.setProperty('--wc-record-header-height', `${h}px`);
    };

    // (Re)observe the full header whenever it is (re)rendered (loading -> loaded).
    afterRenderEffect(() => {
      const el = this.full()?.nativeElement ?? null;
      if (el === observed) {
        return;
      }
      io?.disconnect();
      observed = el;
      if (!el) {
        this.pinned.set(false);
        publishHeight();
        return;
      }
      // The visible area starts under the fixed/sticky app header.
      const topInset = parseFloat(getComputedStyle(this.bar()?.nativeElement ?? host).top) || 0;
      io = new IntersectionObserver(
        ([entry]) => {
          // Pinned only when the header's bottom edge is above the visible area (scrolled past, not below).
          const past = !entry.isIntersecting && entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? topInset) + 1;
          if (past !== this.pinned()) {
            measure();
            this.pinned.set(past);
            publishHeight();
          }
        },
        { root: null, rootMargin: `-${Math.round(topInset)}px 0px 0px 0px`, threshold: 0 },
      );
      io.observe(el);
    });

    afterNextRender(() => {
      measure();
      const ro = new ResizeObserver(measure);
      ro.observe(host);
      window.addEventListener('resize', measure, { passive: true });
      destroyRef.onDestroy(() => {
        ro.disconnect();
        window.removeEventListener('resize', measure);
      });
    });

    destroyRef.onDestroy(() => {
      io?.disconnect();
      document.documentElement.style.setProperty('--wc-record-header-height', '0px');
    });
  }
}
