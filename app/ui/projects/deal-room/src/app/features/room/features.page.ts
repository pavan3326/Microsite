import { LowerCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LucideCheck } from '@lucide/angular';
import { RoomApi } from '@wc/api/lib/domains/room/room.api';
import type { Feature, FeatureBoard, FeatureScope } from '@wc/api/lib/domains/room/room.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcIcon } from '@wc/ui/lib/core/icon.component';
import { WcBanner } from '@wc/ui/lib/feedback';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { WcDateTimePipe } from '@wc/ui/lib/format/pipes';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { ROOM, problemCode, roomContext } from './room-context';
import { SectionTabs } from './section-tabs.component';

/** Picking a feature also picks every optional feature it needs, all the way down. Exported for the unit tests. */
export function withNeeds(ids: readonly string[], id: string, items: readonly Feature[]): string[] {
  const out = new Set(ids);
  const add = (f: string) => {
    const feat = items.find((x) => x.id === f);
    if (!feat || feat.kind !== 'optional' || out.has(f)) return;
    out.add(f);
    feat.requires.forEach(add);
  };
  const feat = items.find((x) => x.id === id);
  if (feat) {
    out.add(id);
    feat.requires.forEach(add);
  }
  return [...out];
}

/** Dropping a feature also drops every picked feature that needs it, all the way up. Exported for the unit tests. */
export function withoutDependents(ids: readonly string[], id: string, items: readonly Feature[]): string[] {
  const out = new Set(ids);
  const drop = (f: string) => {
    if (!out.delete(f)) return;
    items.filter((x) => out.has(x.id) && x.requires.includes(f)).forEach((x) => drop(x.id));
  };
  drop(id);
  return [...out];
}

/**
 * DR-ROOM-05 Choose features. The scope sits on top (features in scope, the shared requirements they answer, the
 * indicative weeks to go live) and moves with every pick; the catalogue follows, grouped. Platform features are
 * always in. A pick saves at once (the selection is the buying team's own live record); a feature's needs come with
 * it and a toast says so. The business evaluator picks; the sponsor sees the same page read-only.
 */
@Component({
  selector: 'dr-features',
  imports: [WcPageHeader, WcSkeleton, WcState, WcBanner, WcButton, WcIcon, TranslocoPipe, WcDateTimePipe, LowerCasePipe, SectionTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./room.scss', './features.page.scss'],
  templateUrl: './features.page.html',
})
export class FeaturesPage {
  private readonly api = inject(RoomApi);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = roomContext();
  protected readonly ROOM = ROOM;
  protected readonly check = LucideCheck;

  protected readonly board = signal<FeatureBoard | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly saving = signal(false);
  /** The scope before the last change, so the tiles can say how far it moved. */
  protected readonly before = signal<FeatureScope | null>(null);
  protected readonly status = signal('');

  protected readonly canEdit = computed(() => this.board()?.access.selection === 'edit');
  protected readonly picked = computed(() => new Set(this.board()?.selection.featureIds ?? []));
  protected readonly groups = computed(() => {
    const b = this.board();
    if (!b) return [];
    return b.groups.map((g) => ({ ...g, items: b.items.filter((f) => f.group === g.id) })).filter((g) => g.items.length);
  });
  protected readonly coveredPct = computed(() => {
    const s = this.board()?.scope;
    return s && s.shared ? Math.round((s.covered / s.shared) * 100) : 0;
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    if (!this.board()) this.state.set('loading');
    try {
      this.board.set(await firstValueFrom(this.api.getFeatures(this.ctx.roomId())));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected inScope(f: Feature): boolean {
    return f.kind === 'platform' || this.picked().has(f.id);
  }

  /** What an optional feature needs that is not already in every scope (platform features always are). */
  protected optionalNeeds(f: Feature): Feature[] {
    const items = this.board()?.items ?? [];
    return f.requires.map((id) => items.find((x) => x.id === id)).filter((x): x is Feature => !!x && x.kind === 'optional');
  }

  protected needsNames(f: Feature): string {
    return this.optionalNeeds(f).map((x) => x.name).join(', ');
  }

  protected delta(key: 'features' | 'weeks' | 'covered'): number {
    const b = this.before();
    const now = this.board()?.scope;
    return b && now ? now[key] - b[key] : 0;
  }

  protected signed(n: number): string {
    return n > 0 ? `+${n}` : `${n}`;
  }

  protected async toggle(f: Feature): Promise<void> {
    const b = this.board();
    if (!b || !this.canEdit() || f.kind !== 'optional' || this.saving()) return;
    const was = b.selection.featureIds;
    const on = !this.picked().has(f.id);
    const next = on ? withNeeds(was, f.id, b.items) : withoutDependents(was, f.id, b.items);
    const name = (id: string) => b.items.find((x) => x.id === id)?.name ?? id;
    const extra = (on ? next.filter((id) => !was.includes(id)) : was.filter((id) => !next.includes(id))).filter((id) => id !== f.id);
    // Optimistic: the box moves at once; the scope follows the server's answer.
    this.board.set({ ...b, selection: { ...b.selection, featureIds: next } });
    this.saving.set(true);
    this.status.set(this.i18n.translate('room.common.saving'));
    try {
      const saved = await firstValueFrom(this.api.updateSelection(this.ctx.roomId(), b.selection.version, next));
      this.before.set(b.scope);
      this.board.set(saved);
      this.status.set(this.i18n.translate('room.common.saved'));
      if (extra.length) {
        this.toast.show({
          tone: 'info',
          message: this.i18n.translate(on ? 'room.features.alsoAdded' : 'room.features.alsoRemoved', { names: extra.map(name).join(', ') }),
        });
      }
    } catch (e) {
      this.board.set(b);
      this.status.set('');
      const stale = problemCode(e) === 'VERSION-STALE';
      this.toast.show({ tone: 'error', message: this.i18n.translate(stale ? 'room.features.stale' : 'room.features.failed') });
      if (stale) void this.load();
    } finally {
      this.saving.set(false);
    }
  }
}
