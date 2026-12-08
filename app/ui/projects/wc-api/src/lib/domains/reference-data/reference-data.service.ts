import { Injectable, Pipe, PipeTransform, Signal, computed, inject, signal } from '@angular/core';
import { WcBusinessDateService } from '@wc/core';
import { ReferenceDataApi } from './reference-data.api';
import { ReferenceItem, ReferenceList } from './reference-data.models';

export interface RefOption {
  value: string;
  label: string;
}

/**
 * Value lists for the UI (Workstream WS-02). Screens never hard-code a list: they ask for it by id and
 * show the codes' labels through this cache. Lists load once per session, together, on first use.
 *
 *   readonly types = this.ref.options('desk.OrderType');
 *   {{ row.type | refLabel: 'desk.OrderType' }}
 */
@Injectable({ providedIn: 'root' })
export class WcReferenceData {
  private readonly api = inject(ReferenceDataApi);
  private readonly businessDate = inject(WcBusinessDateService, { optional: true });
  private readonly lists = signal<ReadonlyMap<string, ReferenceList>>(new Map());
  private readonly requested = new Set<string>();
  private pending: string[] = [];
  private flushQueued = false;

  /** Loads lists ahead of use (route resolvers or store init); batched into one request. */
  load(...listIds: string[]): void {
    for (const id of listIds) {
      if (this.requested.has(id)) continue;
      this.requested.add(id);
      this.pending.push(id);
    }
    if (this.pending.length && !this.flushQueued) {
      this.flushQueued = true;
      queueMicrotask(() => this.flush());
    }
  }

  /** Selectable options: active and effective today, in maintained order. */
  options(listId: string, opts: { parentCode?: string; include?: string } = {}): Signal<RefOption[]> {
    this.load(listId);
    return computed(() => {
      const today = this.today();
      const items = this.lists().get(listId)?.items ?? [];
      return items
        .filter((i) => (opts.include !== undefined && i.code === opts.include) || isSelectable(i, today))
        .filter((i) => opts.parentCode === undefined || i.parentCode === opts.parentCode)
        .map((i) => ({ value: i.code, label: i.label }));
    });
  }

  /** The label for a stored code (retired values still display). Falls back to the code until the list loads. */
  label(listId: string, code: string | null | undefined): string {
    if (code === null || code === undefined || code === '') return '';
    this.load(listId);
    return this.lists().get(listId)?.items.find((i) => i.code === code)?.label ?? code;
  }

  /** Whether a list has loaded (for skeletons on list-driven controls). */
  loaded(listId: string): Signal<boolean> {
    this.load(listId);
    return computed(() => this.lists().has(listId));
  }

  private flush(): void {
    const ids = this.pending;
    this.pending = [];
    this.flushQueued = false;
    this.api.getLists(ids).subscribe({
      next: (res) => {
        const next = new Map(this.lists());
        for (const l of res.lists) next.set(l.listId, l);
        this.lists.set(next);
      },
      error: () => ids.forEach((id) => this.requested.delete(id)),
    });
  }

  private today(): string {
    return this.businessDate?.businessDate?.() ?? new Date().toISOString().slice(0, 10);
  }
}

function isSelectable(i: ReferenceItem, today: string): boolean {
  return i.active && (!i.effectiveFrom || i.effectiveFrom <= today) && (!i.effectiveTo || i.effectiveTo >= today);
}

/** `{{ code | refLabel: 'domain.List' }}` — the maintained label for a stored code. */
@Pipe({ name: 'refLabel', pure: false })
export class RefLabelPipe implements PipeTransform {
  private readonly ref = inject(WcReferenceData);
  transform(code: string | null | undefined, listId: string): string {
    return this.ref.label(listId, code);
  }
}
