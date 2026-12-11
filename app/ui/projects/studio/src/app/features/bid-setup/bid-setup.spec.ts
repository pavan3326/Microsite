import { HttpEvent, HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { WC_ENVIRONMENT, WC_MARKET } from '@wc/core';
import { BidSetupApi } from '@wc/api/lib/domains/bid-setup/bid-setup.api';
import type { RfpImport } from '@wc/api/lib/domains/bid-setup/bid-setup.models';
import { TIME_ZONES, fieldLabel, formatInZone, shows, edits, toDate, toIsoDate, zoneLabel, zonedInstant } from './bid-setup-context';

/**
 * Slice 1 bid set-up (DS-BID-01 to 03): the deadline arithmetic the set-up form shows beside the bank's time, the
 * field-access helpers the screens use instead of personas, and the client's calls (paths, If-Match, multipart).
 */
describe('bid set-up: the deadline in the bank\'s time zone', () => {
  it('reads a London time in winter and in summer', () => {
    expect(zonedInstant('2027-02-26', '17:00', 'Europe/London')?.toISOString()).toBe('2027-02-26T17:00:00.000Z');
    expect(zonedInstant('2027-07-01', '17:00', 'Europe/London')?.toISOString()).toBe('2027-07-01T16:00:00.000Z');
  });

  it('reads a Dubai time, four hours ahead all year', () => {
    expect(zonedInstant('2027-02-26', '17:00', 'Asia/Dubai')?.toISOString()).toBe('2027-02-26T13:00:00.000Z');
  });

  it('settles across the clock change', () => {
    // 28 Mar 2027 01:30 London does not exist; the instant still lands within the hour, never a day out.
    const at = zonedInstant('2027-03-28', '12:00', 'Europe/London');
    expect(at?.toISOString()).toBe('2027-03-28T11:00:00.000Z');
  });

  it('answers null for a broken date or zone', () => {
    expect(zonedInstant('2027-02-xx', '17:00', 'Europe/London')).toBeNull();
    expect(zonedInstant('2027-02-26', '17:00', 'Not/AZone')).toBeNull();
  });

  it('formats in the bank zone', () => {
    expect(formatInZone(new Date('2027-02-26T13:00:00Z'), 'Asia/Dubai')).toContain('17:00');
  });

  it('names zones plainly and keeps an unknown one readable', () => {
    expect(zoneLabel('Asia/Dubai')).toBe('Dubai, Abu Dhabi (UAE)');
    expect(zoneLabel('America/Los_Angeles')).toBe('America/Los Angeles');
    expect(new Set(TIME_ZONES.map((z) => z.value)).size).toBe(TIME_ZONES.length);
  });

  it('round-trips the house date input', () => {
    expect(toIsoDate(toDate('2027-02-26'))).toBe('2027-02-26');
    expect(toDate(null)).toBeNull();
  });
});

describe('bid set-up: field access comes from the record', () => {
  it('shows a field the server sent and edits only an edit entry', () => {
    const access = { dueAt: 'read', sectionOwner: 'edit' } as const;
    expect(shows(access, 'dueAt')).toBe(true);
    expect(edits(access, 'dueAt')).toBe(false);
    expect(edits(access, 'sectionOwner')).toBe(true);
    expect(shows(access, 'finalApprover')).toBe(false);
  });

  it('labels fields from the generated policy', () => {
    expect(fieldLabel('DS-BID-02', 'rfpFile')).toBe('RFP file');
    expect(fieldLabel('DS-BID-03', 'moneyRulePerCode')).toBe('Money rule per code');
  });
});

describe('bid set-up: the client', () => {
  let api: BidSetupApi;
  let http: HttpTestingController;
  const imp = { id: 7, version: 3 } as RfpImport;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: WC_ENVIRONMENT, useValue: { apiBaseUrl: '', useMockApi: false } },
        { provide: WC_MARKET, useValue: { apiBasePath: '/api/ds/v1' } },
      ],
    });
    api = TestBed.inject(BidSetupApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the options and the people for an opportunity', () => {
    api.options().subscribe();
    http.expectOne('/api/ds/v1/bid-setup/options').flush({});
    api.people('OPP-2027-011').subscribe();
    http.expectOne('/api/ds/v1/bid-setup/opportunities/OPP-2027-011/people').flush({});
  });

  it('sends the bid version as If-Match on a set-up change', () => {
    api.updateSetup('BID-2027-003', 4, { finalApprover: 'jordan.lee' }).subscribe();
    const r = http.expectOne('/api/ds/v1/bids/BID-2027-003/setup');
    expect(r.request.method).toBe('PUT');
    expect(r.request.headers.get('If-Match')).toBe('"4"');
    r.flush({});
  });

  it('uploads the file as the form field "file" with reportProgress and observes events', () => {
    const events: HttpEvent<RfpImport>[] = [];
    api.upload('BID-2027-003', new File(['Ref,Text'], 'rfp.csv', { type: 'text/csv' })).subscribe((ev) => events.push(ev));
    const r = http.expectOne('/api/ds/v1/bids/BID-2027-003/imports');
    expect(r.request.method).toBe('POST');
    expect(r.request.reportProgress).toBe(true);
    expect(r.request.body instanceof FormData).toBe(true);
    expect((r.request.body as FormData).get('file')).toBeTruthy();
    r.event({ type: HttpEventType.UploadProgress, loaded: 4, total: 8 });
    r.flush({ id: 7, version: 1, status: 'uploaded' });
    expect(events.some((e) => e.type === HttpEventType.UploadProgress && e.loaded === 4 && e.total === 8)).toBe(true);
    expect(events.some((e) => e.type === HttpEventType.Response && e.body?.id === 7)).toBe(true);
  });

  it('sends each import step with the import version', () => {
    api.split('BID-2027-003', imp, 12, [{ text: 'One.' }, { ref: 'B.07', text: 'Two.' }]).subscribe();
    const s = http.expectOne('/api/ds/v1/bids/BID-2027-003/imports/7/rows/12/actions/split');
    expect(s.request.headers.get('If-Match')).toBe('"3"');
    s.flush({});
    api.commit('BID-2027-003', imp, true).subscribe();
    const c = http.expectOne('/api/ds/v1/bids/BID-2027-003/imports/7/actions/commit');
    expect(c.request.body).toEqual({ acceptCountDifferences: true });
    c.flush({});
  });
});
