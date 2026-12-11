import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideTransloco, TranslocoLoader } from '@jsverse/transloco';
import type { RfpImport } from '@wc/api/lib/domains/bid-setup/bid-setup.models';
import { WC_ENVIRONMENT, WC_MARKET, WcEntitlementService } from '@wc/core';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { asyncScheduler, of, scheduled } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RfpImportPage } from './rfp-import.page';

class BidSetupTranslocoLoader implements TranslocoLoader {
  getTranslation() {
    return scheduled(
      [
        {
          bidSetup: {
            loadError: 'We could not load this just now',
            import: {
              uploadLabel: 'RFP spreadsheet',
              uploadRules: 'Excel or CSV, one file, up to 10 MB',
              uploadingFile: 'Uploading {{name}}…',
              finalisingFile: 'Finalising {{name}}…',
              cancelUpload: 'Cancel upload',
              uploadCancelled: 'RFP upload cancelled.',
              mapHeading: 'Which columns hold what',
              step: {
                upload: 'Upload',
                map: 'Map columns',
                check: 'Check lines',
                done: 'Create lines',
              },
            },
          },
          wc: {
            fileUpload: {
              choose: 'Choose files',
              drag: 'Drop files here or',
              status: {
                uploading: 'Uploading {{progress}}%',
                scanning: 'Checking',
                uploaded: 'Uploaded',
                failed: 'Upload failed',
                rejected: 'Rejected',
              },
            },
          },
        },
      ],
      asyncScheduler,
    );
  }
}

