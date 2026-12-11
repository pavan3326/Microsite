import { HttpEventType } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { OfflineArtifactApi } from '@wc/api/lib/domains/artifacts/offline-artifact.api';
import type { OfflineArtifact, OfflineArtifactCategory, OfflineScopeType } from '@wc/api/lib/domains/artifacts/offline-artifact.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { formatDateTime } from '@wc/ui/lib/format/format';
import { Subscription, firstValueFrom } from 'rxjs';

const DEFAULT_CATEGORIES: readonly OfflineArtifactCategory[] = [
  { code: 'OFFLINE_PACK', label: 'Offline completed pack' },
  { code: 'RFP_RESPONSE', label: 'Offline RFP response (Excel / Word)' },
  { code: 'COMMERCIAL_SHEET', label: 'Commercial pricing / order form' },
  { code: 'MEETING_NOTES', label: 'Offline meeting notes / deck' },
  { code: 'SECURITY_PACK', label: 'Security & compliance pack' },
  { code: 'SIGNED_SOW', label: 'Signed SOW / contract' },
];

/**
 * Reusable Offline Document Upload panel.
 * Lets sales, presales, commercial, and delivery teams who complete work offline
 * upload PDF, Office (DOCX/XLSX/PPTX), CSV, image, or ZIP files (up to 25 MB)
 * directly into the active Deal Studio workspace.
 */
