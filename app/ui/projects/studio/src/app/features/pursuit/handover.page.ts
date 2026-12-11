import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HandoverApi } from '@wc/api/lib/domains/handover/handover.api';
import type { SolutionBaseline } from '@wc/api/lib/domains/handover/handover.models';
import { PursuitApi } from '@wc/api/lib/domains/pursuit/pursuit.api';
import type { HandoverChecklistItem, HandoverRecord } from '@wc/api/lib/domains/pursuit/pursuit.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { formatDateTime } from '@wc/ui/lib/format/format';
import { firstValueFrom } from 'rxjs';
import { OfflineUploadPanel } from '../../shared/offline-upload-panel.component';
import { commercialProblemText } from '../commercial/commercial-context';

/** DS-SEL-08 — Delivery handover: baseline the accepted scope, commercial terms, and security pack for implementation. */
@Component({
  selector: 'ds-handover',
  imports: [FormsModule, WcButton, WcSkeleton, WcState, WcPageHeader, OfflineUploadPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./pursuit.scss'],
  template: `
    <div class="ps-page">
      <wc-page-header
        title="Delivery handover"
        description="Lock the accepted Deal Room scope, commercial baseline, and security pack before implementation kickoff." />

      @if (state() === 'loading') {
        <wc-skeleton preset="list" [rows]="5" />
      } @else if (state() === 'error') {
        <wc-state variant="error" heading="Could not load handovers" [body]="error()" />
      } @else if (!items().length) {
        <wc-state variant="empty" heading="No deals ready for handover" body="Opportunities in Proposal, Negotiation, or Won stages appear here." />
      } @else {
        <div class="ps-grid-2">
          <section class="ps-card">
            <h2 class="ps-h2">Eligible opportunities</h2>
            <div class="ps-list">
              @for (item of items(); track item.opportunityRef) {
                <button type="button" class="ps-item ps-item--btn" [class.ps-item--active]="item.opportunityRef === selectedRef()" (click)="select(item)">
                  <div class="ps-row">
                    <strong>{{ item.accountName }}</strong>
                    <span class="ps-pill" [class.ps-pill--pass]="item.status === 'baselined'">{{ item.status }}</span>
                  </div>
                  <div class="ps-small">{{ item.opportunityRef }} · {{ item.topic }} · {{ item.stage }}</div>
                </button>
              }
            </div>
          </section>

          @if (current(); as h) {
            <section class="ps-card">
              <div class="ps-row">
                <div>
                  <h2 class="ps-h2">{{ h.accountName }}</h2>
                  <p class="ps-small">{{ h.opportunityRef }} · {{ h.topic }}</p>
                </div>
                <span class="ps-pill" [class.ps-pill--pass]="h.status === 'baselined'">{{ h.status }}</span>
              </div>

              <div class="ps-metrics">
                <div class="ps-metric">
                  <span class="ps-metric__label">Stage / Outcome</span>
                  <strong class="ps-metric__value">{{ h.stage }} ({{ h.outcome }})</strong>
                </div>
                <div class="ps-metric">
                  <span class="ps-metric__label">Commercial baseline</span>
                  <strong class="ps-metric__value">{{ money(h.contractValue ?? 0, h.currency) }}</strong>
                </div>
              </div>

              <div class="ps-list">
                <label class="ps-field">
                  <span class="ps-eyebrow">Assigned delivery lead</span>
                  <input class="ps-input" type="text" [disabled]="!h.access.edit" [ngModel]="deliveryLead()" (ngModelChange)="deliveryLead.set($event)" placeholder="e.g. Meera Krishnan" />
                </label>
                <label class="ps-field">
                  <span class="ps-eyebrow">Target kickoff date</span>
                  <input class="ps-input" type="date" [disabled]="!h.access.edit" [ngModel]="kickoffDate()" (ngModelChange)="kickoffDate.set($event)" />
                </label>
                <label class="ps-field">
                  <span class="ps-eyebrow">Handover notes</span>
                  <textarea class="ps-textarea" rows="3" [disabled]="!h.access.edit" [ngModel]="notes()" (ngModelChange)="notes.set($event)"></textarea>
                </label>
              </div>

              <h3 class="ps-h3">Baseline checklist</h3>
              <div class="ps-list">
                @for (chk of checklist(); track chk.id) {
                  <label class="ps-check-row">
                    <input type="checkbox" [disabled]="!h.access.edit" [checked]="chk.done" (change)="toggleChecklist(chk.id)" />
                    <span class="ps-body">{{ chk.label }}</span>
                  </label>
                }
              </div>

              @if (h.status === 'baselined') {
                <p class="ps-notice">Baselined by {{ h.baselinedBy }} on {{ when(h.baselinedAt) }}.</p>
              } @else if (h.access.edit) {
                <div class="ps-actions">
                  <button type="button" wcButton variant="ghost" [disabled]="busy()" (click)="saveDraft()">Save progress</button>
                  <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="baseline()">Baseline for delivery</button>
                </div>
              } @else {
                <p class="ps-small">Read-only view of the commercial and delivery baseline.</p>
              }

              @if (notice()) { <p class="ps-notice">{{ notice() }}</p> }
              @if (saveError()) { <p class="ps-error">{{ saveError() }}</p> }

              <hr style="border: 0; border-top: 1px solid #dce3dc; margin: 1.25rem 0;" />

              <div class="ps-row" data-testid="DS-HND-BASELINES">
                <div>
                  <h3 class="ps-h3">Immutable solution baselines</h3>
                  <p class="ps-small">Tamper-evident SHA-256 snapshots of mapped products, confirmed stakeholders, and Knowledge Book facts.</p>
                </div>
                @if (h.access.edit) {
                  <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="freezeSnapshot()">
                    Freeze solution snapshot
                  </button>
                }
              </div>

              @if (h.access.edit) {
                <div class="ps-list" style="margin-top: 0.6rem;">
                  <label class="ps-field">
                    <span class="ps-eyebrow">Key delivery commitment (optional)</span>
                    <input class="ps-input" type="text" [ngModel]="newCommitment()" (ngModelChange)="newCommitment.set($event)" placeholder="e.g. Complete OJK Jakarta region security audit before UAT" />
                  </label>
                  <label class="ps-field">
                    <span class="ps-eyebrow">Open-impact override reason (only if unresolved impacts exist)</span>
                    <input class="ps-input" type="text" [ngModel]="overrideReason()" (ngModelChange)="overrideReason.set($event)" placeholder="Leave blank if all change impacts are resolved" />
                  </label>
                </div>
              }

              @if (baselines().length === 0) {
                <p class="ps-small" style="margin-top: 0.65rem;">No immutable solution baseline frozen yet for {{ h.opportunityRef }}.</p>
              } @else {
                <div class="ps-list" style="margin-top: 0.75rem;">
                  @for (bl of baselines(); track bl.id) {
                    <div class="ps-item">
                      <div class="ps-row">
                        <strong>{{ bl.ref }} (v{{ bl.versionNo }})</strong>
                        <span class="ps-pill" [class.ps-pill--pass]="bl.status === 'FROZEN'">{{ bl.status }}</span>
                      </div>
                      <p class="ps-small">
                        Frozen by {{ bl.frozenBy }} on {{ when(bl.frozenAt) }} · Lead: {{ bl.deliveryLead }}
                      </p>
                      <p class="ps-small">
                        {{ bl.productCount }} product(s) · {{ bl.stakeholderCount }} stakeholder(s) · {{ bl.factCount }} fact(s) · SHA-256 {{ bl.sha256Hash.slice(0, 12) }}…
                      </p>
                      @if (bl.commitments.length > 0) {
                        <ul class="ps-small" style="margin: 0.35rem 0 0 1.1rem; padding: 0;">
                          @for (cm of bl.commitments; track cm.id) {
                            <li>[{{ cm.category }}] {{ cm.statement }}</li>
                          }
                        </ul>
                      }
                      @if (bl.deliveryAcceptedBy) {
                        <p class="ps-notice" style="margin-top: 0.4rem;">Accepted for delivery by {{ bl.deliveryAcceptedBy }} on {{ when(bl.deliveryAcceptedAt) }}.</p>
                      } @else if (bl.status === 'FROZEN' && h.access.edit) {
                        <div class="ps-actions" style="margin-top: 0.5rem;">
                          <button type="button" wcButton variant="ghost" [disabled]="busy()" (click)="acceptSnapshot(bl.id)">
                            Sign off delivery acceptance
                          </button>
                        </div>
                      }
                    </div>
                  }
                </div>
              }

              <ds-offline-upload-panel
                scopeType="HANDOVER"
                [scopeRef]="h.opportunityRef"
                [readOnly]="!h.access.edit"
                heading="Offline handover & signed documents"
                subtitle="Upload signed SOWs, security sign-off packs, Day-0 kickoff decks, or handover notes completed offline."
                [categories]="handoverCategories" />
            </section>
          }
        </div>
      }
    </div>
  `,
})
export class HandoverPage {
  private readonly pursuit = inject(PursuitApi);
  private readonly handoverApi = inject(HandoverApi);

  // 10-Dec-2026 write sweep: the baseline time showed as a raw ISO stamp.
  protected readonly when = (v: string | null | undefined) => (v ? formatDateTime(v) : '');
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly saveError = signal('');
  protected readonly notice = signal('');
  protected readonly busy = signal(false);
  protected readonly items = signal<readonly HandoverRecord[]>([]);
  protected readonly baselines = signal<readonly SolutionBaseline[]>([]);
  protected readonly handoverCategories = [
    { code: 'SIGNED_SOW', label: 'Signed SOW / order form' },
    { code: 'SECURITY_PACK', label: 'Security & compliance sign-off pack' },
    { code: 'KICKOFF_DECK', label: 'Day-0 delivery kickoff deck' },
    { code: 'OFFLINE_PACK', label: 'Offline handover notes / appendix' },
  ] as const;
  protected readonly newCommitment = signal('');
  protected readonly overrideReason = signal('');
  protected readonly selectedRef = signal('');
  protected readonly deliveryLead = signal('');
  protected readonly kickoffDate = signal('');
  protected readonly notes = signal('');
  protected readonly checklist = signal<readonly HandoverChecklistItem[]>([]);

  protected readonly current = computed(() =>
    this.items().find((i) => i.opportunityRef === this.selectedRef()) ?? this.items()[0] ?? null,
  );

  constructor() { void this.load(); }

  protected async load(): Promise<void> {
    this.state.set('loading');
    this.error.set('');
    try {
      const res = await firstValueFrom(this.pursuit.listHandovers());
      this.items.set(res.items);
      if (res.items[0]) this.select(res.items[0]);
      this.state.set('ready');
    } catch (e) {
      this.error.set(commercialProblemText(e, 'Could not load handover records.'));
      this.state.set('error');
    }
  }

  protected select(item: HandoverRecord): void {
    this.selectedRef.set(item.opportunityRef);
    this.deliveryLead.set(item.deliveryLead);
    this.kickoffDate.set(item.kickoffDate);
    this.notes.set(item.notes);
    this.checklist.set(item.checklist.map((c) => ({ ...c })));
    this.notice.set('');
    this.saveError.set('');
    void this.loadBaselines(item.opportunityRef);
  }

  private async loadBaselines(oppRef: string): Promise<void> {
    try {
      this.baselines.set(await firstValueFrom(this.handoverApi.baselines(oppRef)));
    } catch {
      this.baselines.set([]);
    }
  }

  protected async freezeSnapshot(): Promise<void> {
    const h = this.current();
    if (!h || this.busy()) return;
    this.busy.set(true);
    this.notice.set('');
    this.saveError.set('');
    try {
      const commitmentText = this.newCommitment().trim();
      const created = await firstValueFrom(this.handoverApi.freezeBaseline(h.opportunityRef, {
        deliveryLead: this.deliveryLead().trim() || 'Delivery Lead',
        kickoffDate: this.kickoffDate() || undefined,
        handoverNotes: this.notes() || undefined,
        overrideReason: this.overrideReason().trim() || undefined,
        commitments: commitmentText ? [{ category: 'SCOPE', statement: commitmentText }] : [],
      }));
      this.newCommitment.set('');
      this.overrideReason.set('');
      this.notice.set(`Immutable baseline ${created.ref} frozen (SHA-256 ${created.sha256Hash.slice(0, 12)}…).`);
      await this.loadBaselines(h.opportunityRef);
    } catch (e) {
      this.saveError.set(commercialProblemText(e, 'Could not freeze solution baseline.'));
    } finally {
      this.busy.set(false);
    }
  }

  protected async acceptSnapshot(baselineId: number): Promise<void> {
    const h = this.current();
    if (!h || this.busy()) return;
    this.busy.set(true);
    this.notice.set('');
    this.saveError.set('');
    try {
      const accepted = await firstValueFrom(this.handoverApi.acceptBaseline(h.opportunityRef, baselineId));
      this.notice.set(`Delivery handover accepted for ${accepted.ref}.`);
      await this.loadBaselines(h.opportunityRef);
    } catch (e) {
      this.saveError.set(commercialProblemText(e, 'Could not accept solution baseline.'));
    } finally {
      this.busy.set(false);
    }
  }

  protected toggleChecklist(id: string): void {
    this.checklist.set(this.checklist().map((c) => (c.id === id ? { ...c, done: !c.done } : c)));
  }

  protected async saveDraft(): Promise<void> {
    const h = this.current();
    if (!h || this.busy()) return;
    this.busy.set(true);
    this.notice.set('');
    this.saveError.set('');
    try {
      const updated = await firstValueFrom(this.pursuit.updateHandover(h.opportunityRef, h.version, {
        deliveryLead: this.deliveryLead(),
        kickoffDate: this.kickoffDate(),
        notes: this.notes(),
        checklist: this.checklist(),
      }));
      this.replace(updated);
      this.notice.set('Handover checklist saved.');
    } catch (e) {
      this.saveError.set(commercialProblemText(e, 'Could not save handover.'));
    } finally {
      this.busy.set(false);
    }
  }

  protected async baseline(): Promise<void> {
    const h = this.current();
    if (!h || this.busy()) return;
    this.busy.set(true);
    this.notice.set('');
    this.saveError.set('');
    try {
      const saved = await firstValueFrom(this.pursuit.updateHandover(h.opportunityRef, h.version, {
        deliveryLead: this.deliveryLead(),
        kickoffDate: this.kickoffDate(),
        notes: this.notes(),
        checklist: this.checklist(),
      }));
      this.items.set(this.items().map((i) => (i.opportunityRef === saved.opportunityRef ? saved : i)));
      const baselined = await firstValueFrom(this.pursuit.baselineHandover(saved.opportunityRef, saved.version));
      this.replace(baselined);
      this.notice.set('Scope and commercial terms baselined for delivery.');
    } catch (e) {
      this.saveError.set(commercialProblemText(e, 'Could not baseline handover.'));
    } finally {
      this.busy.set(false);
    }
  }

  private replace(updated: HandoverRecord): void {
    this.items.set(this.items().map((i) => (i.opportunityRef === updated.opportunityRef ? updated : i)));
    this.select(updated);
  }

  protected money(value: number, currency: string): string {
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency: currency || 'GBP', maximumFractionDigits: 0 }).format(value);
  }
}
