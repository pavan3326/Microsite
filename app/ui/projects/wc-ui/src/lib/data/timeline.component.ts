import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, input, model, output, signal } from '@angular/core';
import {
  LucideCalendar,
  LucideCircleCheck,
  LucideEyeOff,
  LucideFlag,
  LucideMail,
  LucidePaperclip,
  LucideSettings,
  LucideStickyNote,
} from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { WcIconRef } from '../core/types';
import { calendarDaysBetween, formatDate, formatFeedTime, formatTime } from '../format/format';
import { WcAvatar } from './avatar.component';
import { WcChip } from './chip.component';
import { WcSearchField } from '../forms/search-field.component';

export type WcActivityType = 'note' | 'email' | 'task' | 'meeting' | 'stage' | 'system';

export interface WcActivity {
  id: string;
  type: WcActivityType;
  title: string;
  at: Date | string;
  /** Person name; absent = "System". */
  author?: string;
  body?: string;
  attachments?: string[];
  internal?: boolean;
  edited?: boolean;
  /** With `openable`, false hides this entry's Open action (an entry with nothing to open). */
  openable?: boolean;
}

/** `label` is a text key (wc.json). */
const TYPE_META: Record<WcActivityType, { label: string; icon: WcIconRef }> = {
  note: { label: 'wc.timeline.type.note', icon: LucideStickyNote },
  email: { label: 'wc.timeline.type.email', icon: LucideMail },
  task: { label: 'wc.timeline.type.task', icon: LucideCircleCheck },
  meeting: { label: 'wc.timeline.type.meeting', icon: LucideCalendar },
  stage: { label: 'wc.timeline.type.stage', icon: LucideFlag },
  system: { label: 'wc.timeline.type.system', icon: LucideSettings },
};

/**
 * B9.19 Timeline / activity feed: newest first, grouped by day ("Today", "Yesterday",
 * "12 Sep 2026"); type filter chips (System events off by default); human entries Aurum, system
 * entries Slate; bodies clamp to 3 lines with "Show more"; "Load more" at the end; internal
 * entries carry the internal icon. Optional (CR-F2-03): an "Open" action per entry (`openable`,
 * `(open)`), a quick search over title, text and person (`searchable`, two-way `query`), and
 * `serverSide` mode, where the host applies the search and type filters on the server (and can keep
 * them in the URL through the two-way `types` and `query`) and pages with `hasMore` / `(loadMore)`.
 */
@Component({
  selector: 'wc-timeline',
  imports: [WcIcon, WcAvatar, WcChip, WcSearchField, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './timeline.component.html',
  styleUrl: './timeline.component.scss',
})
export class WcTimeline {
  readonly entries = input.required<WcActivity[]>();
  readonly types = model<WcActivityType[]>(['note', 'email', 'task', 'meeting', 'stage']);
  readonly hasMore = input<boolean>(false);
  readonly showFilters = input<boolean>(true);
  readonly now = input<Date>(new Date());
  /**
   * Fix wave 6c (M-ORD-17; orders.md 7 point 4 "grouped by business date ('Today, 6 Oct 2026')"): Today and Yesterday
   * also carry the date, in sentence case, for a record whose day matters (an audit trail).
   */
  readonly datedGroups = input<boolean>(false);
  /** Show an "Open" action on each entry; it emits `open` with the entry. */
  readonly openable = input<boolean>(false);
  /** Show the quick search (title, text, person). */
  readonly searchable = input<boolean>(false);
  /** The search text (two-way, so a host can keep it in the URL). */
  readonly query = model<string>('');
  /** The host filters and pages on the server: entries are shown as given, newest first. */
  readonly serverSide = input<boolean>(false);
  readonly loadMore = output<void>();
  readonly open = output<WcActivity>();

  protected readonly expanded = signal<Set<string>>(new Set());
  protected readonly allTypes = Object.keys(TYPE_META) as WcActivityType[];
  protected readonly meta = TYPE_META;
  protected readonly internalIcon = LucideEyeOff;
  protected readonly clipIcon = LucidePaperclip;

  protected readonly visible = computed(() => {
    const server = this.serverSide();
    const q = this.query().trim().toLowerCase();
    const matches = (e: WcActivity) => !q || [e.title, e.body ?? '', e.author ?? ''].some((v) => v.toLowerCase().includes(q));
    return this.entries()
      .filter((e) => (server || (this.types().includes(e.type) && matches(e))))
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  });

  /** Server-side: the host's filters narrow the result, so an empty result is "no match", not "no activity yet". */
  protected readonly filteredEmpty = computed(
    () => this.serverSide() && (!!this.query().trim() || [...this.types()].sort().join() !== ['email', 'meeting', 'note', 'stage', 'task'].join()),
  );

  protected readonly groups = computed(() => {
    // `key` is a text key for Today / Yesterday; other days show the formatted date as `label`.
    const out: { label: string; key: string; date: string; items: WcActivity[] }[] = [];
    for (const e of this.visible()) {
      const diff = calendarDaysBetween(e.at, this.now());
      const key = diff === 0 ? 'wc.timeline.today' : diff === 1 ? 'wc.timeline.yesterday' : '';
      const label = key || formatDate(e.at);
      const last = out[out.length - 1];
      if (last && last.label === label) {
        last.items.push(e);
      } else {
        out.push({ label, key, date: this.datedGroups() && key ? formatDate(e.at) : '', items: [e] });
      }
    }
    return out;
  });

  protected toggleType(t: WcActivityType): void {
    const cur = this.types();
    this.types.set(cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]);
  }

  protected clearFilters(): void {
    this.types.set(['note', 'email', 'task', 'meeting', 'stage']);
    this.query.set('');
  }

  protected toggleBody(id: string): void {
    this.expanded.update((s) => {
      const n = new Set(s);
      if (n.has(id)) {
        n.delete(id);
      } else {
        n.add(id);
      }
      return n;
    });
  }

  protected time(e: WcActivity): string {
    return formatTime(e.at);
  }

  protected full(e: WcActivity): string {
    return formatFeedTime(e.at, this.now());
  }

  protected iso(e: WcActivity): string {
    return new Date(e.at).toISOString();
  }
}
