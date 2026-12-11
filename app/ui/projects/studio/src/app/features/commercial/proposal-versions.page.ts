import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe, LowerCasePipe } from '@angular/common';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { CommercialApi, CommercialRoomSummary } from '@wc/api/lib/domains/commercial/commercial.api';
import type { CommercialProposal } from '@wc/api/lib/domains/commercial/commercial.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { OpportunityContextBar } from '../pursuit/opportunity-context-bar.component';
import { commercialContext, commercialProblemText } from './commercial-context';

@Component({
  selector: 'ds-proposal-versions',
  imports: [FormsModule, DatePipe, LowerCasePipe, TranslocoPipe, WcButton, WcSkeleton, WcState, WcPageHeader, OpportunityContextBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./commercial.scss'],
  templateUrl: './proposal-versions.page.html',
})
export class ProposalVersionsPage {
  private readonly api = inject(CommercialApi);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = commercialContext();
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly proposals = signal<readonly CommercialProposal[]>([]);
  protected readonly rooms = signal<readonly CommercialRoomSummary[]>([]);
  protected readonly selectedId = signal('');
  protected readonly clause = signal('');
  protected readonly original = signal('');
  protected readonly proposed = signal('');
  protected readonly rationale = signal('');
  protected readonly decisionNotes = signal<Record<string, string>>({});
  protected readonly busy = signal(false);
  constructor() { void this.load(); }
  protected get current(): CommercialProposal | null { return this.proposals().find((p) => p.id === this.selectedId()) ?? this.proposals()[0] ?? null; }
  protected get currentOpportunityRef(): string | null {
    const roomId = this.current?.roomId;
    if (!roomId) return null;
    return this.rooms().find((r) => r.roomId === roomId)?.opportunityRef ?? null;
  }
  protected get canRedline(): boolean { return this.ctx.hasRole('LEG'); }
  protected get canResolveRedline(): boolean { return this.ctx.hasRole('LEG') || this.ctx.hasRole('COM'); }
  protected noteFor(redlineId: string): string { return this.decisionNotes()[redlineId] ?? ''; }
  protected setNoteFor(redlineId: string, value: string): void {
    this.decisionNotes.update((m) => ({ ...m, [redlineId]: value }));
  }
  protected async load(): Promise<void> {
    this.state.set('loading'); this.error.set('');
    try {
      const [result, roomsRes] = await Promise.all([
        firstValueFrom(this.api.listProposals()),
        firstValueFrom(this.api.listRooms()).catch(() => ({ items: [] as CommercialRoomSummary[] })),
      ]);
      this.proposals.set(result.items);
      this.rooms.set(roomsRes.items);
      this.selectedId.set(result.items[0]?.id ?? '');
      this.state.set('ready');
    } catch (e) { this.error.set(commercialProblemText(e, this.i18n.translate('commercial.common.loadError'))); this.state.set('error'); }
  }
  protected select(id: string): void { this.selectedId.set(id); }
  protected async addRedline(): Promise<void> {
    const p = this.current;
    if (!p || this.busy() || !this.canRedline) return;
    this.busy.set(true); this.error.set('');
    try {
      const updated = await firstValueFrom(this.api.addRedline(p.id, p.version, { clause: this.clause(), original: this.original(), proposed: this.proposed(), rationale: this.rationale() }));
      this.proposals.update((rows) => rows.map((row) => row.id === updated.id ? updated : row));
      this.clause.set(''); this.original.set(''); this.proposed.set(''); this.rationale.set('');
      this.notice.set(this.i18n.translate('commercial.versions.redlineAdded'));
    } catch (e) { this.error.set(commercialProblemText(e, this.i18n.translate('commercial.common.saveError'))); }
    finally { this.busy.set(false); }
  }
  protected async resolveRedline(redlineId: string, decision: 'accept' | 'reject'): Promise<void> {
    const p = this.current;
    if (!p || this.busy() || !this.canResolveRedline) return;
    this.busy.set(true); this.error.set('');
    try {
      const note = this.noteFor(redlineId).trim();
      const updated = await firstValueFrom(this.api.resolveRedline(p.id, redlineId, p.version, decision, note || undefined));
      this.proposals.update((rows) => rows.map((row) => row.id === updated.id ? updated : row));
      this.setNoteFor(redlineId, '');
      this.notice.set(`Redline ${redlineId} ${decision === 'accept' ? 'accepted' : 'rejected'}.`);
    } catch (e) { this.error.set(commercialProblemText(e, this.i18n.translate('commercial.common.saveError'))); }
    finally { this.busy.set(false); }
  }
  protected money(p: CommercialProposal, value: number): string {
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency: p.currency, maximumFractionDigits: 0 }).format(value);
  }
}
