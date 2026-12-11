import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { CommercialApi, CommercialRoomSummary, PriceBookRecord } from '@wc/api/lib/domains/commercial/commercial.api';
import type { CommercialProposal } from '@wc/api/lib/domains/commercial/commercial.models';
import type { FeatureBoard, InfrastructurePlan, Room } from '@wc/api/lib/domains/room/room.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { OpportunityContextBar } from '../pursuit/opportunity-context-bar.component';
import { commercialContext, commercialProblemText } from './commercial-context';

@Component({
  selector: 'ds-proposal-builder',
  imports: [FormsModule, RouterLink, TranslocoPipe, WcButton, WcSkeleton, WcState, WcPageHeader, OpportunityContextBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./commercial.scss'],
  templateUrl: './proposal-builder.page.html',
})
export class ProposalBuilderPage {
  private readonly api = inject(CommercialApi);
  private readonly route = inject(ActivatedRoute);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = commercialContext();
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly proposals = signal<readonly CommercialProposal[]>([]);
  protected readonly availableRooms = signal<readonly CommercialRoomSummary[]>([]);
  protected readonly selectedRoomId = signal('RM-AH-2027');
  protected readonly activePriceBook = signal<PriceBookRecord | null>(null);
  protected readonly selectedId = signal('');
  protected readonly room = signal<Room | null>(null);
  protected readonly board = signal<FeatureBoard | null>(null);
  protected readonly infrastructure = signal<InfrastructurePlan | null>(null);
  protected readonly validUntil = signal('2027-02-14');
  protected readonly discountPct = signal(0);
  protected readonly assumptions = signal('Scope reflects the current Deal Room selection.\nInfrastructure estimate reflects the current hosting and resilience choices.');
  protected readonly busy = signal(false);
  protected readonly message = signal('');

  constructor() {
    const queryRoom = this.route.snapshot.queryParamMap.get('room');
    if (queryRoom) this.selectedRoomId.set(queryRoom);
    void this.load();
  }

  protected get current(): CommercialProposal | null {
    return this.proposals().find((p) => p.id === this.selectedId()) ?? this.proposals()[0] ?? null;
  }
  protected get selectedRoomSummary(): CommercialRoomSummary | null {
    return this.availableRooms().find((r) => r.roomId === this.selectedRoomId()) ?? null;
  }
  protected get canEdit(): boolean { return this.ctx.hasRole('COM'); }
  protected money(value: number, currency = this.current?.currency ?? this.infrastructure()?.estimate.currency ?? 'GBP'): string {
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value);
  }
  protected infrastructureBase(proposal: CommercialProposal): number {
    const featureAddOns = proposal.features.reduce((sum, feature) => sum + feature.price, 0);
    return proposal.monthlyHosting * 12 + proposal.annualPlatform + proposal.implementationOnce - featureAddOns;
  }
  protected async load(): Promise<void> {
    this.state.set('loading');
    this.error.set('');
    try {
      const [list, roomsRes, books] = await Promise.all([
        firstValueFrom(this.api.listProposals()),
        firstValueFrom(this.api.listRooms()).catch(() => ({ items: [] as CommercialRoomSummary[] })),
        firstValueFrom(this.api.listPriceBooks()).catch(() => ({ items: [] as PriceBookRecord[] })),
      ]);
      this.proposals.set(list.items);
      this.availableRooms.set(roomsRes.items);
      const chosenRoom = roomsRes.items.some((r) => r.roomId === this.selectedRoomId())
        ? this.selectedRoomId()
        : (roomsRes.items[0]?.roomId ?? 'RM-AH-2027');
      this.selectedRoomId.set(chosenRoom);
      const scope = await firstValueFrom(this.api.roomScope(chosenRoom));
      this.activePriceBook.set(books.items[0] ?? null);
      this.room.set(scope.room);
      this.board.set(scope.board);
      this.infrastructure.set(scope.infrastructure);
      const matchingProposal = list.items.find((p) => p.roomId === chosenRoom) ?? list.items[0];
      this.selectedId.set(matchingProposal?.id ?? '');
      if (matchingProposal) this.fill(matchingProposal);
      this.state.set('ready');
    } catch (e) {
      this.error.set(commercialProblemText(e, this.i18n.translate('commercial.common.loadError')));
      this.state.set('error');
    }
  }
  protected async selectRoom(roomId: string): Promise<void> {
    if (!roomId || roomId === this.selectedRoomId()) return;
    this.selectedRoomId.set(roomId);
    this.busy.set(true);
    this.error.set('');
    try {
      const scope = await firstValueFrom(this.api.roomScope(roomId));
      this.room.set(scope.room);
      this.board.set(scope.board);
      this.infrastructure.set(scope.infrastructure);
      const matching = this.proposals().find((p) => p.roomId === roomId);
      if (matching) {
        this.selectedId.set(matching.id);
        this.fill(matching);
      }
    } catch (e) {
      this.error.set(commercialProblemText(e, this.i18n.translate('commercial.common.loadError')));
    } finally {
      this.busy.set(false);
    }
  }
  protected select(id: string): void {
    this.selectedId.set(id);
    const proposal = this.proposals().find((p) => p.id === id);
    if (proposal) this.fill(proposal);
  }
  private fill(proposal: CommercialProposal): void {
    this.validUntil.set(proposal.validUntil);
    this.discountPct.set(proposal.discountPct);
    this.assumptions.set(proposal.assumptions.join('\n'));
  }
  protected async create(): Promise<void> {
    const room = this.room();
    const board = this.board();
    const infra = this.infrastructure();
    if (!room || !board || !infra || this.busy() || !this.canEdit) return;
    this.busy.set(true);
    this.message.set('');
    try {
      const picked = new Set(board.selection.featureIds);
      const optionalRate = this.activePriceBook()?.optionalFeatureAnnual ?? 18000;
      const features = board.items.filter((item) => item.kind === 'platform' || picked.has(item.id)).map((item) => ({
        id: item.id, name: item.name, kind: item.kind, weeks: item.weeks,
        // Optional implementation work is priced from the active product-line price book; platform scope is included.
        price: item.kind === 'optional' ? optionalRate : 0,
      }));
      const proposal = await firstValueFrom(this.api.createProposal({
        roomId: room.id,
        roomName: room.bank,
        currency: infra.estimate.currency,
        features,
        infrastructure: {
          monthlyHosting: infra.estimate.monthlyHosting,
          annualPlatform: infra.estimate.annualPlatform,
          implementationOnce: infra.estimate.implementationOnce,
          region: infra.choices.region,
        },
      }));
      this.proposals.update((items) => [proposal, ...items]);
      this.selectedId.set(proposal.id);
      this.fill(proposal);
      this.message.set(this.i18n.translate('commercial.proposal.created'));
    } catch (e) {
      this.error.set(commercialProblemText(e, this.i18n.translate('commercial.common.saveError')));
    } finally { this.busy.set(false); }
  }
  protected async saveTerms(): Promise<void> {
    const proposal = this.current;
    if (!proposal || this.busy() || !this.canEdit) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const updated = await firstValueFrom(this.api.updateProposal(proposal.id, proposal.version, {
        validUntil: this.validUntil(),
        discountPct: Number(this.discountPct()),
        assumptions: this.assumptions().split('\n').map((line) => line.trim()).filter(Boolean),
      }));
      this.replace(updated);
      this.message.set(this.i18n.translate('commercial.proposal.saved'));
    } catch (e) {
      this.error.set(commercialProblemText(e, this.i18n.translate('commercial.common.saveError')));
    } finally { this.busy.set(false); }
  }
  protected exportPrintable(): void {
    const p = this.current;
    if (!p || typeof document === 'undefined') return;
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const rows = p.features.map((f) =>
      `<tr><td>${esc(f.name)}</td><td>${esc(f.kind)}</td><td>${f.weeks} wks</td><td style="text-align:right">${esc(this.money(f.price, p.currency))}</td></tr>`,
    ).join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Commercial Proposal — ${esc(p.roomName)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:820px;margin:32px auto;color:#111}h1{margin:0 0 4px}table{width:100%;border-collapse:collapse;margin:16px 0}th,td{border-bottom:1px solid #ddd;padding:8px;text-align:left}.tot{font-size:1.25rem;font-weight:700}</style>
</head><body><h1>Commercial Proposal — ${esc(p.roomName)}</h1>
<p>Proposal ${esc(p.id)} (v${p.version}) · Valid until ${esc(p.validUntil)} · Discount ${p.discountPct}%</p>
<table><thead><tr><th>Feature</th><th>Type</th><th>Delivery</th><th style="text-align:right">Annual</th></tr></thead><tbody>${rows}</tbody></table>
<p class="tot">Year-One Total: ${esc(this.money(p.yearOneTotal, p.currency))}</p>
<h3>Commercial Assumptions</h3><ul>${p.assumptions.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${p.id}-proposal.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.message.set(`Exported printable proposal ${p.id}-proposal.html.`);
  }
  private replace(updated: CommercialProposal): void {
    this.proposals.update((items) => items.map((item) => item.id === updated.id ? updated : item));
  }
}
