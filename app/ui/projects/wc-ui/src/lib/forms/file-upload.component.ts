import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { HttpEvent, HttpEventType } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatProgressBar } from '@angular/material/progress-bar';
import {
  LucideCircleCheck,
  LucideCircleX,
  LucideFile,
  LucideFileImage,
  LucideFileText,
  LucideRotateCw,
  LucideUpload,
  LucideX,
} from '@lucide/angular';
import { Observable, Subscription } from 'rxjs';
import { WcButton } from '../actions/button.component';
import { WcIconButton } from '../actions/icon-button.component';
import { wcUniqueId } from '../core/id';
import { WcIcon } from '../core/icon.component';
import { WcSpinner } from '../feedback/spinner.component';

export type WcUploadStatus = 'queued' | 'uploading' | 'scanning' | 'uploaded' | 'rejected' | 'failed';

export interface WcUploadedFile {
  id: string;
  name: string;
  size: number;
  type: string;
  status: WcUploadStatus;
  /** 0-100 while uploading. */
  progress?: number;
  error?: string;
  /** The File, kept for Retry; absent for files already stored. */
  file?: File;
}

/** One finished upload: the file's entry and the server's response body (typically the stored file's reference). */
export interface WcUploadResponse<B = unknown> {
  file: WcUploadedFile;
  body: B;
}

const TYPE_NAMES: Record<string, string> = {
  'application/pdf': 'PDF',
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
  'text/csv': 'CSV',
  // Deal Studio slice 1a (8 Dec 2026): meeting minutes and transcripts.
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word',
  'text/plain': 'TXT',
  'text/vtt': 'VTT',
};

