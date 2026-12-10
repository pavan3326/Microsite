import { ActivatedRoute, Router } from '@angular/router';
import { BidPicker } from '../bid-setup/bid-picker.component';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BidKitView, BidWorkbenchExtApi, KitPartItem } from '@wc/api/lib/domains/bid/bid-workbench-ext.api';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { commercialProblemText } from '../commercial/commercial-context';

/** DS-BID-12 — Kit assembly (eight parts of the formal RFP submission package). */
@Component({
  selector: 'ds-kit-assembly',
  imports: [BidPicker, FormsModule, WcButton, WcSkeleton, WcState, WcPageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../pursuit/pursuit.scss'],
  template: `
    <div class="ps-page">
      <wc-page-header
        title="Kit assembly"
        description="Assemble and verify all eight parts of the formal RFP submission package before final sign-off." />

      @if (pick) {
        <ds-bid-picker [route]="ownRoute" lead="Pick the bid you want to work on." />
      } @else if (state() === 'loading') {
        <wc-skeleton preset="list" [rows]="5" />
      } @else if (state() === 'error') {
        <wc-state variant="error" heading="Could not load submission kit" [body]="error()" />
      } @else if (kit(); as k) {
        <section class="ps-card">
          <div class="ps-row">
            <h2 class="ps-h2">Submission package ({{ readyCount() }} of {{ k.parts.length }} parts ready)</h2>
            <span class="ps-pill" [class.ps-pill--pass]="readyCount() === k.parts.length" [class.ps-pill--warn]="readyCount() < k.parts.length">
              {{ readyCount() === k.parts.length ? 'Complete' : 'In progress' }}
            </span>
          </div>
          <div class="ps-list">
            @for (p of k.parts; track p.id) {
              <div class="ps-item">
                <div class="ps-row">
                  <strong>Part {{ p.number }} · {{ p.title }}</strong>
                  <span class="ps-pill" [class.ps-pill--pass]="p.status === 'ready'" [class.ps-pill--warn]="p.status !== 'ready'">{{ p.status }}</span>
                </div>
                <div class="ps-small">Owner: {{ p.owner }} · File: {{ p.fileName || 'Not attached yet' }}</div>
                @if (k.access.assemble) {
                  <div class="ps-form-grid">
                    <input class="ps-input" type="text" placeholder="Filename e.g. 08-Signed-Compliance.pdf" [ngModel]="fileFor(p)" (ngModelChange)="setFile(p.id, $event)" />
                    <div class="ps-actions">
                      <button type="button" wcButton variant="ghost" [disabled]="busy()" (click)="setStatus(p, 'in_review')">In review</button>
                      <button type="button" wcButton variant="primary" [disabled]="busy()" (click)="setStatus(p, 'ready')">Mark ready</button>
                    </div>
                  </div>
                }
              </div>
            }
          </div>
          @if (notice()) { <p class="ps-notice">{{ notice() }}</p> }
          @if (actionError()) { <p class="ps-error">{{ actionError() }}</p> }
        </section>
      }
    </div>
  `,
})
export class KitAssemblyPage {
  private readonly api = inject(BidWorkbenchExtApi);
  // 10-Dec-2026 write sweep: this screen always worked on the sample bid. It now follows ?bid=, and opened
  // from the menu with no bid it shows the person's bids to pick from, like the set-up screens (we never guess).
  private readonly route = inject(ActivatedRoute);
  protected readonly pick = !this.route.snapshot.queryParamMap.get('bid');
  protected readonly ownRoute = inject(Router).url.split('?')[0];
  private get bidRef(): string {
    return this.route.snapshot.queryParamMap.get('bid') ?? '';
  }

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly error = signal('');
  protected readonly actionError = signal('');
  protected readonly notice = signal('');
  protected readonly busy = signal(false);
  protected readonly kit = signal<BidKitView | null>(null);
  private readonly files = signal<Record<string, string>>({});

  protected readonly readyCount = computed(() =>
    (this.kit()?.parts ?? []).filter((p) => p.status === 'ready').length,
  );

  constructor() { if (!this.pick) void this.load(); }

  protected async load(): Promise<void> {
    this.state.set('loading'); this.error.set('');
    try {
      this.kit.set(await firstValueFrom(this.api.getKit(this.bidRef)));
      this.state.set('ready');
    } catch (e) {
      this.error.set(commercialProblemText(e, 'Could not load submission kit.'));
      this.state.set('error');
    }
  }

  protected fileFor(p: KitPartItem): string { return this.files()[p.id] ?? p.fileName; }
  protected setFile(id: string, val: string): void { this.files.update((m) => ({ ...m, [id]: val })); }

  protected async setStatus(p: KitPartItem, status: 'in_review' | 'ready'): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.notice.set(''); this.actionError.set('');
    try {
      const updated = await firstValueFrom(this.api.updateKitPart(this.bidRef, p.id, p.version, {
        status,
        fileName: this.fileFor(p).trim(),
      }));
      this.kit.set(updated);
      this.notice.set(`Part ${p.number} updated to ${status}.`);
    } catch (e) {
      this.actionError.set(commercialProblemText(e, 'Could not update kit part.'));
    } finally { this.busy.set(false); }
  }
}
