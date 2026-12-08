import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { RoomApi } from '@wc/api/lib/domains/room/room.api';
import type { RequirementArea, RequirementList } from '@wc/api/lib/domains/room/room.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import type { WcOption } from '@wc/ui/lib/core/types';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcSearchField } from '@wc/ui/lib/forms/search-field.component';
import { WcSegmented } from '@wc/ui/lib/forms/segmented.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { ROOM, fitSteps, roomContext } from './room-context';
import { SectionTabs } from './section-tabs.component';

type AreaFilter = RequirementArea | 'all';

/**
 * DR-ROOM-04 Your requirements and our fit. Summary first (how many answers, and how they score on the bank's own
 * scale: a thin segmented bar above a list that gives each code its count), then every shared requirement as a card
 * with the bank's code on it and our answer one tap away. Filters (area, code, search) live in the address so a link
 * from a journey or a colleague opens the same view.
 *
 * Only approved answers reach this page (the server publishes nothing else), and the technical evaluator's list and
 * summary are cut to technical lines on the server; the area filter is offered only where there is a choice.
 */
@Component({
  selector: 'dr-fit',
  imports: [WcPageHeader, WcSegmented, WcSearchField, WcSkeleton, WcState, WcButton, TranslocoPipe, SectionTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./room.scss', './fit.page.scss'],
  templateUrl: './fit.page.html',
})
export class FitPage {
  private readonly api = inject(RoomApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = roomContext();
  protected readonly ROOM = ROOM;

  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  protected readonly area = computed<AreaFilter>(() => {
    const a = this.params().get('area');
    return a === 'business' || a === 'technical' ? a : 'all';
  });
  protected readonly code = computed(() => this.params().get('code') ?? 'all');
  protected readonly q = computed(() => this.params().get('q') ?? '');

  protected readonly data = signal<RequirementList | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly open = signal<ReadonlySet<string>>(new Set());

  protected readonly steps = computed(() => fitSteps(this.data()?.scale ?? []));
  protected readonly technicalOnly = computed(() => (this.data()?.areas ?? []).length === 1);
  protected readonly areaOptions = computed<WcOption<AreaFilter>[]>(() => [
    { value: 'all', label: this.i18n.translate('room.fit.areaAll') },
    { value: 'business', label: this.i18n.translate('room.fit.areaBusiness') },
    { value: 'technical', label: this.i18n.translate('room.fit.areaTechnical') },
  ]);
  protected readonly codeOptions = computed<WcOption<string>[]>(() => [
    { value: 'all', label: this.i18n.translate('room.fit.codeAll') },
    ...(this.data()?.summary.byCode ?? []).filter((c) => c.count > 0).map((c) => ({ value: c.code, label: `${c.code} · ${c.label}` })),
  ]);
  /** The parts of the bar: codes with at least one answer, in the bank's order. */
  protected readonly parts = computed(() => {
    const s = this.data()?.summary;
    return s ? s.byCode.filter((c) => c.count > 0).map((c) => ({ ...c, share: (c.count / Math.max(s.total, 1)) * 100 })) : [];
  });
  protected readonly filtered = computed(() => this.area() !== 'all' || this.code() !== 'all' || !!this.q());

  constructor() {
    effect(() => {
      const query = { area: this.area(), code: this.code(), q: this.q() };
      untracked(() => void this.load(query));
    });
  }

  protected async load(f: { area: AreaFilter; code: string; q: string }): Promise<void> {
    if (!this.data()) this.state.set('loading');
    try {
      const next = await firstValueFrom(
        this.api.listRequirements(this.ctx.roomId(), {
          ...(f.area !== 'all' ? { area: f.area } : {}),
          ...(f.code !== 'all' ? { code: f.code } : {}),
          ...(f.q.length >= 2 ? { q: f.q } : {}),
        }),
      );
      this.data.set(next);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected retry(): void {
    void this.load({ area: this.area(), code: this.code(), q: this.q() });
  }

  protected setFilter(key: 'area' | 'code' | 'q', value: string | null): void {
    const v = !value || value === 'all' ? null : value;
    void this.router.navigate([], { queryParams: { [key]: v }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected clear(): void {
    void this.router.navigate([], { queryParams: { area: null, code: null, q: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  /** A bank reference carries dots (A.19); an element id should not. */
  protected answerId(ref: string): string {
    return `dr-ans-${ref.replace(/[^A-Za-z0-9_-]/g, '-')}`;
  }

  protected toggle(ref: string): void {
    this.open.update((s) => {
      const n = new Set(s);
      if (n.has(ref)) n.delete(ref);
      else n.add(ref);
      return n;
    });
  }
}