export function wcFileSizeText(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * B9.31 File upload with per-file status. The "Choose files" button is the primary control;
 * drag-and-drop is an enhancement. Constraints are stated before the user chooses. Each file is
 * uploaded independently (failures are isolated): queued, uploading (progress), checking,
 * uploaded, rejected (type/size, before upload) or failed (Retry).
 */
/** Types a file's extension stands for, where browsers may report no MIME type. */
const EXTENSION_TYPES: Readonly<Record<string, string>> = {
  '.srt': 'application/x-subrip',
  '.vtt': 'text/vtt',
  '.txt': 'text/plain',
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

@Component({
  selector: 'wc-file-upload',
  imports: [WcIcon, WcButton, WcIconButton, WcSpinner, MatProgressBar, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './file-upload.component.html',
  styleUrl: './file-upload.component.scss',
})
export class WcFileUpload {
  readonly accept = input<string[]>(['application/pdf', 'image/jpeg', 'image/png']);
  readonly maxSizeMb = input<number>(20);
  readonly maxFiles = input<number>(10);
  /** The file list's accessible name; defaults to the library's "Upload documents". */
  readonly label = input<string>('');
  /** The rules line in the caller's own words ("Excel or CSV, one file, up to 10 MB"). Empty: built from accept, size and count. */
  readonly rules = input<string>('');
  readonly upload = input.required<(f: File) => Observable<HttpEvent<unknown>>>();
  readonly files = model<WcUploadedFile[]>([]);
  readonly removed = output<WcUploadedFile>();
  /** Each successful upload with the server's response body, so the form can save the stored reference (CR-F4-05). */
  readonly uploaded = output<WcUploadResponse>();

  protected readonly id = wcUniqueId('wc-upload');
  protected readonly dragOver = signal(false);
  protected readonly announcement = signal('');
  protected readonly icons = {
    upload: LucideUpload,
    ok: LucideCircleCheck,
    err: LucideCircleX,
    retry: LucideRotateCw,
    x: LucideX,
  };
  private readonly i18n = inject(TranslocoService);
  protected readonly typeList = computed(() => {
    const names = this.accept().map((t) => TYPE_NAMES[t] ?? t);
    return names.length > 1
      ? this.i18n.translate('wc.fileUpload.typeList', { first: names.slice(0, -1).join(', '), last: names[names.length - 1] })
      : names[0];
  });
  protected readonly constraints = computed(
    () => this.rules() || this.i18n.translate('wc.fileUpload.constraints', { types: this.typeList(), size: this.maxSizeMb(), max: this.maxFiles() }),
  );
  protected readonly accepted = computed(() => this.files().filter((f) => f.status !== 'rejected').length);
  protected readonly full = computed(() => this.accepted() >= this.maxFiles());

  private readonly picker = viewChild.required<ElementRef<HTMLInputElement>>('picker');
  private readonly subs = new Map<string, Subscription>();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.subs.forEach((s) => s.unsubscribe()));
  }

  protected choose(): void {
    if (!this.full()) {
      this.picker().nativeElement.click();
    }
  }

  protected picked(list: FileList | null): void {
    if (list) {
      this.add(Array.from(list));
    }
    this.picker().nativeElement.value = '';
  }

  protected dropped(e: DragEvent): void {
    e.preventDefault();
    this.dragOver.set(false);
    if (e.dataTransfer?.files) {
      this.add(Array.from(e.dataTransfer.files));
    }
  }

  protected over(e: DragEvent): void {
    e.preventDefault();
    this.dragOver.set(!this.full());
  }

  /**
   * A file is accepted when its type, or its extension, is in `accept`. `accept` may list MIME types and/or
   * extensions (".srt"). Some browsers report no type for transcript files (.srt, .vtt), so the extension
   * also counts, mapped through the known types (MRP-12, CR-F9-10).
   */
  private accepts(file: File): boolean {
    const accept = this.accept();
    const ext = /\.[^.]+$/.exec(file.name.toLowerCase())?.[0] ?? '';
    return (
      (!!file.type && accept.includes(file.type)) ||
      (!!ext && accept.includes(ext)) ||
      (!!ext && !!EXTENSION_TYPES[ext] && accept.includes(EXTENSION_TYPES[ext]))
    );
  }

  private add(list: File[]): void {
    for (const file of list) {
      if (this.full()) {
        break;
      }
      const entry: WcUploadedFile = { id: wcUniqueId('file'), name: file.name, size: file.size, type: file.type, status: 'queued', file };
      if (!this.accepts(file)) {
        entry.status = 'rejected';
        entry.error = this.i18n.translate('wc.fileUpload.wrongType', { types: this.typeList() });
      } else if (file.size > this.maxSizeMb() * 1024 * 1024) {
        entry.status = 'rejected';
        entry.error = this.i18n.translate('wc.fileUpload.tooLarge', { size: wcFileSizeText(file.size), max: this.maxSizeMb() });
      }
      this.files.update((fs) => [...fs, entry]);
      if (entry.status === 'queued') {
        this.start(entry);
      } else {
        this.announcement.set(this.i18n.translate('wc.fileUpload.announce.rejected', { name: file.name, error: entry.error }));
      }
    }
  }

  private patch(id: string, change: Partial<WcUploadedFile>): void {
    this.files.update((fs) => fs.map((f) => (f.id === id ? { ...f, ...change } : f)));
  }

  private start(entry: WcUploadedFile): void {
    if (!entry.file) {
      return;
    }
    this.patch(entry.id, { status: 'uploading', progress: 0, error: undefined });
    const sub = this.upload()(entry.file).subscribe({
      next: (ev) => {
        if (ev.type === HttpEventType.UploadProgress) {
          const pct = ev.total ? Math.round((100 * ev.loaded) / ev.total) : 0;
          this.patch(entry.id, pct >= 100 ? { status: 'scanning', progress: 100 } : { progress: pct });
        } else if (ev.type === HttpEventType.Response) {
          this.patch(entry.id, { status: 'uploaded', progress: 100 });
          this.announcement.set(this.i18n.translate('wc.fileUpload.announce.uploaded', { name: entry.name }));
          this.uploaded.emit({ file: { ...entry, status: 'uploaded', progress: 100 }, body: ev.body });
        }
      },
      error: () => {
        this.patch(entry.id, { status: 'failed', error: this.i18n.translate('wc.fileUpload.status.failed') });
        this.announcement.set(this.i18n.translate('wc.fileUpload.announce.failed', { name: entry.name }));
      },
    });
    this.subs.set(entry.id, sub);
  }

  protected retry(f: WcUploadedFile): void {
    this.start(f);
  }

  protected remove(f: WcUploadedFile): void {
    this.subs.get(f.id)?.unsubscribe();
    this.subs.delete(f.id);
    this.files.update((fs) => fs.filter((x) => x.id !== f.id));
    this.removed.emit(f);
  }

  protected fileIcon(f: WcUploadedFile) {
    return f.type.startsWith('image/') ? LucideFileImage : f.type === 'application/pdf' ? LucideFileText : LucideFile;
  }

  protected size(f: WcUploadedFile): string {
    return wcFileSizeText(f.size);
  }

  /** Truncate in the middle so the extension stays visible. */
  protected middle(name: string): string {
    if (name.length <= 36) {
      return name;
    }
    return `${name.slice(0, 22)}…${name.slice(-12)}`;
  }
}
