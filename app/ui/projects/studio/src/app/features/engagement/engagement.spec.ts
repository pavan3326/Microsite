import { HttpHeaders } from '@angular/common/http';
import { MockStore } from '@wc/api/lib/mock/mock-store';
import { MockResponse, type HttpMethod, type MockRequest } from '@wc/api/lib/mock/mock-types';
import { engagementMockHandlersFor } from '@wc/api/lib/domains/engagement/engagement.mock';
import type { LeadershipPipeline, ProspectIntelligence, SellerWorkspace, WinLossLearning } from '@wc/api/lib/domains/engagement/engagement.models';
import { describe, expect, it } from 'vitest';

const API = '/api/ds/v1';

function server() {
  sessionStorage.clear();
  const store = new MockStore();
  let roles: readonly string[] = ['SEL'];
  const handlers = engagementMockHandlersFor(
    API,
    {
      caller: () => ({ login: 'demo', name: 'Priya Menon', roles }),
      screenAllowed: (screens, currentRoles) => screens.some((screen) => {
        if (screen.startsWith('DS-SEL')) return currentRoles.includes('SEL') || currentRoles.includes('BUH');
        if (screen === 'DS-LDR-01') return currentRoles.includes('BUH') || currentRoles.includes('SOP');
        return currentRoles.includes('SOP') || currentRoles.includes('BUH');
      }),
    },
    () => new Date('2027-01-11T10:00:00Z'),
  );
  const call = (currentRoles: readonly string[], method: HttpMethod, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    roles = currentRoles;
    const fullPath = `${API}${path}`;
    let handler: (typeof handlers)[number] | undefined;
    let params: Record<string, string> = {};
    for (const candidate of handlers) {
      if (candidate.method !== method) continue;
      const names: string[] = [];
      const pattern = new RegExp(`^${candidate.path.replace(/:(\w+)/g, (_, name) => (names.push(name), '([^/]+)'))}$`);
      const matched = pattern.exec(fullPath);
      if (!matched) continue;
      handler = candidate;
      params = Object.fromEntries(names.map((name, index) => [name, matched[index + 1]]));
      break;
    }
    if (!handler) throw new Error(`No handler for ${method} ${fullPath}`);
    const request: MockRequest = {
      method,
      path: fullPath,
      params,
      query: new URLSearchParams(),
      body,
      headers: new HttpHeaders(headers),
    };
    const result = handler.handle(request, {
      store,
      session: () => { throw new Error('No session required'); },
      now: () => new Date('2027-01-11T10:00:00Z'),
    });
    return result instanceof MockResponse ? result : new MockResponse(200, result);
  };
  return { call, store };
}

describe('engagement intelligence stand-in', () => {
  it('derives seller workspace from active opportunity and room state', () => {
    const { call } = server();
    const response = call(['SEL'], 'GET', '/engagement/workspace');
    const workspace = response.body as SellerWorkspace;
    expect(response.status).toBe(200);
    expect(workspace.items.map((item) => item.opportunityRef)).toContain('OPP-2027-014');
    expect(workspace.items.find((item) => item.opportunityRef === 'OPP-2027-014')?.roomStatus).toBe('published');
    expect(workspace.openQuestions.some((item) => item.accountName.includes('Ashcombe'))).toBe(true);
    expect(workspace.attentionCount).toBeGreaterThan(0);
  });

  it('returns room activity counts and does not disclose guest email addresses', () => {
    const { call } = server();
    const response = call(['SEL'], 'GET', '/engagement/prospects/OPP-2027-014');
    const profile = response.body as ProspectIntelligence;
    expect(response.status).toBe(200);
    expect(profile.score).toBe(82);
    expect(profile.events.some((event) => event.kind === 'download')).toBe(true);
    expect(profile.sections.find((section) => section.name === 'Requirements fit')?.visits).toBeGreaterThan(0);
    expect(JSON.stringify(profile)).not.toContain('@ashcombehale');
  });

  it('builds accessible leadership aggregates and denies unrelated roles', () => {
    const { call } = server();
    const response = call(['BUH'], 'GET', '/engagement/leadership/pipeline');
    const pipeline = response.body as LeadershipPipeline;
    expect(response.status).toBe(200);
    expect(pipeline.stages.map((item) => item.stage)).toEqual(['P0', 'P1', 'P2', 'P3', 'P4', 'P5']);
    expect(pipeline.stages.find((item) => item.stage === 'P3')?.value).toBeGreaterThan(0);
    expect(pipeline.alerts.length).toBeGreaterThan(0);
    expect(pipeline.reconciliation?.length).toBeGreaterThan(0);
    expect(pipeline.reconciliation?.some((row) => row.opportunityRef === 'OPP-2027-014' && row.roomStatus === 'published')).toBe(true);
    expect(call(['FNL'], 'GET', '/engagement/leadership/pipeline').status).toBe(403);
  });

  it('validates and records SOP feedback against a learning lesson', () => {
    const { call } = server();
    const report = call(['SOP'], 'GET', '/engagement/learning').body as WinLossLearning;
    expect(report.summary.won).toBeGreaterThan(0);
    expect(report.summary.lost).toBeGreaterThan(0);
    expect(call(['SOP'], 'POST', '/engagement/learning/LESSON-LOSS-01/actions/record', { destination: 'template', note: ' ' }).status).toBe(422);
    expect(call(['SOP'], 'POST', '/engagement/learning/LESSON-LOSS-01/actions/record', {
      destination: 'template',
      note: 'Add a cost comparison checkpoint.',
    }).status).toBe(412);
    const saved = call(['SOP'], 'POST', '/engagement/learning/LESSON-LOSS-01/actions/record', {
      destination: 'template',
      note: 'Add a cost comparison checkpoint.',
    }, { 'If-Match': '"1"' });
    expect(saved.status).toBe(200);
    expect((saved.body as { applied: boolean }).applied).toBe(true);
    expect(saved.headers['ETag']).toBe('"2"');
    expect(call(['SOP'], 'POST', '/engagement/learning/LESSON-LOSS-01/actions/record', {
      destination: 'template',
      note: 'Another checkpoint.',
    }, { 'If-Match': '"1"' }).status).toBe(412);
    expect(call(['BUH'], 'POST', '/engagement/learning/LESSON-LOSS-01/actions/record', {
      destination: 'template',
      note: 'Should not write',
    }, { 'If-Match': '"1"' }).status).toBe(403);
  });
});
