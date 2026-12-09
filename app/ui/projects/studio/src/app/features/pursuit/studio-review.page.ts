import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { PursuitApi } from '@wc/api/lib/domains/pursuit/pursuit.api';
import type { ClientRoleCode, MicrositeRecord } from '@wc/api/lib/domains/pursuit/pursuit.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcBanner } from '@wc/ui/lib/feedback';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { WcDatePipe } from '@wc/ui/lib/format/pipes';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { PURSUIT, problemText, pursuitContext } from './pursuit-context';

const PERSONA_PREVIEW_PAGES: Record<ClientRoleCode, readonly string[]> = {
  PBE: ['Welcome & Overview', 'How It Works (Journeys)', 'Capability Map', 'Requirements & Fit', 'Choose Features', 'Your Brand', 'Try the Sandbox', 'Questions'],
  PIT: ['Welcome & Overview', 'Technical Requirements & Fit', 'Hosting & Estimate (Edit)', 'Documents & Mutual NDA (Sign)', 'Sandbox Setup', 'Try the Sandbox', 'Questions'],
  PSP: ['Welcome & Overview', 'Proposal (Accept / Request Change)', 'Plan Together (Tick Milestones)', 'Hosting & Estimate (Read)', 'Questions'],
  PPR: ['Welcome & Overview', 'Documents (Submission & Architecture)', 'Proposal & Versions (Read)', 'Questions'],
};

@Component({
  selector: 'ds-studio-review',
  imports: [FormsModule, RouterLink, TranslocoPipe, WcPageHeader, WcButton, WcBanner, WcSkeleton, WcState, WcDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./pursuit.scss'],
  templateUrl: './studio-review.page.html',
})
export class StudioReviewPage {
  private readonly api = inject(PursuitApi);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = pursuitContext();
  protected readonly PURSUIT = PURSUIT;

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly rooms = signal<readonly MicrositeRecord[]>([]);
  protected readonly selectedId = signal<string>('');
  protected readonly previewRole = signal<ClientRoleCode>('PBE');
  protected readonly returnNote = signal('');
  protected readonly busy = signal(false);

  protected readonly roles: readonly { readonly code: ClientRoleCode; readonly key: string }[] = [
    { code: 'PBE', key: 'pursuit.review.rolePBE' },
    { code: 'PIT', key: 'pursuit.review.rolePIT' },
    { code: 'PSP', key: 'pursuit.review.rolePSP' },
    { code: 'PPR', key: 'pursuit.review.rolePPR' },
  ];

  protected readonly current = computed(() => this.rooms().find((r) => r.id === this.selectedId()) ?? this.rooms()[0] ?? null);
  protected readonly allGuardsPassed = computed(() => (this.current()?.guards ?? []).every((g) => g.status === 'pass'));
  protected readonly previewPages = computed(() => PERSONA_PREVIEW_PAGES[this.previewRole()]);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const res = await firstValueFrom(this.api.listMicrosites());
      this.rooms.set(res.items);
      const q = this.route.snapshot.queryParamMap.get('room');
      const pick = q && res.items.some((r) => r.id === q) ? q : (res.items[0]?.id ?? '');
      this.selectedId.set(pick);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  private replace(updated: MicrositeRecord): void {
    this.rooms.update((list) => list.map((r) => (r.id === updated.id ? updated : r)));
  }

  protected async resolveGuard(guardId: string): Promise<void> {
    const r = this.current();
    if (!r || this.busy()) return;
    this.busy.set(true);
    try {
      this.replace(await firstValueFrom(this.api.resolveGuard(r.id, guardId, r.version)));
      this.toast.show({ tone: 'success', message: this.i18n.translate('pursuit.review.resolvedToast') });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('pursuit.review.failed')) });
    } finally {
      this.busy.set(false);
    }
  }

  protected async submitForApproval(): Promise<void> {
    const r = this.current();
    if (!r || this.busy()) return;
    this.busy.set(true);
    try {
      this.replace(await firstValueFrom(this.api.submitMicrositeForApproval(r.id, r.version)));
      this.toast.show({ tone: 'success', message: this.i18n.translate('pursuit.review.submittedToast') });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('pursuit.review.failed')) });
    } finally {
      this.busy.set(false);
    }
  }

  protected async approve(): Promise<void> {
    const r = this.current();
    if (!r || this.busy()) return;
    this.busy.set(true);
    try {
      this.replace(await firstValueFrom(this.api.approveMicrosite(r.id, r.version)));
      this.toast.show({ tone: 'success', message: this.i18n.translate('pursuit.review.approvedToast') });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('pursuit.review.failed')) });
    } finally {
      this.busy.set(false);
    }
  }

  protected async returnDraft(): Promise<void> {
    const r = this.current();
    if (!r || this.busy() || this.returnNote().trim().length < 4) return;
    this.busy.set(true);
    try {
      this.replace(await firstValueFrom(this.api.returnMicrosite(r.id, r.version, this.returnNote().trim())));
      this.returnNote.set('');
      this.toast.show({ tone: 'success', message: this.i18n.translate('pursuit.review.returnedToast') });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('pursuit.review.failed')) });
    } finally {
      this.busy.set(false);
    }
  }

  protected async copyLink(url: string): Promise<void> {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(url);
      this.toast.show({ tone: 'success', message: this.i18n.translate('pursuit.common.linkCopied') });
    } catch {
      this.toast.show({ tone: 'error', message: this.i18n.translate('pursuit.common.linkCopyFailed') });
    }
  }
}
