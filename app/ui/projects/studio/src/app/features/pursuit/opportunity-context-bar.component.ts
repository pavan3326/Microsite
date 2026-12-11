import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiError } from '@wc/core';
import { SpineApi } from '@wc/api/lib/domains/spine/spine.api';
import type {
  SpineKnowledgeFact,
  SpineOpportunityContext,
  SpineProductMapping,
  SpineStakeholder,
} from '@wc/api/lib/domains/spine/spine.models';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { firstValueFrom } from 'rxjs';

function isVersionStale(err: unknown): boolean {
  if (err instanceof ApiError) {
    return err.status === 412 || err.fieldErrors.some((f) => f.code === 'VERSION-STALE');
  }
  if (err && typeof err === 'object') {
    const status = (err as { status?: unknown }).status;
    if (status === 412) return true;
  }
  return false;
}

function errorDetail(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    return err.detail || err.fieldErrors[0]?.message || err.title || fallback;
  }
  if (err && typeof err === 'object') {
    const detail = (err as { detail?: unknown; error?: { detail?: unknown } }).detail
      ?? (err as { error?: { detail?: unknown } }).error?.detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
  }
  return fallback;
}

/**
 * Wave 2.5 (F37): Unified Workspace Context Header for an Opportunity.
 * Surfaces canonical Organisation, multi-product scope (Primary / Secondary / Discovery),
 * Stakeholders (with separate Deal Room invite status), Knowledge Book facts, and open
 * Change Impacts progressively across Sales, Presales (Workbench), and Commercial (Proposal) views.
 */