function makeUploadedImport(overrides: Partial<RfpImport> = {}): RfpImport {
  return {
    id: 11,
    bidRef: 'BID-2027-003',
    version: 1,
    status: 'uploaded',
    fileName: 'Large_RFP.xlsx',
    fileSize: 8 * 1024 * 1024,
    sheet: 'Requirements',
    headerRow: 1,
    mappingSuggested: true,
    columns: [
      { index: 0, letter: 'A', header: 'Ref', sample: '1.1' },
      { index: 1, letter: 'B', header: 'Requirement', sample: 'Support multi-currency accounts' },
    ],
    mapping: { reference: 0, requirement: 1 },
    preview: [{ rowNo: 2, cells: ['1.1', 'Support multi-currency accounts'] }],
    access: { rfpFile: 'edit', columnMapping: 'edit', mergeOrSplit: 'edit' },
    ...overrides,
  };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('RfpImportPage live upload progress and cancellation', () => {
  let http: HttpTestingController;
  let toastStub: { show: ReturnType<typeof vi.fn> };

  function setupPage() {
    TestBed.resetTestingModule();
    toastStub = { show: vi.fn() };
    const queryParamMap = convertToParamMap({ bid: 'BID-2027-003' });

    TestBed.configureTestingModule({
      imports: [RfpImportPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideTransloco({
          config: { availableLangs: ['en'], defaultLang: 'en' },
          loader: BidSetupTranslocoLoader,
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: of(queryParamMap),
            snapshot: { queryParamMap },
          },
        },
        { provide: WC_ENVIRONMENT, useValue: { apiBaseUrl: '', useMockApi: false } },
        { provide: WC_MARKET, useValue: { apiBasePath: '/api/ds/v1' } },
        { provide: WcToastService, useValue: toastStub },
        { provide: WcEntitlementService, useValue: { granted: signal(new Set<string>(['persona.BID'])) } },
      ],
    });

    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(RfpImportPage);
    fixture.detectChanges();

    http.expectOne('/api/ds/v1/bids').flush({ items: [{ ref: 'BID-2027-003', account: 'Meridian Bank', title: 'Core Banking RFP' }] });
    http.expectOne('/api/ds/v1/bids/BID-2027-003/setup').flush({ importStatus: 'none' });
    return fixture;
  }

  afterEach(() => http.verify());

  function pickRfpFile(el: HTMLElement, file: File, fixture: { detectChanges(): void }) {
    const uploadHost = el.querySelector<HTMLElement>('[data-testid="DS-BID-02__upload"]')!;
    const fileInput = uploadHost.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(fileInput, 'files', { value: [file], configurable: true });
    fileInput.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  it('renders WcProgressBar with percentage and bytes transferred and advances on completion', async () => {
    const fixture = setupPage();
    await flushMicrotasks();
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    const totalBytes = 8 * 1024 * 1024;
    const file = new File([new Uint8Array(16)], 'Large_RFP.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    Object.defineProperty(file, 'size', { value: totalBytes });

    pickRfpFile(el, file, fixture);

    const req = http.expectOne('/api/ds/v1/bids/BID-2027-003/imports');
    expect(req.request.method).toBe('POST');
    expect(req.request.reportProgress).toBe(true);

    // Initial progress bar at 0%
    const progressContainer = el.querySelector('[data-testid="DS-BID-02__upload-progress"]');
    expect(progressContainer).not.toBeNull();
    expect(progressContainer!.querySelector('wc-progress-bar')).not.toBeNull();
    expect(progressContainer!.textContent).toContain('0% · 0 B / 8.0 MB');
    expect(progressContainer!.textContent).toContain('Uploading Large_RFP.xlsx…');

    // Mid-upload progress event (50%)
    req.event({ type: HttpEventType.UploadProgress, loaded: 4 * 1024 * 1024, total: totalBytes });
    fixture.detectChanges();
    expect(progressContainer!.textContent).toContain('50% · 4.0 MB / 8.0 MB');
    expect(progressContainer!.textContent).toContain('Uploading Large_RFP.xlsx…');

    // 100% uploaded, awaiting server parsing
    req.event({ type: HttpEventType.UploadProgress, loaded: totalBytes, total: totalBytes });
    fixture.detectChanges();
    expect(progressContainer!.textContent).toContain('100% · 8.0 MB / 8.0 MB');
    expect(progressContainer!.textContent).toContain('Finalising Large_RFP.xlsx…');

    // Server responds with the parsed import -> advances to map step
    req.flush(makeUploadedImport());
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="DS-BID-02__upload-progress"]')).toBeNull();
    expect(el.querySelector('[data-testid="DS-BID-02__cancel-upload"]')).toBeNull();
    expect(el.textContent).toContain('Which columns hold what');
  });

  it('cancels an in-flight RFP upload cleanly without leaving the form stuck in a busy state', async () => {
    const fixture = setupPage();
    await flushMicrotasks();
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    const totalBytes = 9 * 1024 * 1024;
    const file = new File([new Uint8Array(16)], 'Slow_RFP.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    Object.defineProperty(file, 'size', { value: totalBytes });

    pickRfpFile(el, file, fixture);

    const req = http.expectOne('/api/ds/v1/bids/BID-2027-003/imports');
    req.event({ type: HttpEventType.UploadProgress, loaded: 3 * 1024 * 1024, total: totalBytes });
    fixture.detectChanges();

    const cancelBtn = el.querySelector<HTMLButtonElement>('[data-testid="DS-BID-02__cancel-upload"]')!;
    expect(cancelBtn).not.toBeNull();
    cancelBtn.click();
    fixture.detectChanges();

    // Underlying HTTP request is aborted
    expect(req.cancelled).toBe(true);

    // Progress bar and cancel button disappear; no error banner; toast shown
    expect(el.querySelector('[data-testid="DS-BID-02__upload-progress"]')).toBeNull();
    expect(el.querySelector('[data-testid="DS-BID-02__cancel-upload"]')).toBeNull();
    expect(el.querySelector('[data-testid="DS-BID-02__upload-error"]')).toBeNull();
    expect(toastStub.show).toHaveBeenCalledWith({ tone: 'info', message: 'RFP upload cancelled.' });

    // User can immediately pick another file without the uploader being stuck full or busy
    const retryFile = new File([new Uint8Array(16)], 'Retry_RFP.csv', { type: 'text/csv' });
    Object.defineProperty(retryFile, 'size', { value: 2048 });
    pickRfpFile(el, retryFile, fixture);

    const retryReq = http.expectOne('/api/ds/v1/bids/BID-2027-003/imports');
    expect(el.querySelector('[data-testid="DS-BID-02__upload-progress"]')?.textContent).toContain('0% · 0 B / 2 KB');
    retryReq.flush(makeUploadedImport({ fileName: 'Retry_RFP.csv', fileSize: 2048 }));
    fixture.detectChanges();
    expect(el.textContent).toContain('Which columns hold what');
  });

  it('resets uploading state and shows an error banner when the upload fails', async () => {
    const fixture = setupPage();
    await flushMicrotasks();
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    const file = new File([new Uint8Array(16)], 'Broken.csv', { type: 'text/csv' });

    pickRfpFile(el, file, fixture);

    const req = http.expectOne('/api/ds/v1/bids/BID-2027-003/imports');
    req.flush({ detail: 'Unable to parse spreadsheet' }, { status: 422, statusText: 'Unprocessable Entity' });
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="DS-BID-02__upload-progress"]')).toBeNull();
    expect(el.querySelector('[data-testid="DS-BID-02__cancel-upload"]')).toBeNull();
    expect(el.querySelector('[data-testid="DS-BID-02__upload-error"]')).not.toBeNull();
  });
});
