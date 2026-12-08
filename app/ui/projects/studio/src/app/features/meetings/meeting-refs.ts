import { Injectable, inject, signal } from '@angular/core';
import { MeetingApi } from '@wc/api/lib/domains/meeting/meeting.api';
import type { ConfigList, DealTeamMember } from '@wc/api/lib/domains/meeting/meeting.models';
import { firstValueFrom } from 'rxjs';

export type MeetingListId = 'MEETING_TYPE' | 'MEETING_VISIBILITY' | 'ACTION_STATUS' | 'MINUTES_SOURCE';

/** The lists every meeting screen uses, fetched together the first time any of them is needed. */
export const MEETING_LISTS: readonly MeetingListId[] = ['MEETING_TYPE', 'MEETING_VISIBILITY', 'ACTION_STATUS', 'MINUTES_SOURCE'];

/** A code read as words, only while its list has not arrived ("SOLUTION_REVIEW" -> "Solution review"). */
export function codeAsWords(code: string): string {
  const t = code.replace(/_+/g, ' ').trim().toLowerCase();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : code;
}

/**
 * The deal team and the meeting lists, from the service (8 Dec 2026): `GET /bids/{ref}/team` and `GET /lists/{code}`.
 * The stand-in serves the same calls from the service's own seed, so neither is a copy in the web app any more.
 *
 * Kept per browser tab in signals, so templates that read `label()` or `team()` update when the answer arrives. A
 * failed call leaves the list empty and is tried again on the next page that needs it.
 */
@Injectable({ providedIn: 'root' })
export class MeetingRefs {
  private readonly api = inject(MeetingApi);
  private readonly teams = signal<Readonly<Record<string, readonly DealTeamMember[]>>>({});
  private readonly lists = signal<Readonly<Record<string, ConfigList>>>({});
  private readonly asked = new Map<string, Promise<unknown>>();

  /** The deal team by name, as the service lists it; empty until it arrives. */
  team(deal: string): readonly DealTeamMember[] {
    return this.teams()[deal] ?? [];
  }

  /** One list's label for a code. The code in words while the list is on its way. */
  label(list: MeetingListId, code: string | undefined | null): string {
    if (!code) return '';
    return this.lists()[list]?.values.find((v) => v.code === code)?.label ?? codeAsWords(code);
  }

  options(list: MeetingListId): { value: string; label: string }[] {
    return (this.lists()[list]?.values ?? []).map((v) => ({ value: v.code, label: v.label }));
  }

  /** Fetches the deal's team (once per tab, again after a failure). */
  loadTeam(deal: string): Promise<readonly DealTeamMember[]> {
    const key = `team:${deal}`;
    if (this.teams()[deal]) return Promise.resolve(this.teams()[deal]);
    if (!this.asked.has(key)) {
      const p = firstValueFrom(this.api.team(deal))
        .then((page) => {
          this.teams.update((t) => ({ ...t, [deal]: page.items }));
          return page.items;
        })
        .catch(() => {
          this.asked.delete(key);
          return [] as readonly DealTeamMember[];
        });
      this.asked.set(key, p);
    }
    return this.asked.get(key) as Promise<readonly DealTeamMember[]>;
  }

  /** Fetches the four meeting lists (once per tab, again after a failure). */
  loadLists(): Promise<void> {
    const missing = MEETING_LISTS.filter((l) => !this.lists()[l] && !this.asked.has(`list:${l}`));
    for (const l of missing) {
      const key = `list:${l}`;
      this.asked.set(
        key,
        firstValueFrom(this.api.list(l))
          .then((list) => this.lists.update((all) => ({ ...all, [l]: list })))
          .catch(() => this.asked.delete(key)),
      );
    }
    return Promise.all(MEETING_LISTS.map((l) => this.asked.get(`list:${l}`))).then(() => undefined);
  }

  /** Both, for a page that shows the deal's people and its meeting codes. */
  load(deal: string): Promise<void> {
    return Promise.all([this.loadTeam(deal), this.loadLists()]).then(() => undefined);
  }
}
