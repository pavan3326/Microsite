import { HttpEvent, HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import { PursuitApi } from '@wc/api/lib/domains/pursuit/pursuit.api';
import type { MicrositeRecord } from '@wc/api/lib/domains/pursuit/pursuit.models';
import { WC_ENVIRONMENT, WC_MARKET, WcEntitlementService } from '@wc/core';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { asyncScheduler, scheduled } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StudioReviewPage } from './studio-review.page';

class InlineTranslocoLoader implements TranslocoLoader {
  getTranslation() {
    return scheduled([{}], asyncScheduler);
  }
}

function makeDraftRoom(overrides: Partial<MicrositeRecord> = {}): MicrositeRecord {
  return {
    id: 'RM-TEST-1',
    version: 3,
    accountName: 'Meridian Wealth Zurich',
    websiteUrl: 'https://meridian.example',
    productLine: 'Intellect Wealth',
    engagementType: 'new-logo',
    templateId: 'tpl-uk-private-wealth',
    templateName: 'UK Private Wealth',
    status: 'draft',
    primaryColor: '#1D4A33',
    accentColor: '#BF9659',
    monogram: 'MW',
    expiryDays: 45,
    notes: 'Welcome note',
    ownerName: 'Priya Menon',
    updatedAt: '2026-12-11T10:00:00Z',
    guards: [],
    versions: [],
    guests: [],
    sections: [],
    documents: [],
    ndaRequired: true,
    ndaSummary: '',
    access: { edit: true, approve: false, manageGuests: true },
    ...overrides,
  };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('PursuitApi.uploadMicrositeDocument', () => {
  let api: PursuitApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: WC_ENVIRONMENT, useValue: { apiBaseUrl: '', useMockApi: false } },
        { provide: WC_MARKET, useValue: { apiBasePath: '/api/ds/v1' } },
      ],
    });
    api = TestBed.inject(PursuitApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('requests reportProgress and observe events with multipart FormData and If-Match', () => {
    const file = new File([new Uint8Array(1024)], 'Security_Pack.pdf', { type: 'application/pdf' });
    const events: HttpEvent<MicrositeRecord>[] = [];

    api
      .uploadMicrositeDocument('RM-TEST-1', 3, file, {
        title: 'ISO 27001 Pack',
        category: 'security',
        summary: 'Confidential security dossier',
        requiresNda: true,
      })
      .subscribe((ev) => events.push(ev));

    const req = http.expectOne('/api/ds/v1/pursuit/rooms/RM-TEST-1/documents');
    expect(req.request.method).toBe('POST');
    expect(req.request.reportProgress).toBe(true);
    expect(req.request.headers.get('If-Match')).toBe('"3"');
    expect(req.request.body instanceof FormData).toBe(true);

    const form = req.request.body as FormData;
    expect(form.get('title')).toBe('ISO 27001 Pack');
    expect(form.get('category')).toBe('security');
    expect(form.get('summary')).toBe('Confidential security dossier');
    expect(form.get('requiresNda')).toBe('true');
    expect(form.get('fileName')).toBe('Security_Pack.pdf');
    expect(form.get('mimeType')).toBe('application/pdf');

    req.event({ type: HttpEventType.UploadProgress, loaded: 512, total: 1024 });
    req.flush(makeDraftRoom({ version: 4 }));

    expect(events.some((e) => e.type === HttpEventType.UploadProgress && e.loaded === 512 && e.total === 1024)).toBe(true);
    expect(events.some((e) => e.type === HttpEventType.Response && e.body?.version === 4)).toBe(true);
  });
});