@Component({
  selector: 'ds-opportunity-context-bar',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .spine-bar {
      display: grid;
      gap: 0.65rem;
      padding: 0.8rem 1rem;
      margin: 0.75rem 0;
      border-radius: 10px;
      background: var(--wc-surface-subtle, #f6f8f6);
      border: 1px solid var(--wc-border-subtle, #dce3dc);
    }
    .spine-bar--alert {
      border-color: #e6b86a;
      background: #fffdf7;
    }
    .spine-bar__top {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem 1rem;
      align-items: center;
      justify-content: space-between;
    }
    .spine-bar__pills {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
      align-items: center;
    }
    .spine-pill {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      padding: 0.2rem 0.6rem;
      border-radius: 999px;
      font-size: 0.78rem;
      font-weight: 600;
      background: #ffffff;
      border: 1px solid #d4ddd4;
      color: #1f3326;
    }
    .spine-pill--primary {
      background: #1d4a33;
      color: #ffffff;
      border-color: #1d4a33;
    }
    .spine-pill--warn {
      background: #fff4db;
      color: #8a5300;
      border-color: #e6b86a;
      cursor: pointer;
    }
    .spine-pill--muted {
      background: #f1f4f1;
      color: #4f6356;
      border-color: #dce3dc;
    }
    .spine-bar__toggle {
      background: #ffffff;
      border: 1px solid #c5d1c5;
      border-radius: 6px;
      padding: 0.25rem 0.65rem;
      font-size: 0.78rem;
      font-weight: 600;
      color: #1d4a33;
      cursor: pointer;
    }
    .spine-bar__toggle:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
    .spine-bar__toggle--warn {
      border-color: #d99b38;
      color: #8a5300;
      background: #fff9eb;
    }
    .spine-bar__toggle--danger {
      border-color: #d8a1a1;
      color: #8f2424;
      background: #fff7f7;
    }
    .spine-alert-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem 0.75rem;
      align-items: center;
      justify-content: space-between;
      padding: 0.55rem 0.75rem;
      border-radius: 8px;
      background: #fff4db;
      border: 1px solid #f0c987;
      color: #6b4000;
      font-size: 0.82rem;
    }
    .spine-alert-strip--conflict {
      background: #fff2f2;
      border-color: #e4a3a3;
      color: #7c1f1f;
    }
    .spine-list__subrow {
      flex-basis: 100%;
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
      align-items: center;
      padding-top: 0.4rem;
      margin-top: 0.15rem;
      border-top: 1px dashed #e1e7e1;
    }
    .spine-pill--invite-active {
      background: #e9f6ee;
      color: #1d5b36;
      border-color: #b7dfc6;
    }
    .spine-drawer {
      display: grid;
      gap: 0.85rem;
      padding-top: 0.7rem;
      border-top: 1px solid #dce3dc;
      font-size: 0.84rem;
    }
    .spine-section {
      display: grid;
      gap: 0.45rem;
    }
    .spine-row {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
      align-items: center;
    }
    .spine-list {
      margin: 0;
      padding: 0;
      list-style: none;
      display: grid;
      gap: 0.4rem;
    }
    .spine-list__item {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem 0.65rem;
      align-items: center;
      justify-content: space-between;
      padding: 0.45rem 0.65rem;
      border-radius: 8px;
      background: #ffffff;
      border: 1px solid #e1e7e1;
    }
    .spine-list__item--open {
      border-color: #f0c987;
      background: #fffdf7;
    }
    .spine-meta {
      font-size: 0.76rem;
      color: #536659;
    }
    .spine-input {
      padding: 0.35rem 0.55rem;
      border: 1px solid #c5d1c5;
      border-radius: 6px;
      font-size: 0.82rem;
      background: #ffffff;
    }
  `,
  template: `
    @if (context(); as c) {
      <section
        class="spine-bar"
        [class.spine-bar--alert]="c.openImpactCount > 0"
        aria-label="Unified opportunity context"
        data-testid="DS-SPINE-CONTEXT"
      >
        <div class="spine-bar__top">
          <div class="spine-bar__pills">
            @if (c.organisation; as org) {
              <span class="spine-pill" data-testid="DS-SPINE-ORG">{{ org.displayName }} ({{ org.ref }})</span>
            }
            @for (p of activeProducts(); track p.id) {
              <span
                class="spine-pill"
                [class.spine-pill--primary]="p.assocRole === 'PRIMARY'"
                data-testid="DS-SPINE-PRODUCT"
              >
                {{ p.productName }} · {{ p.assocRole }}
              </span>
            }
            @if (activeProducts().length === 0) {
              <span class="spine-pill">No product mapped yet</span>
            }
            <span class="spine-pill">{{ c.stakeholders.length }} stakeholder(s)</span>
            <span class="spine-pill">{{ c.facts.length }} Knowledge Book fact(s)</span>
            <span class="spine-pill">{{ c.linkedRooms.length }} Deal Room(s)</span>
            @if (c.openImpactCount > 0) {
              <button
                type="button"
                class="spine-pill spine-pill--warn"
                data-testid="DS-SPINE-IMPACTS"
                (click)="expanded.set(true)"
              >
                {{ c.openImpactCount }} open change impact(s)
              </button>
            }
          </div>
          <button
            type="button"
            class="spine-bar__toggle"
            data-testid="DS-SPINE-TOGGLE"
            (click)="expanded.set(!expanded())"
          >
            {{ expanded() ? 'Hide connected context' : 'Connected context & impacts' }}
          </button>
        </div>

        @if (conflictMessage(); as msg) {
          <div class="spine-alert-strip spine-alert-strip--conflict" role="alert" data-testid="DS-SPINE-CONFLICT-BANNER">
            <span>
              <strong>Version conflict:</strong> {{ msg }}
            </span>
            <button
              type="button"
              class="spine-bar__toggle"
              data-testid="DS-SPINE-CONFLICT-DISMISS"
              (click)="conflictMessage.set(null)"
            >
              Dismiss
            </button>
          </div>
        }

        @if (!expanded() && latestOpenImpact(); as openImp) {
          <div class="spine-alert-strip" role="status" data-testid="DS-SPINE-IMPACT-BANNER">
            <span>
              <strong>Change impact:</strong> {{ openImp.summary }}
              @if (c.openImpactCount > 1) {
                <span class="spine-meta"> (+{{ c.openImpactCount - 1 }} more)</span>
              }
            </span>
            <span class="spine-row">
              <button
                type="button"
                class="spine-bar__toggle spine-bar__toggle--warn"
                data-testid="DS-SPINE-IMPACT-REVIEW-OPEN"
                (click)="expanded.set(true)"
              >
                Review impacts
              </button>
              <button
                type="button"
                class="spine-bar__toggle"
                [disabled]="saving()"
                data-testid="DS-SPINE-IMPACT-QUICK-RESOLVE"
                (click)="resolveImpact(openImp.id, 'RESOLVED')"
              >
                Mark resolved
              </button>
            </span>
          </div>
        }

        @if (expanded()) {
          <div class="spine-drawer" data-testid="DS-SPINE-DRAWER">
            @if (c.impacts.length > 0) {
              <div class="spine-section" data-testid="DS-SPINE-IMPACTS-LIST">
                <strong>Cross-module change impacts ({{ c.openImpactCount }} open):</strong>
                <ul class="spine-list">
                  @for (imp of c.impacts; track imp.id) {
                    <li
                      class="spine-list__item"
                      [class.spine-list__item--open]="imp.status === 'OPEN'"
                      [attr.data-testid]="'DS-SPINE-IMPACT-' + imp.id"
                    >
                      <div>
                        <span class="spine-pill" [class.spine-pill--warn]="imp.status === 'OPEN'" [class.spine-pill--muted]="imp.status !== 'OPEN'">
                          {{ imp.status }}
                        </span>
                        <span style="margin-left: 0.45rem;">{{ imp.summary }}</span>
                      </div>
                      @if (imp.status === 'OPEN') {
                        <span class="spine-row">
                          <button
                            type="button"
                            class="spine-bar__toggle"
                            [disabled]="saving()"
                            (click)="resolveImpact(imp.id, 'REVIEWED')"
                          >
                            Mark reviewed
                          </button>
                          <button
                            type="button"
                            class="spine-bar__toggle"
                            [disabled]="saving()"
                            data-testid="DS-SPINE-IMPACT-RESOLVE"
                            (click)="resolveImpact(imp.id, 'RESOLVED')"
                          >
                            Mark resolved
                          </button>
                        </span>
                      }
                    </li>
                  }
                </ul>
              </div>
            }

            <div class="spine-section" data-testid="DS-SPINE-PRODUCTS">
              <strong>Mapped products ({{ activeProducts().length }}):</strong>
              @if (activeProducts().length > 0) {
                <ul class="spine-list">
                  @for (p of activeProducts(); track p.id) {
                    <li class="spine-list__item" [attr.data-testid]="'DS-SPINE-PRODUCT-ITEM-' + p.id">
                      <div class="spine-row">
                        <span
                          class="spine-pill"
                          [class.spine-pill--primary]="p.assocRole === 'PRIMARY'"
                          [class.spine-pill--warn]="p.assocRole === 'DISCOVERY'"
                        >
                          {{ p.assocRole }}
                        </span>
                        <strong>{{ p.productName }}</strong>
                        <span class="spine-pill spine-pill--muted">{{ p.scopeStatus }}</span>
                        @if (p.candidateVersion) {
                          <span class="spine-meta">{{ p.candidateVersion }}</span>
                        }
                        @if (p.justification) {
                          <span class="spine-meta">· {{ p.justification }}</span>
                        }
                      </div>
                      <span class="spine-row">
                        @if (p.assocRole !== 'PRIMARY') {
                          <button
                            type="button"
                            class="spine-bar__toggle"
                            [disabled]="saving()"
                            [attr.data-testid]="'DS-SPINE-PRODUCT-PROMOTE-' + p.id"
                            (click)="promoteProduct(p)"
                          >
                            Promote to Primary
                          </button>
                        }
                        @if (p.assocRole !== 'DISCOVERY' && p.scopeStatus !== 'CONFIRMED') {
                          <button
                            type="button"
                            class="spine-bar__toggle"
                            [disabled]="saving()"
                            [attr.data-testid]="'DS-SPINE-PRODUCT-CONFIRM-' + p.id"
                            (click)="confirmProductScope(p)"
                          >
                            Confirm scope
                          </button>
                        }
                        @if (removingProductId() !== p.id) {
                          <button
                            type="button"
                            class="spine-bar__toggle spine-bar__toggle--danger"
                            [disabled]="saving()"
                            [attr.data-testid]="'DS-SPINE-PRODUCT-REMOVE-START-' + p.id"
                            (click)="startRemoveProduct(p.id)"
                          >
                            Remove
                          </button>
                        }
                      </span>
                      @if (removingProductId() === p.id) {
                        <div class="spine-list__subrow">
                          <input
                            type="text"
                            class="spine-input"
                            style="flex: 1 1 14rem;"
                            placeholder="Reason for removing product (required)"
                            [attr.data-testid]="'DS-SPINE-PRODUCT-REMOVE-REASON-' + p.id"
                            [ngModel]="removeReason()"
                            (ngModelChange)="removeReason.set($event)"
                          />
                          <button
                            type="button"
                            class="spine-bar__toggle spine-bar__toggle--danger"
                            [disabled]="saving() || !removeReason().trim()"
                            [attr.data-testid]="'DS-SPINE-PRODUCT-REMOVE-CONFIRM-' + p.id"
                            (click)="confirmRemoveProduct(p)"
                          >
                            Confirm removal
                          </button>
                          <button
                            type="button"
                            class="spine-bar__toggle"
                            [disabled]="saving()"
                            [attr.data-testid]="'DS-SPINE-PRODUCT-REMOVE-CANCEL-' + p.id"
                            (click)="cancelRemoveProduct()"
                          >
                            Cancel
                          </button>
                        </div>
                      }
                    </li>
                  }
                </ul>
              }
              <div class="spine-row">
                <input
                  type="text"
                  class="spine-input"
                  placeholder="Product name (e.g. WealthForce.ai)"
                  data-testid="DS-SPINE-PRODUCT-NAME"
                  [ngModel]="newProductName()"
                  (ngModelChange)="newProductName.set($event)"
                />
                <select
                  class="spine-input"
                  data-testid="DS-SPINE-PRODUCT-ROLE"
                  [ngModel]="newProductRole()"
                  (ngModelChange)="newProductRole.set($event)"
                >
                  <option value="PRIMARY">Primary</option>
                  <option value="SECONDARY">Secondary</option>
                  <option value="DISCOVERY">Discovery</option>
                </select>
                @if (newProductRole() === 'DISCOVERY') {
                  <input
                    type="text"
                    class="spine-input"
                    placeholder="Discovery reason (required)"
                    data-testid="DS-SPINE-PRODUCT-JUSTIFICATION"
                    [ngModel]="newJustification()"
                    (ngModelChange)="newJustification.set($event)"
                  />
                }
                <button
                  type="button"
                  class="spine-bar__toggle"
                  data-testid="DS-SPINE-PRODUCT-ADD"
                  [disabled]="saving() || !newProductName().trim()"
                  (click)="addProduct()"
                >
                  Add product
                </button>
              </div>
            </div>

            <div class="spine-section" data-testid="DS-SPINE-STAKEHOLDERS">
              <div>
                <strong>Stakeholders &amp; decision authority ({{ c.stakeholders.length }}):</strong>
                <span class="spine-meta"> · Deal Room invitations are managed separately from decision authority.</span>
              </div>
              @if (c.stakeholders.length > 0) {
                <ul class="spine-list">
                  @for (s of c.stakeholders; track s.id) {
                    <li class="spine-list__item" [attr.data-testid]="'DS-SPINE-STAKEHOLDER-' + s.id">
                      <div class="spine-row">
                        <strong>{{ s.fullName }}</strong>
                        @if (s.jobTitle) {
                          <span class="spine-meta">{{ s.jobTitle }}</span>
                        }
                        <span class="spine-pill spine-pill--muted">{{ formatLabel(s.pursuitRole) }}</span>
                        <span
                          class="spine-pill"
                          [class.spine-pill--invite-active]="s.invitationState === 'ACTIVE'"
                          [class.spine-pill--muted]="s.invitationState !== 'ACTIVE'"
                          [attr.data-testid]="'DS-SPINE-STAKEHOLDER-INVITE-' + s.id"
                        >
                          Deal Room: {{ formatInvitationState(s.invitationState) }}
                        </span>
                      </div>
                      <label class="spine-row">
                        <span class="spine-meta">Authority:</span>
                        <select
                          class="spine-input"
                          [disabled]="saving()"
                          [value]="s.authorityStatus"
                          [attr.aria-label]="'Decision authority for ' + s.fullName"
                          [attr.data-testid]="'DS-SPINE-STAKEHOLDER-AUTHORITY-' + s.id"
                          (change)="onAuthorityChange(s, $event)"
                        >
                          <option value="UNKNOWN">Unknown</option>
                          <option value="PROPOSED">Proposed</option>
                          <option value="CONFIRMED">Confirmed</option>
                          <option value="NOT_DECISION_MAKER">Not decision maker</option>
                        </select>
                      </label>
                    </li>
                  }
                </ul>
              } @else {
                <span class="spine-meta">No stakeholders linked to this opportunity yet.</span>
              }
              @if (unlinkedOrgContacts().length > 0) {
                <div class="spine-form" data-testid="DS-SPINE-ADD-STAKEHOLDER">
                  <select class="spine-input" [ngModel]="selectedContactId()" (ngModelChange)="selectedContactId.set($event)" aria-label="Choose organisation contact">
                    <option [ngValue]="null">Add from organisation contact register…</option>
                    @for (ct of unlinkedOrgContacts(); track ct.id) {
                      <option [ngValue]="ct.id">{{ ct.fullName }}@if (ct.jobTitle) { · {{ ct.jobTitle }} }</option>
                    }
                  </select>
                  <select class="spine-input" [ngModel]="newStakeholderRole()" (ngModelChange)="newStakeholderRole.set($event)" aria-label="Stakeholder pursuit role">
                    <option value="SPONSOR">Executive sponsor</option>
                    <option value="BUSINESS_EVALUATOR">Business evaluator</option>
                    <option value="TECHNICAL_EVALUATOR">Technical evaluator</option>
                    <option value="PROCUREMENT">Procurement</option>
                    <option value="CHAMPION">Champion</option>
                  </select>
                  <button type="button" wcButton variant="ghost" size="small" [disabled]="saving() || !selectedContactId()" (click)="addStakeholderFromRegister()">
                    Add stakeholder
                  </button>
                </div>
              }
            </div>

            <div class="spine-section" data-testid="DS-SPINE-FACTS">
              <strong>Prospect Knowledge Book facts ({{ c.facts.length }}):</strong>
              @if (c.facts.length > 0) {
                <ul class="spine-list">
                  @for (f of c.facts; track f.id) {
                    <li class="spine-list__item" [attr.data-testid]="'DS-SPINE-FACT-' + f.id">
                      <div>
                        <span class="spine-pill" [class.spine-pill--warn]="f.status === 'DISPUTED' || f.status === 'STALE'">
                          {{ f.status }}
                        </span>
                        <strong style="margin-left: 0.4rem;">{{ f.category }}:</strong>
                        <span style="margin-left: 0.3rem;">{{ f.statement }}</span>
                        <span class="spine-meta"> · Source: {{ f.sourceRef }}</span>
                      </div>
                      <span class="spine-row">
                        @if (f.status !== 'VERIFIED') {
                          <button
                            type="button"
                            class="spine-bar__toggle"
                            [disabled]="saving()"
                            (click)="reviewFact(f, 'VERIFIED')"
                          >
                            Verify
                          </button>
                        }
                        @if (f.status !== 'DISPUTED') {
                          <button
                            type="button"
                            class="spine-bar__toggle spine-bar__toggle--warn"
                            [disabled]="saving()"
                            data-testid="DS-SPINE-FACT-DISPUTE"
                            (click)="reviewFact(f, 'DISPUTED')"
                          >
                            Dispute
                          </button>
                        }
                      </span>
                    </li>
                  }
                </ul>
              }
              <div class="spine-row">
                <select class="spine-input" [ngModel]="newFactCategory()" (ngModelChange)="newFactCategory.set($event)">
                  <option value="REGULATORY">Regulatory</option>
                  <option value="ARCHITECTURE">Architecture</option>
                  <option value="COMMERCIAL">Commercial</option>
                  <option value="TIMELINE">Timeline</option>
                </select>
                <input
                  type="text"
                  class="spine-input"
                  placeholder="Record a source-cited fact..."
                  [ngModel]="newFactStatement()"
                  (ngModelChange)="newFactStatement.set($event)"
                />
                <input
                  type="text"
                  class="spine-input"
                  placeholder="Source citation (e.g. RFP §4.2)"
                  [ngModel]="newFactSource()"
                  (ngModelChange)="newFactSource.set($event)"
                />
                <button
                  type="button"
                  class="spine-bar__toggle"
                  [disabled]="saving() || !newFactStatement().trim() || !newFactSource().trim()"
                  (click)="addFact()"
                >
                  Add fact
                </button>
              </div>
            </div>
          </div>
        }
      </section>
    }
  `,
})
export class OpportunityContextBar {
  private readonly api = inject(SpineApi);
  private readonly toast = inject(WcToastService);

  readonly oppRef = input.required<string>();
  protected readonly context = signal<SpineOpportunityContext | null>(null);
  protected readonly expanded = signal(false);
  protected readonly saving = signal(false);
  protected readonly conflictMessage = signal<string | null>(null);
  protected readonly removingProductId = signal<number | null>(null);
  protected readonly removeReason = signal('');
  protected readonly newProductName = signal('');
  protected readonly newProductRole = signal<'PRIMARY' | 'SECONDARY' | 'DISCOVERY'>('SECONDARY');
  protected readonly newJustification = signal('');
  protected readonly newFactCategory = signal('REGULATORY');
  protected readonly newFactStatement = signal('');
  protected readonly newFactSource = signal('');
  protected readonly orgContacts = signal<readonly { id: number; fullName: string; jobTitle?: string | null; email?: string | null }[]>([]);
  protected readonly selectedContactId = signal<number | null>(null);
  protected readonly newStakeholderRole = signal('BUSINESS_EVALUATOR');

  protected readonly unlinkedOrgContacts = computed(() => {
    const linkedIds = new Set((this.context()?.stakeholders ?? []).map((s) => s.contactId));
    return this.orgContacts().filter((c) => !linkedIds.has(c.id));
  });

  protected readonly activeProducts = computed(() =>
    (this.context()?.products ?? []).filter((p) => p.assocRole !== 'REMOVED'),
  );

  protected readonly latestOpenImpact = computed(() =>
    (this.context()?.impacts ?? []).find((imp) => imp.status === 'OPEN') ?? null,
  );

  private loadSeq = 0;

  constructor() {
    effect(() => {
      const ref = this.oppRef();
      if (ref) void this.load(ref);
    });
  }

  private async load(ref: string): Promise<void> {
    const seq = ++this.loadSeq;
    try {
      const result = await firstValueFrom(this.api.getOpportunityContext(ref));
      if (seq === this.loadSeq && ref === this.oppRef()) {
        this.context.set(result);
        const orgId = result.organisation?.id;
        if (orgId) {
          this.api.listOrganisationContacts(orgId).subscribe({
            next: (contacts) => this.orgContacts.set(contacts),
            error: () => this.orgContacts.set([]),
          });
        }
      }
    } catch {
      if (seq === this.loadSeq && ref === this.oppRef()) {
        this.context.set(null);
      }
    }
  }

  protected async addProduct(): Promise<void> {
    const name = this.newProductName().trim();
    if (!name || this.saving()) return;
    this.conflictMessage.set(null);
    this.saving.set(true);
    try {
      const code = name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 40);
      await firstValueFrom(
        this.api.addOpportunityProduct(this.oppRef(), {
          productCode: code || 'PRODUCT',
          productName: name,
          assocRole: this.newProductRole(),
          justification: this.newJustification().trim() || undefined,
        }),
      );
      this.newProductName.set('');
      this.newJustification.set('');
      this.toast.show({ tone: 'success', message: `${name} added to opportunity scope.` });
      await this.load(this.oppRef());
    } catch (err) {
      this.toast.show({
        tone: 'error',
        message: errorDetail(err, 'Could not add product mapping. Check required fields.'),
      });
    } finally {
      this.saving.set(false);
    }
  }

  protected async promoteProduct(product: SpineProductMapping): Promise<void> {
    if (this.saving()) return;
    this.conflictMessage.set(null);
    this.saving.set(true);
    try {
      await firstValueFrom(
        this.api.updateOpportunityProduct(this.oppRef(), product.id, product.version, {
          assocRole: 'PRIMARY',
          scopeStatus: 'CONFIRMED',
        }),
      );
      this.toast.show({
        tone: 'success',
        message: `${product.productName} promoted to Primary and confirmed in scope.`,
      });
      await this.load(this.oppRef());
    } catch (err) {
      await this.handleMutationError(err, `Could not promote ${product.productName}.`);
    } finally {
      this.saving.set(false);
    }
  }

  protected async confirmProductScope(product: SpineProductMapping): Promise<void> {
    if (this.saving()) return;
    this.conflictMessage.set(null);
    this.saving.set(true);
    try {
      await firstValueFrom(
        this.api.updateOpportunityProduct(this.oppRef(), product.id, product.version, {
          scopeStatus: 'CONFIRMED',
        }),
      );
      this.toast.show({
        tone: 'success',
        message: `${product.productName} confirmed in opportunity scope.`,
      });
      await this.load(this.oppRef());
    } catch (err) {
      await this.handleMutationError(err, `Could not confirm ${product.productName}.`);
    } finally {
      this.saving.set(false);
    }
  }

  protected startRemoveProduct(productId: number): void {
    this.removingProductId.set(productId);
    this.removeReason.set('');
  }

  protected cancelRemoveProduct(): void {
    this.removingProductId.set(null);
    this.removeReason.set('');
  }

  protected async confirmRemoveProduct(product: SpineProductMapping): Promise<void> {
    const justification = this.removeReason().trim();
    if (!justification || this.saving()) return;
    this.conflictMessage.set(null);
    this.saving.set(true);
    try {
      await firstValueFrom(
        this.api.updateOpportunityProduct(this.oppRef(), product.id, product.version, {
          assocRole: 'REMOVED',
          scopeStatus: 'EXCLUDED',
          justification,
        }),
      );
      this.removingProductId.set(null);
      this.removeReason.set('');
      this.toast.show({
        tone: 'info',
        message: `${product.productName} removed from scope; change impact raised.`,
      });
      await this.load(this.oppRef());
    } catch (err) {
      await this.handleMutationError(err, `Could not remove ${product.productName}.`);
    } finally {
      this.saving.set(false);
    }
  }

  protected async addStakeholderFromRegister(): Promise<void> {
    const contactId = this.selectedContactId();
    if (!contactId || this.saving()) return;
    this.saving.set(true);
    try {
      await firstValueFrom(
        this.api.addStakeholder(this.oppRef(), {
          contactId,
          pursuitRole: this.newStakeholderRole(),
          authorityStatus: 'UNKNOWN',
        }),
      );
      this.selectedContactId.set(null);
      this.toast.show({ tone: 'success', message: 'Stakeholder linked from organisation register.' });
      await this.load(this.oppRef());
    } catch (err) {
      await this.handleMutationError(err, 'Could not link stakeholder from organisation register.');
    } finally {
      this.saving.set(false);
    }
  }

  protected async onAuthorityChange(stakeholder: SpineStakeholder, event: Event): Promise<void> {
    const select = event.target as HTMLSelectElement;
    const nextStatus = select.value as SpineStakeholder['authorityStatus'];
    if (nextStatus === stakeholder.authorityStatus || this.saving()) {
      select.value = stakeholder.authorityStatus;
      return;
    }
    this.conflictMessage.set(null);
    this.saving.set(true);
    try {
      await firstValueFrom(
        this.api.updateStakeholder(this.oppRef(), stakeholder.id, stakeholder.version, {
          authorityStatus: nextStatus,
        }),
      );
      this.toast.show({
        tone: 'info',
        message: `${stakeholder.fullName} decision authority set to ${this.formatLabel(nextStatus)}; review Deal Room access separately.`,
      });
      await this.load(this.oppRef());
    } catch (err) {
      await this.handleMutationError(err, `Could not update decision authority for ${stakeholder.fullName}.`);
      const refreshed = this.context()?.stakeholders.find((s) => s.id === stakeholder.id);
      select.value = refreshed?.authorityStatus ?? stakeholder.authorityStatus;
    } finally {
      this.saving.set(false);
    }
  }

  protected formatLabel(raw: string): string {
    return raw
      .toLowerCase()
      .split('_')
      .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
      .join(' ');
  }

  protected formatInvitationState(state: string): string {
    switch (state.toUpperCase()) {
      case 'NOT_INVITED':
        return 'Not invited';
      case 'INVITED':
        return 'Invited';
      case 'ACTIVE':
        return 'Active';
      case 'EXPIRED':
        return 'Expired';
      case 'REVOKED':
        return 'Revoked';
      default:
        return this.formatLabel(state);
    }
  }

  private async handleMutationError(err: unknown, fallback: string): Promise<void> {
    if (isVersionStale(err)) {
      const msg = errorDetail(
        err,
        'This record was updated by someone else. Context has been refreshed — review and retry.',
      );
      this.conflictMessage.set(msg);
      this.toast.show({ tone: 'error', message: msg });
      await this.load(this.oppRef());
      return;
    }
    this.toast.show({ tone: 'error', message: errorDetail(err, fallback) });
  }

  protected async addFact(): Promise<void> {
    const statement = this.newFactStatement().trim();
    const sourceRef = this.newFactSource().trim();
    if (!statement || !sourceRef || this.saving()) return;
    this.saving.set(true);
    try {
      await firstValueFrom(
        this.api.addFact(this.oppRef(), {
          scope: 'OPPORTUNITY',
          category: this.newFactCategory(),
          statement,
          sourceRef,
        }),
      );
      this.newFactStatement.set('');
      this.newFactSource.set('');
      this.toast.show({ tone: 'success', message: 'Knowledge Book fact recorded.' });
      await this.load(this.oppRef());
    } catch {
      this.toast.show({ tone: 'error', message: 'Could not record Knowledge Book fact.' });
    } finally {
      this.saving.set(false);
    }
  }

  protected async reviewFact(fact: SpineKnowledgeFact, status: 'VERIFIED' | 'DISPUTED'): Promise<void> {
    if (this.saving()) return;
    this.conflictMessage.set(null);
    this.saving.set(true);
    try {
      await firstValueFrom(this.api.reviewFact(this.oppRef(), fact.id, fact.version, { status }));
      this.toast.show({
        tone: status === 'DISPUTED' ? 'info' : 'success',
        message: status === 'DISPUTED'
          ? `Fact ${fact.ref} marked disputed; change impact raised across linked modules.`
          : `Fact ${fact.ref} verified.`,
      });
      await this.load(this.oppRef());
    } catch (err) {
      await this.handleMutationError(err, 'Could not update Knowledge Book fact status.');
    } finally {
      this.saving.set(false);
    }
  }

  protected async resolveImpact(impactId: number, status: 'REVIEWED' | 'RESOLVED' = 'RESOLVED'): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    try {
      await firstValueFrom(this.api.resolveImpact(this.oppRef(), impactId, status));
      this.toast.show({
        tone: 'success',
        message: status === 'RESOLVED' ? 'Change impact marked resolved.' : 'Change impact marked reviewed.',
      });
      await this.load(this.oppRef());
    } catch {
      this.toast.show({ tone: 'error', message: 'Could not update change impact.' });
    } finally {
      this.saving.set(false);
    }
  }
}
