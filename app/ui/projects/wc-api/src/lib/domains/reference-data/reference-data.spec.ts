import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { WC_API_BASE_PATH, WC_ENVIRONMENT, applyOverrides, isTextKey } from '@wc/core';
import { firstValueFrom } from 'rxjs';
import { MockRuntime, mockBackendInterceptor, provideMockEngine } from '../../mock/mock-engine';
import { MockStore } from '../../mock/mock-store';
import { referenceDataMockHandlersFor } from './reference-data.mock';
import { ReferenceList } from './reference-data.models';
import { WcReferenceData } from './reference-data.service';

/** Neutral sample lists: the mechanism is tested here, not any product's vocabulary. */
const LISTS: ReferenceList[] = [
  {
    listId: 'sample.Channel',
    items: [
      { code: 'email', label: 'Email', order: 1, active: true },
      { code: 'phone', label: 'Phone', order: 2, active: true },
      { code: 'letter', label: 'Letter', order: 3, active: true },
    ],
  },
  {
    listId: 'sample.Priority',
    items: [
      { code: 'High', label: 'High', order: 1, active: true },
      { code: 'Low', label: 'Low', order: 2, active: true },
    ],
  },
];

const RUNTIME: MockRuntime = {
  handlers: referenceDataMockHandlersFor(LISTS),
  resolveSession: () => {
    throw new Error('not used');
  },
  now: () => new Date('2026-10-06T09:00:00Z'),
};

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: WC_ENVIRONMENT, useValue: { production: false, useMockApi: true, apiBaseUrl: '', mockLatencyMs: [0, 0] as const } },
      provideHttpClient(withInterceptors([mockBackendInterceptor])),
      provideMockEngine({ latencyMs: [0, 0], runtime: () => Promise.resolve(RUNTIME) }),
    ],
  });
  TestBed.inject(MockStore).reset();
  return { http: TestBed.inject(HttpClient), ref: TestBed.inject(WcReferenceData) };
}

const API = `${WC_API_BASE_PATH}/reference-data`;
const settle = () => new Promise((r) => setTimeout(r, 50));

describe('UI text (WS-01)', () => {
  it('recognises keys and leaves literal text alone', () => {
    expect(isTextKey('desk.overview.title')).toBe(true);
    expect(isTextKey('nav.desk.overview')).toBe(true);
    expect(isTextKey('Overview')).toBe(false);
    expect(isTextKey('No order is open.')).toBe(false);
  });

  it('applies firm overrides (flat dotted keys) over the shipped bundle', () => {
    const bundle = { overview: { title: 'Overview', open: { empty: 'Nothing is open.' } } };
    const out = applyOverrides(bundle, { 'desk.overview.title': 'Summary' }, 'desk');
    expect(out).toEqual({ overview: { title: 'Summary', open: { empty: 'Nothing is open.' } } });
    expect(bundle.overview.title).toBe('Overview'); // the shipped bundle is not mutated
  });
});

describe('Reference data (WS-02)', () => {
  it('serves the requested lists in one call, omitting unknown ids', async () => {
    const { http } = setup();
    const res = await firstValueFrom(
      http.get<{ lists: ReferenceList[] }>(`${API}/lists`, { params: { ids: 'sample.Channel,sample.Priority,sample.Unknown' } }),
    );
    expect(res.lists.map((l) => l.listId)).toEqual(['sample.Channel', 'sample.Priority']);
  });

  it('a maintained change (label, retire) is a data change: the next read reflects it, retired values still display', async () => {
    const { http, ref } = setup();
    await firstValueFrom(http.patch(`${API}/lists/sample.Channel/items/email`, { label: 'Email sent', active: false }));
    ref.load('sample.Channel');
    await settle();
    expect(ref.label('sample.Channel', 'email')).toBe('Email sent');
    expect(ref.options('sample.Channel')().map((o) => o.value)).not.toContain('email');
    expect(ref.options('sample.Channel', { include: 'email' })().map((o) => o.value)).toContain('email');
  });

  it('shows the code until the list has loaded, and an empty string for no value', () => {
    const { ref } = setup();
    expect(ref.label('sample.Priority', 'High')).toBe('High');
    expect(ref.label('sample.Priority', null)).toBe('');
  });
});
