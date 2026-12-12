import { HttpClient, HttpEventType } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { injectApiUrl } from '@wc/api/lib/common/api-base';
import { PursuitApi } from '@wc/api/lib/domains/pursuit/pursuit.api';
import type { ClientRoleCode, MicrositeDocument, MicrositeRecord, MicrositeSection, MicrositeSectionKind } from '@wc/api/lib/domains/pursuit/pursuit.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcBanner, WcProgressBar } from '@wc/ui/lib/feedback';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { WcDatePipe } from '@wc/ui/lib/format/pipes';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { Subscription, firstValueFrom } from 'rxjs';
import { PURSUIT, problemText, pursuitContext } from './pursuit-context';

const MAX_DOC_BYTES = 25 * 1024 * 1024;

const PERSONA_PREVIEW_PAGES: Record<ClientRoleCode, readonly string[]> = {
  PBE: ['Welcome & Overview', 'How It Works (Journeys)', 'Capability Map', 'Requirements & Fit', 'Choose Features', 'Your Brand', 'Try the Sandbox', 'Questions'],
  PIT: ['Welcome & Overview', 'Technical Requirements & Fit', 'Hosting & Estimate (Edit)', 'Documents & Mutual NDA (Sign)', 'Sandbox Setup', 'Try the Sandbox', 'Questions'],
  PSP: ['Welcome & Overview', 'Proposal (Accept / Request Change)', 'Plan Together (Tick Milestones)', 'Hosting & Estimate (Read)', 'Questions'],
  PPR: ['Welcome & Overview', 'Documents (Submission & Architecture)', 'Proposal & Versions (Read)', 'Questions'],
};

interface EditableSection {
  id: string;
  kind: MicrositeSectionKind;
  title: string;
  heading: string;
  body: string;
  audience: string;
  visible: boolean;
}

