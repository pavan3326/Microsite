import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { PursuitApi } from '@wc/api/lib/domains/pursuit/pursuit.api';
import type { ClientRoleCode, MicrositeDocument, MicrositeRecord, MicrositeSection, MicrositeSectionKind } from '@wc/api/lib/domains/pursuit/pursuit.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcBanner } from '@wc/ui/lib/feedback';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { WcDatePipe } from '@wc/ui/lib/format/pipes';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { PURSUIT, problemText, pursuitContext } from './pursuit-context';

const MAX_DOC_BYTES = 2 * 1024 * 1024;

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

  // Visual section & brand authoring state (Wave 2: UXR-009, UXR-013..016)
  protected readonly draftSections = signal<EditableSection[]>([]);
  protected readonly draftPrimaryColor = signal('#1D4A33');
  protected readonly draftAccentColor = signal('#BF9659');
  protected readonly draftMonogram = signal('DS');
  protected readonly draftNotes = signal('');
  protected readonly draftNdaRequired = signal(true);
  protected readonly draftNdaSummary = signal('');
  protected readonly dirty = signal(false);

  // Real document upload state (Wave 2: UXR-010, UXR-015)
  protected readonly docTitle = signal('');
  protected readonly docCategory = signal<'submission' | 'technical' | 'security'>('submission');
  protected readonly docSummary = signal('');
  protected readonly docRequiresNda = signal(true);
  protected readonly docFileName = signal('');
  protected readonly docMimeType = signal('application/octet-stream');
  protected readonly docBase64 = signal('');
  protected readonly docFileSizeLabel = signal('');
  protected readonly docReading = signal(false);
  protected readonly docError = signal('');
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

  constructor() {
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
      this.docError.set('File is larger than 2 MB. Choose a smaller document.');
      this.docFileName.set('');
      this.docBase64.set('');
      this.docFileSizeLabel.set('');
      this.docReading.set(false);
      return;
    }
    this.docFileName.set(file.name);
    this.docMimeType.set(file.type || 'application/octet-stream');
    this.docFileSizeLabel.set(file.size < 1024 ? `${file.size} B` : `${Math.max(1, Math.round(file.size / 1024))} KB`);
    this.docBase64.set('');
    this.docReading.set(true);
    if (!this.docTitle().trim()) {
      this.docTitle.set(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      this.docBase64.set(comma >= 0 ? result.slice(comma + 1) : result);
      this.docReading.set(false);
    };
    reader.onerror = () => {
      this.docError.set('Could not read the selected file.');
      this.docReading.set(false);
    };
    reader.readAsDataURL(file);
  }

  protected async uploadDocument(): Promise<void> {
    const r = this.current();
    if (!r || this.busy() || this.docReading() || !this.canEditDraft()) return;
    const title = this.docTitle().trim();
    const fileName = this.docFileName().trim();
    if (!title || !fileName) {
      this.docError.set('Select a file and enter a document title first.');
      return;
    }
    this.busy.set(true);
    this.docError.set('');
    try {
      const updated = await firstValueFrom(
        this.api.addMicrositeDocument(r.id, r.version, {
          title,
          category: this.docCategory(),
          summary: this.docSummary().trim() || undefined,
          fileName,
          mimeType: this.docMimeType(),
          requiresNda: this.docRequiresNda(),
          contentBase64: this.docBase64() || undefined,
        }),
      );
      this.replace(updated);
      this.docTitle.set('');
      this.docSummary.set('');
      this.docFileName.set('');
      this.docBase64.set('');
      this.docFileSizeLabel.set('');
      this.toast.show({ tone: 'success', message: 'Document uploaded to the microsite.' });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('pursuit.review.failed')) });
    } finally {
      this.busy.set(false);
    }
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