describe('StudioReviewPage live upload progress and cancellation', () => {
  let http: HttpTestingController;
  let toastStub: { show: ReturnType<typeof vi.fn> };

  function setupPage() {
    TestBed.resetTestingModule();
    toastStub = { show: vi.fn() };
    TestBed.configureTestingModule({
      imports: [StudioReviewPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideTransloco({
          config: { availableLangs: ['en'], defaultLang: 'en' },
          loader: InlineTranslocoLoader,
        }),
        { provide: WC_ENVIRONMENT, useValue: { apiBaseUrl: '', useMockApi: false } },
        { provide: WC_MARKET, useValue: { apiBasePath: '/api/ds/v1' } },
        { provide: WcToastService, useValue: toastStub },
        { provide: WcEntitlementService, useValue: { granted: signal(new Set<string>()) } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(StudioReviewPage);
    fixture.detectChanges();

    const listReq = http.expectOne('/api/ds/v1/pursuit/rooms');
    listReq.flush({ items: [makeDraftRoom()] });
    return fixture;
  }

  afterEach(() => http.verify());

  function selectFileAndTitle(el: HTMLElement, file: File, title: string, fixture: { detectChanges(): void }) {
    const docsCard = el.querySelector<HTMLElement>('[data-testid="DS-STU-02__documents"]')!;
    const fileInput = docsCard.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(fileInput, 'files', { value: [file], configurable: true });
    fileInput.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    const titleInput = docsCard.querySelector<HTMLInputElement>('input[placeholder="e.g. Executive Proposal Pack"]')!;
    titleInput.value = title;
    titleInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    return docsCard;
  }

  it('displays a determinate progress bar with percentage and bytes transferred and completes cleanly', async () => {
    const fixture = setupPage();
    await flushMicrotasks();
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    const totalBytes = 10 * 1024 * 1024;
    const file = new File([new Uint8Array(16)], 'Security_Bundle.zip', { type: 'application/zip' });
    Object.defineProperty(file, 'size', { value: totalBytes });

    const docsCard = selectFileAndTitle(el, file, 'Security Compliance Bundle', fixture);
    const uploadBtn = Array.from(docsCard.querySelectorAll('button')).find((b) => b.textContent?.includes('Upload to microsite'))!;
    uploadBtn.click();
    fixture.detectChanges();

    const req = http.expectOne('/api/ds/v1/pursuit/rooms/RM-TEST-1/documents');
    expect(req.request.reportProgress).toBe(true);

    // Initial determinate progress bar at 0%
    const progressContainer = docsCard.querySelector('[data-testid="DS-STU-02__upload-progress"]');
    expect(progressContainer).not.toBeNull();
    expect(progressContainer!.textContent).toContain('0% · 0 B / 10.0 MB');
    expect(progressContainer!.textContent).toContain('Uploading Security_Bundle.zip…');

    // Mid-upload progress event (50%)
    req.event({ type: HttpEventType.UploadProgress, loaded: 5 * 1024 * 1024, total: totalBytes });
    fixture.detectChanges();
    expect(progressContainer!.textContent).toContain('50% · 5.0 MB / 10.0 MB');
    expect(uploadBtn.disabled).toBe(true);
    expect(uploadBtn.textContent).toContain('50%');

    // 100% sent, awaiting server storage finalisation
    req.event({ type: HttpEventType.UploadProgress, loaded: totalBytes, total: totalBytes });
    fixture.detectChanges();
    expect(progressContainer!.textContent).toContain('100% · 10.0 MB / 10.0 MB');
    expect(progressContainer!.textContent).toContain('Finalising Security_Bundle.zip…');

    // Server responds with updated room including the uploaded document
    const updatedRoom = makeDraftRoom({
      version: 4,
      documents: [
        {
          id: 'DOC-1',
          title: 'Security Compliance Bundle',
          category: 'submission',
          fileName: 'Security_Bundle.zip',
          mimeType: 'application/zip',
          sizeBytes: totalBytes,
          sizeLabel: '10.0 MB',
          requiresNda: true,
          downloads: 0,
          updatedAt: '2026-12-11T10:01:00Z',
        },
      ],
    });
    req.flush(updatedRoom);
    fixture.detectChanges();

    expect(docsCard.querySelector('[data-testid="DS-STU-02__upload-progress"]')).toBeNull();
    expect(docsCard.querySelector('[data-testid="DS-STU-02__cancel-upload"]')).toBeNull();
    expect(docsCard.textContent).toContain('Security Compliance Bundle');
    expect(docsCard.textContent).toContain('1 file(s)');
    expect(toastStub.show).toHaveBeenCalledWith({ tone: 'success', message: 'Document uploaded to the microsite.' });
  });

  it('cancels an in-flight upload cleanly without leaving the form stuck in a busy state', async () => {
    const fixture = setupPage();
    await flushMicrotasks();
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    const totalBytes = 20 * 1024 * 1024;
    const file = new File([new Uint8Array(16)], 'Large_Proposal.pdf', { type: 'application/pdf' });
    Object.defineProperty(file, 'size', { value: totalBytes });

    const docsCard = selectFileAndTitle(el, file, 'Large Proposal Pack', fixture);
    const uploadBtn = Array.from(docsCard.querySelectorAll('button')).find((b) => b.textContent?.includes('Upload to microsite'))!;
    uploadBtn.click();
    fixture.detectChanges();

    const req = http.expectOne('/api/ds/v1/pursuit/rooms/RM-TEST-1/documents');
    req.event({ type: HttpEventType.UploadProgress, loaded: 4 * 1024 * 1024, total: totalBytes });
    fixture.detectChanges();

    const cancelBtn = docsCard.querySelector<HTMLButtonElement>('[data-testid="DS-STU-02__cancel-upload"]')!;
    expect(cancelBtn).not.toBeNull();
    cancelBtn.click();
    fixture.detectChanges();

    // Underlying XHR/HTTP request is aborted
    expect(req.cancelled).toBe(true);

    // Progress bar and cancel button are removed, form is no longer busy, file & title remain ready for retry
    expect(docsCard.querySelector('[data-testid="DS-STU-02__upload-progress"]')).toBeNull();
    expect(docsCard.querySelector('[data-testid="DS-STU-02__cancel-upload"]')).toBeNull();
    expect(uploadBtn.disabled).toBe(false);
    expect(uploadBtn.textContent).toContain('Upload to microsite');
    expect(docsCard.textContent).toContain('Selected: Large_Proposal.pdf');
    expect(toastStub.show).toHaveBeenCalledWith({ tone: 'info', message: 'Document upload cancelled.' });
  });

  it('resets busy and uploading state cleanly if the upload fails', async () => {
    const fixture = setupPage();
    await flushMicrotasks();
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    const file = new File([new Uint8Array(16)], 'Broken.pdf', { type: 'application/pdf' });

    const docsCard = selectFileAndTitle(el, file, 'Broken Pack', fixture);
    const uploadBtn = Array.from(docsCard.querySelectorAll('button')).find((b) => b.textContent?.includes('Upload to microsite'))!;
    uploadBtn.click();
    fixture.detectChanges();

    const req = http.expectOne('/api/ds/v1/pursuit/rooms/RM-TEST-1/documents');
    req.flush({ detail: 'Storage temporarily unavailable' }, { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();

    expect(docsCard.querySelector('[data-testid="DS-STU-02__upload-progress"]')).toBeNull();
    expect(uploadBtn.disabled).toBe(false);
    expect(toastStub.show).toHaveBeenCalledWith(expect.objectContaining({ tone: 'error' }));
  });
});
