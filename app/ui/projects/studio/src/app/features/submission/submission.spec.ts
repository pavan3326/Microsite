import { HttpHeaders, HttpRequest } from '@angular/common/http';
import { dispatch } from '@wc/api/lib/mock/mock-engine';
import { MockStore } from '@wc/api/lib/mock/mock-store';
import { fileNameOf } from '@wc/api/lib/domains/submission/submission.api';
import type { BankLine, Submission } from '@wc/api/lib/domains/submission/submission.models';
import { demoPersonByUsername } from '../../core/auth/demo-directory';
import { encodeDemoToken } from '../../core/auth/demo-token';
import { APP_MOCK_HANDLERS, APP_MOCK_RUNTIME } from '../../core/mock/mock-runtime';
import TEXT from '../../../../public/i18n/_root/submission.json';
import { answerRuns, blockingCount, daysSince, segments } from './submission.model';

/**
 * DS-BID-11 (8 Dec 2026): the submission check, read as the bank, the final sign-off, the export and the lock, plus
 * the workbench's bulk approve and reopen. Run against the stand-in, which matches the service call for call
 * (npm run parity:live).
 */
const API = '/api/ds/v1';
const BID1 = 'BID-2027-001';
const BID2 = 'BID-2027-002';

function standIn() {
  sessionStorage.clear();
  const store = new MockStore();
  const ctx = { store, session: () => APP_MOCK_RUNTIME.resolveSession(store), now: APP_MOCK_RUNTIME.now };
  return async (login: string, method: string, path: string, body: unknown = null, headers: Record<string, string> = {}) => {
    const person = demoPersonByUsername(login)!;
    const h = new HttpHeaders({ Authorization: `Bearer ${encodeDemoToken({ userId: person.userId, activeRole: null })}`, ...headers });
    const req = new HttpRequest(method as 'POST', `${API}${path}`, body, { headers: h });
    const res = await dispatch(APP_MOCK_HANDLERS, req, `${API}${path}`, new URLSearchParams(), ctx as never);
    return { status: res.status, body: res.body as any, headers: res.headers }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
}
type Call = ReturnType<typeof standIn>;

async function approveAll(call: Call): Promise<any> { // eslint-disable-line @typescript-eslint/no-explicit-any
  // Each owner accepts their own lines (bulk accept covers only the caller's lines): Asha the R lines, Li Wei the S lines.
  const lines = (await call('asha.rao', 'GET', `/bids/${BID2}/lines`)).body.items as { ref: string; version: number }[];
  const of = (p: string) => lines.filter((l) => l.ref.startsWith(p)).map((l) => ({ ref: l.ref, version: l.version }));
  const a = (await call('asha.rao', 'POST', `/bids/${BID2}/lines/actions/bulk-approve`, { lines: of('R.') })).body;
  const b = (await call('li.wei', 'POST', `/bids/${BID2}/lines/actions/bulk-approve`, { lines: of('S.') })).body;
  return { items: [...a.items, ...b.items], total: a.total + b.total, approved: a.approved + b.approved, refused: a.refused + b.refused };
}

describe('submission check: what blocks, and who sees what', () => {
  it('shows the bid manager the blockers by holder, oldest first, and the six checks', async () => {
    const call = standIn();
    const s = (await call('tom.hale', 'GET', `/bids/${BID2}/submission`)).body as Submission;
    expect(s.ready).toBe(false);
    expect(s.checks.map((c) => c.code)).toEqual(['allLoaded', 'answeredApproved', 'noNameOrClaim', 'datedHaveRelease', 'pricedHaveDays', 'partnerHaveCost']);
    expect(s.checks.find((c) => c.code === 'answeredApproved')!.count).toBe(6);
    const groups = s.blockingLinesByHolder!;
    expect(groups.map((g) => g.holder?.login)).toEqual(['asha.rao', 'li.wei']);
    expect(groups[0].lines[0].ref).toBe('R.01');
    expect(groups[0].lines.every((l) => l.why === 'to_approve')).toBe(true);
    expect(s.actions.approve.ok).toBe(false);
    expect(s.actions.export.reason).toBe('We export the response once the final approver signs it off.');
    expect(s.score!.current).toBeUndefined();
  });

  it("holds bid 1 on the other client's name; every line of its RFP is in", async () => {
    const call = standIn();
    const s = (await call('tom.hale', 'GET', `/bids/${BID1}/submission`)).body as Submission;
    // V160: the RFP is fully imported, so the bid's total is the lines it holds.
    expect(s.checks.find((c) => c.code === 'allLoaded')!.ok).toBe(true);
    expect(s.checks.find((c) => c.code === 'noNameOrClaim')!.lines).toContain('C.18');
    expect(blockingCount(s)).toBeGreaterThan(0);
  });

  it('lets the seller read what blocks, but not our answers as the bank reads them', async () => {
    const call = standIn();
    const s = (await call('sam.okafor', 'GET', `/bids/${BID2}/submission`)).body as Submission;
    expect(s.blockingLinesByHolder).toBeDefined();
    expect(s.score).toBeUndefined();
    expect(s.actions.bankView.ok).toBe(false);
    const bank = await call('sam.okafor', 'GET', `/bids/${BID2}/submission/bank-view`);
    expect(bank.status).toBe(403);
    expect(bank.body.errors[0].code).toBe('ACCESS-SCREEN');
  });

  it('reads as the bank: codes and scores only, no owners or costs', async () => {
    const call = standIn();
    const b = (await call('tom.hale', 'GET', `/bids/${BID2}/submission/bank-view`)).body;
    expect(b.sections.map((x: { code: string }) => x.code)).toEqual(['R', 'S']);
    const first = b.sections[0].lines[0];
    expect(first.bankCode).toBe('A');
    expect(first.owner).toBeUndefined();
    expect(first.cost).toBeUndefined();
  });
});

describe('final sign-off, lock and export', () => {
  it('refuses the final approval while lines are open, and refuses the bid manager outright', async () => {
    const call = standIn();
    const early = await call('jordan.lee', 'POST', `/bids/${BID2}/submission/actions/approve`, {});
    expect(early.status).toBe(409);
    expect(early.body.errors[0].code).toBe('SUBMISSION-NOT-READY');
    const bm = await call('tom.hale', 'POST', `/bids/${BID2}/submission/actions/approve`, {});
    expect(bm.status).toBe(403);
    expect(bm.body.errors[0].code).toBe('FIELD-READ-ONLY');
  });

  it('needs a note to return, and keeps the bid open', async () => {
    const call = standIn();
    const none = await call('jordan.lee', 'POST', `/bids/${BID2}/submission/actions/return`, { note: '  ' });
    expect(none.status).toBe(422);
    expect(none.body.errors[0].code).toBe('VAL-REQ');
    const r = (await call('jordan.lee', 'POST', `/bids/${BID2}/submission/actions/return`, { note: 'Tighten S.02.' })).body as Submission;
    expect(r.status).toBe('open');
    expect(r.finalSignOff!.latest!.decision).toBe('return');
    expect(r.finalSignOff!.latest!.note).toBe('Tighten S.02.');
  });

  it('bulk approves every line, signs off, locks, exports and refuses every write after', async () => {
    const call = standIn();
    const bulk = await approveAll(call);
    expect(bulk).toEqual(expect.objectContaining({ total: 6, approved: 6, refused: 0 }));
    const ready = (await call('jordan.lee', 'GET', `/bids/${BID2}/submission`)).body as Submission;
    expect(ready.ready).toBe(true);
    expect(ready.actions.approve.ok).toBe(true);
    expect(ready.score!.current).toBe('5.00');

    const done = (await call('jordan.lee', 'POST', `/bids/${BID2}/submission/actions/approve`, { note: 'Good to go.' })).body as Submission;
    expect(done.status).toBe('submitted');
    expect(done.finalSignOff!.latest!.linesLocked).toBe(6);
    expect(done.actions.export.ok).toBe(true);

    const file = await call('tom.hale', 'GET', `/bids/${BID2}/submission/export`);
    expect(file.status).toBe(200);
    expect(file.body).toBeInstanceOf(Blob);
    expect(fileNameOf((file.headers as Record<string, string>)['Content-Disposition'])).toBe(`${BID2} response.xlsx`);
    const bytes = new Uint8Array(await (file.body as Blob).arrayBuffer());
    expect(String.fromCharCode(bytes[0], bytes[1])).toBe('PK');

    const line = (await call('asha.rao', 'GET', `/bids/${BID2}/lines`)).body.items[0];
    expect(line.status).toBe('locked');
    const put = await call('asha.rao', 'PUT', `/bids/${BID2}/lines/${line.ref}`, { answer: 'Changed.' }, { 'If-Match': `"${line.version}"` });
    expect(put.status).toBe(409);
    expect(put.body.errors[0].code).toBe('BID-LOCKED');
    const again = await call('jordan.lee', 'POST', `/bids/${BID2}/submission/actions/approve`, {});
    expect(again.body.errors[0].code).toBe('BID-LOCKED');
    const bulkAfter = await call('asha.rao', 'POST', `/bids/${BID2}/lines/actions/bulk-approve`, { lines: [{ ref: line.ref, version: line.version }] });
    expect(bulkAfter.body.errors[0].code).toBe('BID-LOCKED');
  });
});

describe('workbench line actions: bulk approve and reopen', () => {
  it('gives a result per line', async () => {
    const call = standIn();
    const lines = (await call('asha.rao', 'GET', `/bids/${BID1}/lines`)).body.items as { ref: string; version: number }[];
    const v = (ref: string) => lines.find((l) => l.ref === ref)!.version;
    const r = (await call('asha.rao', 'POST', `/bids/${BID1}/lines/actions/bulk-approve`, {
      lines: [{ ref: 'A.07', version: v('A.07') }, { ref: 'C.18', version: v('C.18') }, { ref: 'A.07X', version: 1 }],
    })).body;
    expect(r.items.map((i: { ref: string; ok: boolean; code?: string }) => [i.ref, i.ok, i.code ?? null])).toEqual([
      ['A.07', true, null], ['C.18', false, 'LINE-STATE'], ['A.07X', false, 'NOT-FOUND'],
    ]);
  });

  it('refuses an empty or repeated list', async () => {
    const call = standIn();
    expect((await call('asha.rao', 'POST', `/bids/${BID2}/lines/actions/bulk-approve`, { lines: [] })).body.errors[0].code).toBe('VAL-REQ');
    const dup = await call('asha.rao', 'POST', `/bids/${BID2}/lines/actions/bulk-approve`, { lines: [{ ref: 'R.01', version: 1 }, { ref: 'R.01', version: 1 }] });
    expect(dup.body.errors[0].code).toBe('VAL-RANGE');
  });

  it('lets only the approver reopen a line, and only while the bid is open', async () => {
    const call = standIn();
    await approveAll(call);
    const r01 = (await call('asha.rao', 'GET', `/bids/${BID2}/lines/R.01`)).body;
    expect(r01.actions.reopen.ok).toBe(true);
    const li = (await call('li.wei', 'GET', `/bids/${BID2}/lines/R.01`)).body;
    expect(li.actions.reopen.reason).toBe('Only Asha Rao, who approved this line, can reopen it.');
    const back = await call('asha.rao', 'POST', `/bids/${BID2}/lines/R.01/actions/reopen`, { note: 'One more look.' }, { 'If-Match': `"${r01.version}"` });
    expect(back.status).toBe(200);
    expect(back.body.status).toBe('in_edit');
    expect(back.body.approvedBy).toBeUndefined();
  });
});

describe('submission screen rules', () => {
  it('draws only segments that hold lines, in reading order', () => {
    const s = segments({ total: 10, loaded: 8, notLoaded: 2, approved: 5, signoff: 1, returned: 0, inWork: 2 });
    expect(s.map((x) => x.id)).toEqual(['approved', 'signoff', 'inWork', 'notLoaded']);
    expect(s[0].pct).toBe(50);
    expect(segments({ total: 0, loaded: 0, notLoaded: 0, approved: 0, signoff: 0, returned: 0, inWork: 0 })).toEqual([]);
  });

  it('counts waiting days from the business date, never negative, and nothing when a date is missing', () => {
    expect(daysSince('2027-01-07T09:00:00Z', '2027-01-11')).toBe(4);
    expect(daysSince('2027-01-12', '2027-01-11')).toBe(0);
    expect(daysSince(undefined, '2027-01-11')).toBeNull();
  });

  it('marks the text that must not go to the bank', () => {
    const l: BankLine = { ref: 'C.18', requirement: 'x', approved: false, answer: 'As we did for Harbour Bank, we report daily.', warning: 'name', mark: 'Harbour Bank' };
    expect(answerRuns(l)).toEqual([{ text: 'As we did for ', mark: false }, { text: 'Harbour Bank', mark: true }, { text: ', we report daily.', mark: false }]);
  });

  it('has text for every check and every reason a line blocks', () => {
    for (const c of ['allLoaded', 'answeredApproved', 'noNameOrClaim', 'datedHaveRelease', 'pricedHaveDays', 'partnerHaveCost']) {
      expect((TEXT.submission.checks as Record<string, string>)[c]).toBeTruthy();
    }
    for (const w of ['no_answer', 'name', 'claim', 'no_fit', 'no_days', 'no_release', 'signoff', 'returned', 'changed', 'to_approve']) {
      expect((TEXT.submission.why as Record<string, string>)[w]).toBeTruthy();
    }
  });
});
