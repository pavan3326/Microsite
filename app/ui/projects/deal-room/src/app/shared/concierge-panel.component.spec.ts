/**
 * DEF-001 (11-Dec-2026) regression: the AI Solution Concierge must call the real API base path (/api/ds/v1, WebConfig.API)
 * for the signed-in guest's own room, and carry the guest's bearer token that RoomController's concierge endpoints read.
 * Before the fix it posted to /api/deal-studio/v1/rooms/ROOM-1001/... with no Authorization header.
 */
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { WC_AUTH_TOKEN_PROVIDER, WC_ENVIRONMENT, WC_MARKET, WcSessionService, authInterceptor } from '@wc/core';
import { WcToastService } from '@wc/ui/lib/feedback/toast.service';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DealRoomConciergePanel } from './concierge-panel.component';

describe('DealRoomConciergePanel API path (DEF-001)', () => {
  let http: HttpTestingController;
  const user = signal<{ officeId: string } | null>({ officeId: 'ROOM-2002' });

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DealRoomConciergePanel],
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: WC_ENVIRONMENT, useValue: { apiBaseUrl: '', useMockApi: false } },
        { provide: WC_MARKET, useValue: { apiBasePath: '/api/ds/v1' } },
        { provide: WC_AUTH_TOKEN_PROVIDER, useValue: () => 'guest-token-123' },
        { provide: WcSessionService, useValue: { user: computed(() => user()) } },
        { provide: WcToastService, useValue: { show: vi.fn() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it("asks under /api/ds/v1 for the guest's own room, with the guest bearer token", async () => {
    const fixture = TestBed.createComponent(DealRoomConciergePanel);
    fixture.detectChanges();
    const panel = fixture.componentInstance as unknown as { question: { set(v: string): void }; ask(): Promise<void> };
    panel.question.set('What is the data residency?');
    const done = panel.ask();

    const req = http.expectOne('/api/ds/v1/rooms/ROOM-2002/concierge/ask');
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Authorization')).toBe('Bearer guest-token-123');
    expect(req.request.body).toEqual({ question: 'What is the data residency?' });
    req.flush({
      roomId: 'ROOM-2002', question: 'What is the data residency?', answer: 'x', grounded: false, citations: [],
      knowledgeGapDetected: true, suggestedEscalation: true, injectionGuardTriggered: false, providerMode: 'GROUNDED_LOCAL_SYNTHESIS',
    });
    await done;
  });

  it('escalates under /api/ds/v1 and honours an explicit roomId input', async () => {
    const fixture = TestBed.createComponent(DealRoomConciergePanel);
    fixture.componentRef.setInput('roomId', 'ROOM-3003');
    fixture.detectChanges();
    const panel = fixture.componentInstance as unknown as { escalate(item: unknown): Promise<void> };
    const done = panel.escalate({ question: 'Pricing?' });

    const req = http.expectOne('/api/ds/v1/rooms/ROOM-3003/concierge/escalate');
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Authorization')).toBe('Bearer guest-token-123');
    req.flush({});
    await done;
  });
});