@Component({
  selector: 'ds-studio-review',
  imports: [FormsModule, RouterLink, TranslocoPipe, WcPageHeader, WcButton, WcBanner, WcProgressBar, WcSkeleton, WcState, WcDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./pursuit.scss'],
  templateUrl: './studio-review.page.html',
})
export class StudioReviewPage {
  private readonly api = inject(PursuitApi);
  private readonly http = inject(HttpClient);
  /**
   * DEF-001 (11-Dec-2026): compose-editorial posted to the hard-coded prefix /api/deal-studio/v1, which no controller
   * serves (QuickPursuitAndComposerController is under WebConfig.API = /api/ds/v1). The URL now comes from the shared
   * `injectApiUrl` helper.
   */
  private readonly roomsUrl = injectApiUrl('rooms');
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly docFileInput = viewChild<ElementRef<HTMLInputElement>>('docFileInput');
  private uploadSub: Subscription | null = null;
  protected readonly ctx = pursuitContext();
  protected readonly PURSUIT = PURSUIT;

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly rooms = signal<readonly MicrositeRecord[]>([]);
  protected readonly selectedId = signal<string>('');
  protected readonly previewRole = signal<ClientRoleCode>('PBE');
  protected readonly previewDevice = signal<'desktop' | 'tablet' | 'mobile'>('desktop');
  protected readonly showDiff = signal(false);
  protected readonly composing = signal(false);
  protected readonly returnNote = signal('');
  protected readonly busy = signal(false);

  // Visual section & brand authoring state (Wave 2: UXR-009, UXR-013..016)
  protected readonly draftSections = signal<EditableSection[]>([]);
  protected readonly draftPrimaryColor = signal('#1D4A33');
  protected readonly draftAccentColor = signal('#BF9659');
  protected readonly draftMonogram = signal('DS');
  protected readonly draftNotes = signal('');
  protected readonly draftNdaRequired = signal(true);
  protected readonly draftNdaSummary = signal('');
  protected readonly dirty = signal(false);

  // Real document upload state (Wave 2: UXR-010, UXR-015; object storage streaming up to 25 MB)
  protected readonly docTitle = signal('');
  protected readonly docCategory = signal<'submission' | 'technical' | 'security'>('submission');
  protected readonly docSummary = signal('');
  protected readonly docRequiresNda = signal(true);
  protected readonly docFile = signal<File | null>(null);
  protected readonly docFileName = signal('');
  protected readonly docFileSizeLabel = signal('');
  protected readonly docError = signal('');
  protected readonly uploading = signal(false);
  protected readonly uploadLoadedBytes = signal(0);
  protected readonly uploadTotalBytes = signal(0);
  private readonly syncedRoomId = signal<string>('');

  protected readonly roles: readonly { readonly code: ClientRoleCode; readonly key: string }[] = [
    { code: 'PBE', key: 'pursuit.review.rolePBE' },
    { code: 'PIT', key: 'pursuit.review.rolePIT' },
    { code: 'PSP', key: 'pursuit.review.rolePSP' },
    { code: 'PPR', key: 'pursuit.review.rolePPR' },
  ];

  protected readonly audienceOptions: readonly { readonly value: string; readonly label: string }[] = [
    { value: 'ALL', label: 'All invited personas' },
    { value: 'PBE', label: 'Business evaluator (PBE)' },
    { value: 'PIT', label: 'IT & security lead (PIT)' },
    { value: 'PSP', label: 'Executive sponsor (PSP)' },
    { value: 'PPR', label: 'Procurement lead (PPR)' },
    { value: 'PBE,PSP', label: 'Business evaluator & sponsor (PBE, PSP)' },
    { value: 'PBE,PIT', label: 'Business evaluator & IT (PBE, PIT)' },
    { value: 'PIT,PPR', label: 'IT & procurement (PIT, PPR)' },
    { value: 'PSP,PPR', label: 'Sponsor & procurement (PSP, PPR)' },
  ];

  protected readonly current = computed(() => this.rooms().find((r) => r.id === this.selectedId()) ?? this.rooms()[0] ?? null);
  protected readonly canEditDraft = computed(() => {
    const r = this.current();
    return !!r && r.access.edit && (r.status === 'draft' || r.status === 'returned');
  });
  protected readonly allGuardsPassed = computed(() => (this.current()?.guards ?? []).every((g) => g.status === 'pass'));
  protected readonly previewPages = computed(() => PERSONA_PREVIEW_PAGES[this.previewRole()]);
  protected readonly previewSections = computed(() => {
    const role = this.previewRole();
    return this.draftSections().filter((s) => {
      if (!s.visible) return false;
      const aud = (s.audience || 'ALL').toUpperCase();
      return aud === 'ALL' || aud.split(',').map((a) => a.trim()).includes(role);
    });
  });
  protected readonly currentDocs = computed<readonly MicrositeDocument[]>(() => this.current()?.documents ?? []);

  protected async composeEditorial(): Promise<void> {
    const r = this.current();
    if (!r || this.composing()) return;
    this.composing.set(true);
    try {
      // DEF-001 (11-Dec-2026): the body sent `templateId: 'TPL-TRANSFORMATION-8'`, a key and value the controller does not
      // read (it reads templateCode, one of its EDITORIAL_TEMPLATES codes), so the choice was silently dropped. The
      // intended 8-section transformation template is EXECUTIVE_TRANSFORMATION. oppRef is not sent: MicrositeRecord has
      // no opportunity reference, and the controller's fallback to a fixed demo opportunity is a server-side defect.
      await firstValueFrom(this.http.post(this.roomsUrl(`${encodeURIComponent(r.id)}/compose-editorial`), {
        templateCode: 'EXECUTIVE_TRANSFORMATION',
      }));
      this.toast.show({ tone: 'success', message: 'AI editorial blueprint composed for this Deal Room.' });
    } catch {
      this.toast.show({ tone: 'error', message: 'Could not run AI editorial compose.' });
    } finally {
      this.composing.set(false);
    }
  }
  protected readonly uploadPercent = computed(() => {
    const total = this.uploadTotalBytes();
    if (total <= 0) return 0;
    return Math.min(100, Math.round((this.uploadLoadedBytes() / total) * 100));
  });
  protected readonly uploadProgressLabel = computed(() => {
    const name = this.docFileName() || 'document';
    return this.uploadPercent() >= 100 ? `Finalising ${name}…` : `Uploading ${name}…`;
  });
  protected readonly uploadProgressValueText = computed(
    () => `${this.uploadPercent()}% · ${this.formatFileSize(this.uploadLoadedBytes())} / ${this.formatFileSize(this.uploadTotalBytes())}`,
  );

  constructor() {
    this.destroyRef.onDestroy(() => this.abortActiveUpload());
    effect(() => {
      const r = this.current();
      if (!r || r.id === this.syncedRoomId()) return;
      this.syncDraftFromRoom(r);
    });
    void this.load();
  }

  private syncDraftFromRoom(r: MicrositeRecord): void {
    this.syncedRoomId.set(r.id);
    this.draftPrimaryColor.set(r.primaryColor || '#1D4A33');
    this.draftAccentColor.set(r.accentColor || '#BF9659');
    this.draftMonogram.set(r.monogram || 'DS');
    this.draftNotes.set(r.notes || '');
    this.draftNdaRequired.set(r.ndaRequired ?? true);
    this.draftNdaSummary.set(r.ndaSummary || '');
    const list: EditableSection[] = (r.sections ?? []).map((s: MicrositeSection) => ({
      id: s.id,
      kind: s.kind,
      title: s.title,
      heading: s.heading || '',
      body: s.body || '',
      audience: s.audience || 'ALL',
      visible: s.visible !== false,
    }));
    this.draftSections.set(list);
    this.dirty.set(false);
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const res = await firstValueFrom(this.api.listMicrosites());
      this.syncedRoomId.set('');
      this.rooms.set(res.items);
      const q = this.route.snapshot.queryParamMap.get('room');
      const pick = q && res.items.some((r) => r.id === q) ? q : (res.items[0]?.id ?? '');
      this.selectedId.set(pick);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  private replace(updated: MicrositeRecord, syncDraft = false): void {
    this.rooms.update((list) => list.map((r) => (r.id === updated.id ? updated : r)));
    if (syncDraft) {
      this.syncDraftFromRoom(updated);
    }
  }

  protected markDirty(): void {
    this.dirty.set(true);
  }

  protected moveSection(index: number, delta: -1 | 1): void {
    const nextIdx = index + delta;
    const list = [...this.draftSections()];
    if (nextIdx < 0 || nextIdx >= list.length) return;
    const [item] = list.splice(index, 1);
    list.splice(nextIdx, 0, item);
    this.draftSections.set(list);
    this.dirty.set(true);
  }

  protected updateSectionField(index: number, patch: Partial<EditableSection>): void {
    this.draftSections.update((list) => list.map((s, i) => (i === index ? { ...s, ...patch } : s)));
    this.dirty.set(true);
  }

  protected addCustomSection(): void {
    const idx = this.draftSections().length + 1;
    this.draftSections.update((list) => [
      ...list,
      {
        id: `SEC-CUSTOM-${Date.now().toString(36).slice(-4).toUpperCase()}`,
        kind: 'custom',
        title: `Custom section ${idx}`,
        heading: 'Tailored narrative for the evaluation team',
        body: '',
        audience: 'ALL',
        visible: true,
      },
    ]);
    this.dirty.set(true);
  }

  protected removeSection(index: number): void {
    if (this.draftSections().length <= 1) return;
    this.draftSections.update((list) => list.filter((_, i) => i !== index));
    this.dirty.set(true);
  }

  protected async saveAuthoring(): Promise<void> {
    const r = this.current();
    if (!r || this.busy() || !this.canEditDraft()) return;
    this.busy.set(true);
    try {
      const updated = await firstValueFrom(
        this.api.updateMicrosite(r.id, r.version, {
          primaryColor: this.draftPrimaryColor(),
          accentColor: this.draftAccentColor(),
          monogram: this.draftMonogram().trim().toUpperCase() || r.monogram,
          notes: this.draftNotes(),
          ndaRequired: this.draftNdaRequired(),
          ndaSummary: this.draftNdaSummary(),
          sections: this.draftSections().map((s, i) => ({
            id: s.id,
            kind: s.kind,
            title: s.title.trim() || `Section ${i + 1}`,
            heading: s.heading.trim(),
            body: s.body.trim(),
            audience: s.audience || 'ALL',
            visible: s.visible,
            order: i + 1,
          })),
        }),
      );
      this.replace(updated, true);
      this.toast.show({ tone: 'success', message: 'Microsite sections, branding, and guards saved.' });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('pursuit.review.failed')) });
    } finally {
      this.busy.set(false);
    }
  }

  protected onDocumentFilePicked(event: Event): void {
    this.docError.set('');
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) return;
    if (file.size > MAX_DOC_BYTES) {
      this.docError.set('File is larger than 25 MB. Choose a smaller document.');
      this.docFile.set(null);
      this.docFileName.set('');
      this.docFileSizeLabel.set('');
      return;
    }
    this.docFile.set(file);
    this.docFileName.set(file.name);
    this.docFileSizeLabel.set(this.formatFileSize(file.size));
    if (!this.docTitle().trim()) {
      this.docTitle.set(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
    }
  }

  private formatFileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  protected uploadDocument(): void {
    const r = this.current();
    const file = this.docFile();
    if (!r || this.busy() || !this.canEditDraft()) return;
    const title = this.docTitle().trim();
    if (!title || !file) {
      this.docError.set('Select a file and enter a document title first.');
      return;
    }
    this.busy.set(true);
    this.uploading.set(true);
    this.uploadLoadedBytes.set(0);
    this.uploadTotalBytes.set(file.size);
    this.docError.set('');

    this.uploadSub = this.api
      .uploadMicrositeDocument(r.id, r.version, file, {
        title,
        category: this.docCategory(),
        summary: this.docSummary().trim() || undefined,
        requiresNda: this.docRequiresNda(),
      })
      .subscribe({
        next: (event) => {
          if (event.type === HttpEventType.UploadProgress) {
            const total = event.total && event.total > 0 ? event.total : file.size;
            this.uploadTotalBytes.set(total);
            this.uploadLoadedBytes.set(Math.min(event.loaded, total));
          } else if (event.type === HttpEventType.Response) {
            const updated = event.body;
            this.resetUploadState();
            if (updated) {
              this.replace(updated);
            }
            this.docTitle.set('');
            this.docSummary.set('');
            this.docFile.set(null);
            this.docFileName.set('');
            this.docFileSizeLabel.set('');
            const fileInput = this.docFileInput()?.nativeElement;
            if (fileInput) fileInput.value = '';
            this.toast.show({ tone: 'success', message: 'Document uploaded to the microsite.' });
          }
        },
        error: (e) => {
          this.resetUploadState();
          this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('pursuit.review.failed')) });
        },
        complete: () => {
          if (this.uploading()) {
            this.resetUploadState();
          }
        },
      });
  }

  protected cancelUpload(): void {
    if (!this.uploadSub && !this.uploading()) return;
    this.abortActiveUpload();
    this.toast.show({ tone: 'info', message: 'Document upload cancelled.' });
  }

  private abortActiveUpload(): void {
    if (this.uploadSub) {
      this.uploadSub.unsubscribe();
    }
    this.resetUploadState();
  }

  private resetUploadState(): void {
    this.uploadSub = null;
    this.uploading.set(false);
    this.busy.set(false);
    this.uploadLoadedBytes.set(0);
    this.uploadTotalBytes.set(0);
  }

  protected async removeDocument(docId: string): Promise<void> {
    const r = this.current();
    if (!r || this.busy() || !this.canEditDraft()) return;
    this.busy.set(true);
    try {
      const updated = await firstValueFrom(this.api.deleteMicrositeDocument(r.id, docId, r.version));
      this.replace(updated);
      this.toast.show({ tone: 'success', message: 'Document removed from the microsite.' });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('pursuit.review.failed')) });
    } finally {
      this.busy.set(false);
    }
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
      this.replace(await firstValueFrom(this.api.submitMicrositeForApproval(r.id, r.version)), true);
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
      this.replace(await firstValueFrom(this.api.approveMicrosite(r.id, r.version)), true);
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
      this.replace(await firstValueFrom(this.api.returnMicrosite(r.id, r.version, this.returnNote().trim())), true);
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
