import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { RoomApi } from '@wc/api/lib/domains/room/room.api';
import type { DocumentCategory, DocumentRoom, RoomDocument } from '@wc/api/lib/domains/room/room.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcBanner } from '@wc/ui/lib/feedback';
import { WcSkeleton } from '@wc/ui/lib/feedback/skeleton.component';
import { WcState } from '@wc/ui/lib/feedback/state.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { WcDatePipe, WcDateTimePipe } from '@wc/ui/lib/format/pipes';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { firstValueFrom } from 'rxjs';
import { ROOM, problemText, roomContext } from './room-context';
import { SectionTabs } from './section-tabs.component';

type CatFilter = 'all' | DocumentCategory;

@Component({
  selector: 'dr-documents',
  imports: [WcPageHeader, WcSkeleton, WcState, WcBanner, WcButton, TranslocoPipe, WcDatePipe, WcDateTimePipe, FormsModule, SectionTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./room.scss', './documents.page.scss'],
  templateUrl: './documents.page.html',
})
export class DocumentsPage {
  private readonly api = inject(RoomApi);
  private readonly toast = inject(WcToastService);
  private readonly i18n = inject(TranslocoService);
  protected readonly ctx = roomContext();
  protected readonly ROOM = ROOM;

  protected readonly room = signal<DocumentRoom | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly category = signal<CatFilter>('all');
  protected readonly signerName = signal('');
  protected readonly busy = signal(false);

  protected readonly categories: readonly { readonly id: CatFilter; readonly labelKey: string }[] = [
    { id: 'all', labelKey: 'room.documents.catAll' },
    { id: 'submission', labelKey: 'room.documents.catSubmission' },
    { id: 'technical', labelKey: 'room.documents.catTechnical' },
    { id: 'security', labelKey: 'room.documents.catSecurity' },
  ];

  protected readonly visibleItems = computed(() => {
    const items = this.room()?.items ?? [];
    const c = this.category();
    return c === 'all' ? items : items.filter((d) => d.category === c);
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.room.set(await firstValueFrom(this.api.getDocuments(this.ctx.roomId())));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected async acceptNda(): Promise<void> {
    const r = this.room();
    if (!r || !r.nda.canAccept || this.busy()) return;
    this.busy.set(true);
    try {
      const updated = await firstValueFrom(this.api.acceptNda(this.ctx.roomId(), r.nda.version, this.signerName().trim()));
      this.room.set(updated);
      this.signerName.set('');
      this.toast.show({ tone: 'success', message: this.i18n.translate('room.documents.ndaAcceptedToast') });
    } catch (e) {
      this.toast.show({ tone: 'error', message: problemText(e, this.i18n.translate('room.documents.failed')) });
    } finally {
      this.busy.set(false);
    }
  }

  protected async download(doc: RoomDocument): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const streamed = await firstValueFrom(this.api.downloadDocumentStream(this.ctx.roomId(), doc.id));
      const fileName = streamed.fileName || doc.fileName;
      this.triggerBlobDownload(fileName, streamed.blob);
      const current = this.room();
      if (current) {
        this.room.set({
          ...current,
          items: current.items.map((item) => (item.id === doc.id ? { ...item, downloads: item.downloads + 1 } : item)),
        });
      }
      this.toast.show({ tone: 'success', message: this.i18n.translate('room.documents.downloaded', { name: fileName }) });
    } catch (e) {
      const msg = await this.errorMessage(e);
      this.toast.show({ tone: 'error', message: msg });
    } finally {
      this.busy.set(false);
    }
  }

  private async errorMessage(e: unknown): Promise<string> {
    const fallback = this.i18n.translate('room.documents.failed');
    if (e && typeof e === 'object' && 'error' in e && (e as { error?: unknown }).error instanceof Blob) {
      try {
        const text = await ((e as { error: Blob }).error).text();
        const parsed = JSON.parse(text) as { detail?: string };
        if (parsed?.detail) return parsed.detail;
      } catch {
        // fall through to standard problemText
      }
    }
    return problemText(e, fallback);
  }

  private triggerBlobDownload(fileName: string, blob: Blob): void {
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // non-browser test environment
    }
  }
}