@Component({
  selector: 'ds-offline-upload-panel',
  imports: [FormsModule, WcButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .off-panel {
      display: grid;
      gap: 0.75rem;
      padding: 1rem;
      margin-top: 1rem;
      border-radius: 10px;
      background: var(--wc-surface-subtle, #f7f9f7);
      border: 1px dashed var(--wc-border-subtle, #c8d4c8);
    }
    .off-panel__head {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem 1rem;
      align-items: center;
      justify-content: space-between;
    }
    .off-panel__title {
      margin: 0;
      font-size: 0.98rem;
      font-weight: 700;
      color: #163022;
    }
    .off-panel__sub {
      margin: 0.2rem 0 0;
      font-size: 0.82rem;
      color: #4a5c50;
    }
    .off-form {
      display: grid;
      gap: 0.6rem;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      align-items: end;
    }
    .off-field {
      display: grid;
      gap: 0.25rem;
      font-size: 0.78rem;
      font-weight: 600;
      color: #36493d;
    }
    .off-input {
      padding: 0.42rem 0.55rem;
      border: 1px solid #c5d1c5;
      border-radius: 6px;
      font-size: 0.84rem;
      background: #ffffff;
    }
    .off-list {
      display: grid;
      gap: 0.5rem;
    }
    .off-row {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem 1rem;
      align-items: center;
      justify-content: space-between;
      padding: 0.6rem 0.75rem;
      border-radius: 8px;
      background: #ffffff;
      border: 1px solid #dce3dc;
    }
    .off-meta {
      font-size: 0.78rem;
      color: #526458;
      margin-top: 0.15rem;
    }
    .off-badge {
      display: inline-block;
      padding: 0.12rem 0.45rem;
      border-radius: 999px;
      font-size: 0.72rem;
      font-weight: 600;
      background: #e9f1ec;
      color: #1d4a33;
      margin-right: 0.4rem;
    }
    .off-actions {
      display: flex;
      gap: 0.4rem;
      align-items: center;
    }
  `,
  template: `
    @if (scopeRef()) {
      <section class="off-panel" data-testid="DS-OFFLINE-UPLOAD">
        <div class="off-panel__head">
          <div>
            <h3 class="off-panel__title">{{ heading() }}</h3>
            <p class="off-panel__sub">{{ subtitle() }}</p>
          </div>
          @if (!readOnly()) {
            <button type="button" wcButton variant="ghost" (click)="showForm.set(!showForm())">
              {{ showForm() ? 'Hide upload form' : 'Upload offline file' }}
            </button>
          }
        </div>

        @if (showForm() && !readOnly()) {
          <div class="off-form">
            <label class="off-field">
              <span>Document type</span>
              <select class="off-input" [ngModel]="category()" (ngModelChange)="category.set($event)">
                @for (cat of activeCategories(); track cat.code) {
                  <option [value]="cat.code">{{ cat.label }}</option>
                }
              </select>
            </label>
            <label class="off-field">
              <span>Title (optional)</span>
              <input class="off-input" type="text" [ngModel]="title()" (ngModelChange)="title.set($event)" placeholder="Defaults to filename" />
            </label>
            <label class="off-field">
              <span>Offline note (optional)</span>
              <input class="off-input" type="text" [ngModel]="notes()" (ngModelChange)="notes.set($event)" placeholder="e.g. Finalised with client offline" />
            </label>
            <label class="off-field">
              <span>File (PDF, Word, Excel, PPT, CSV, ZIP · max 25 MB)</span>
              <input class="off-input" type="file" (change)="onFileSelected($event)" />
            </label>
          </div>
          <div class="off-actions">
            <button type="button" wcButton variant="primary" [disabled]="uploading() || !selectedFile()" (click)="upload()">
              {{ uploading() ? ('Uploading… ' + uploadProgress() + '%') : 'Upload to workspace' }}
            </button>
            @if (uploading()) {
              <progress [value]="uploadProgress()" max="100" style="width: 140px; height: 10px;" aria-label="Upload progress"></progress>
              <button type="button" wcButton variant="ghost" (click)="cancelUpload()" data-testid="DS-OFFLINE-CANCEL-UPLOAD">Cancel</button>
            } @else if (selectedFile(); as f) {
              <span class="off-meta">{{ f.name }} ({{ formatSize(f.size) }})</span>
            }
          </div>
        }

        @if (items().length === 0) {
          <p class="off-meta" style="margin: 0;">No offline files uploaded for {{ scopeRef() }} yet.</p>
        } @else {
          <div class="off-list">
            @for (item of items(); track item.id) {
              <div class="off-row">
                <div>
                  <div>
                    <span class="off-badge">{{ categoryLabel(item.category) }}</span>
                    <strong>{{ item.title }}</strong>
                  </div>
                  <div class="off-meta">
                    {{ item.fileName }} · {{ formatSize(item.sizeBytes) }} · Uploaded by {{ item.uploadedByName }} on {{ when(item.uploadedAt) }}
                    @if (item.offlineNotes) { · {{ item.offlineNotes }} }
                  </div>
                </div>
                <div class="off-actions">
                  <button type="button" wcButton variant="ghost" (click)="download(item)">Download</button>
                  @if (!readOnly()) {
                    <button type="button" wcButton variant="ghost" [disabled]="uploading()" (click)="remove(item)">Remove</button>
                  }
                </div>
              </div>
            }
          </div>
        }
      </section>
    }
  `,
})
export class OfflineUploadPanel {
  private readonly api = inject(OfflineArtifactApi);
  private readonly toast = inject(WcToastService);

  readonly scopeType = input.required<OfflineScopeType>();
  readonly scopeRef = input.required<string>();
  readonly heading = input('Offline documents & completed packs');
  readonly subtitle = input('Completed this offline? Upload PDF, Word, Excel, PowerPoint, CSV, or ZIP files (up to 25 MB) directly here.');
  readonly categories = input<readonly OfflineArtifactCategory[]>(DEFAULT_CATEGORIES);
  readonly readOnly = input(false);

  protected readonly items = signal<readonly OfflineArtifact[]>([]);
  protected readonly showForm = signal(false);
  protected readonly uploading = signal(false);
  protected readonly uploadProgress = signal(0);
  private activeUpload: Subscription | null = null;
  protected readonly category = signal('OFFLINE_PACK');
  protected readonly title = signal('');
  protected readonly notes = signal('');
  protected readonly selectedFile = signal<File | null>(null);
  protected readonly when = (v: string | null | undefined) => (v ? formatDateTime(v) : '');

  constructor() {
    effect(() => {
      const cats = this.categories();
      if (cats.length > 0 && !cats.some((c) => c.code === this.category())) {
        this.category.set(cats[0].code);
      }
    });
    effect(() => {
      const st = this.scopeType();
      const sr = this.scopeRef();
      if (st && sr) void this.load(st, sr);
    });
  }

  protected activeCategories(): readonly OfflineArtifactCategory[] {
    const cats = this.categories();
    return cats.length > 0 ? cats : DEFAULT_CATEGORIES;
  }

  protected categoryLabel(code: string): string {
    return this.activeCategories().find((c) => c.code === code)?.label ?? code.replace(/_/g, ' ');
  }

  protected onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    this.selectedFile.set(input?.files?.[0] ?? null);
  }

  private async load(scopeType: OfflineScopeType, scopeRef: string): Promise<void> {
    try {
      this.items.set(await firstValueFrom(this.api.list(scopeType, scopeRef)));
    } catch {
      this.items.set([]);
    }
  }

  protected upload(): void {
    const file = this.selectedFile();
    if (!file || this.uploading()) return;
    this.uploading.set(true);
    this.uploadProgress.set(0);
    this.activeUpload = this.api
      .uploadWithProgress(this.scopeType(), this.scopeRef(), file, {
        category: this.category(),
        title: this.title().trim() || undefined,
        offlineNotes: this.notes().trim() || undefined,
      })
      .subscribe({
        next: (event) => {
          if (event.type === HttpEventType.UploadProgress) {
            const pct = event.total ? Math.min(99, Math.round((100 * event.loaded) / event.total)) : 50;
            this.uploadProgress.set(pct);
          } else if (event.type === HttpEventType.Response && event.body) {
            this.uploadProgress.set(100);
            this.title.set('');
            this.notes.set('');
            this.selectedFile.set(null);
            this.showForm.set(false);
            this.uploading.set(false);
            this.activeUpload = null;
            this.toast.show({ tone: 'success', message: `${event.body.fileName} uploaded.` });
            void this.load(this.scopeType(), this.scopeRef());
          }
        },
        error: () => {
          this.uploading.set(false);
          this.uploadProgress.set(0);
          this.activeUpload = null;
          this.toast.show({ tone: 'error', message: 'Upload failed. Check file type and 25 MB size limit.' });
        },
      });
  }

  protected cancelUpload(): void {
    this.activeUpload?.unsubscribe();
    this.activeUpload = null;
    this.uploading.set(false);
    this.uploadProgress.set(0);
    this.toast.show({ tone: 'info', message: 'Upload cancelled.' });
  }

  protected async download(item: OfflineArtifact): Promise<void> {
    try {
      const blob = await firstValueFrom(this.api.download(item.id));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      this.toast.show({ tone: 'error', message: 'Could not download file.' });
    }
  }

  protected async remove(item: OfflineArtifact): Promise<void> {
    if (this.uploading()) return;
    this.uploading.set(true);
    try {
      await firstValueFrom(this.api.delete(item.id));
      this.toast.show({ tone: 'success', message: `${item.fileName} removed.` });
      await this.load(this.scopeType(), this.scopeRef());
    } catch {
      this.toast.show({ tone: 'error', message: 'Could not remove uploaded file.' });
    } finally {
      this.uploading.set(false);
    }
  }

  protected formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
}
