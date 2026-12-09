import { HttpHeaders, HttpRequest } from '@angular/common/http';
import { resolveFieldMode } from '@wc/core';
import { dispatch } from '@wc/api/lib/mock/mock-engine';
import { MockStore } from '@wc/api/lib/mock/mock-store';
import type { BidLine } from '@wc/api/lib/domains/bid/bid.models';
import { demoPersonByUsername } from '../../core/auth/demo-directory';
import { encodeDemoToken } from '../../core/auth/demo-token';
import { APP_MOCK_HANDLERS, APP_MOCK_RUNTIME } from '../../core/mock/mock-runtime';
import { DS_BID_04_POLICY } from '../../policy/DS-BID-04.policy';
import { DS_BID_07_POLICY } from '../../policy/DS-BID-07.policy';
import TEXT from '../../../../public/i18n/_root/workbench.json';
import {
  BulkHold,
  bidFigures,
  bulkEligible,
  compareRef,
  fourEyesOf,
  heldBack,
  laneLines,
  laneOf,
  pence,
  rowTag,
  totals,
} from './workbench.model';

/**
 * Slice 1b (8 Dec 2026): the requirements workbench, its grid and bulk accept. Who edits, reads or never sees a field
 * on a line; the four-eyes message; bulk accept and its undo; totals that never count a hidden or missing value.
 * Lines come from the bid stand-in, which matches the service call for call (npm run parity:live).
 */
const API = '/api/ds/v1';
const BID = 'BID-2027-001';

function standIn() {
  sessionStorage.clear();
  const store = new MockStore();
  const ctx = { store, session: () => APP_MOCK_RUNTIME.resolveSession(store), now: APP_MOCK_RUNTIME.now };
  return async (login: string, method: string, path: string, body: unknown = null, headers: Record<string, string> = {}) => {
    const person = demoPersonByUsername(login)!;
    const h = new HttpHeaders({ Authorization: `Bearer ${encodeDemoToken({ userId: person.userId, activeRole: null })}`, ...headers });
    const req = new HttpRequest(method as 'POST', `${API}${path}`, body, { headers: h });
    const res = await dispatch(APP_MOCK_HANDLERS, req, `${API}${path}`, new URLSearchParams(), ctx as never);
    return { status: res.status, body: res.body as any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
}

async function linesAs(call: ReturnType<typeof standIn>, login: string): Promise<BidLine[]> {
  return (await call(login, 'GET', `/bids/${BID}/lines`)).body.items as BidLine[];
}
const line = (ls: readonly BidLine[], ref: string) => ls.find((l) => l.ref === ref)!;
/** What the screen does with a field on a line: edit, read, or not render it. */
const modeOn = (l: BidLine, field: string) => l.access[field] ?? 'hidden';

/** A line as the API might send it, for the pure rules. */
function mk(p: Partial<BidLine> & { ref: string }): BidLine {
  return {
    version: 1,
    status: 'drafted',
    band: 'strong',
    flags: [],
    actions: { approve: { ok: true, label: 'Approve', outcome: 'approved' }, return: { ok: false } },
    access: { answer: 'read', fit: 'read', costDays: 'read', cost: 'read', partnerCost: 'read', promise: 'read' },
    ...p,
  } as BidLine;
}

describe('workbench: who edits, reads or never sees a field on a line', () => {
  it('the functional lead edits her own line and only reads someone else\'s', async () => {
    const call = standIn();
    const ls = await linesAs(call, 'asha.rao');
    const own = line(ls, 'A.07');
    expect(modeOn(own, 'answer')).toBe('edit');
    expect(modeOn(own, 'fit')).toBe('edit');
    expect(modeOn(own, 'costDays')).toBe('edit');
    const others = line(ls, 'E.02'); // Li Wei's line
    expect(others.owner?.login).toBe('li.wei');
    expect(modeOn(others, 'answer')).toBe('read');
    expect(modeOn(others, 'fit')).toBe('read');
    expect(modeOn(own, 'owner')).toBe('read');
  });

  it('commercial edits days only while the line waits on her, and never sees a downgrade reason', async () => {
    const call = standIn();
    const ls = await linesAs(call, 'sofia.costa');
    const waiting = line(ls, 'B.52');
    expect(waiting.holder?.login).toBe('sofia.costa');
    expect(modeOn(waiting, 'costDays')).toBe('edit');
    expect(modeOn(waiting, 'answer')).toBe('read');
    expect(modeOn(waiting, 'returnNote')).toBe('edit');
    const notHers = line(ls, 'A.38');
    expect(notHers.holder?.login).not.toBe('sofia.costa');
    expect(modeOn(notHers, 'costDays')).toBe('read');
    expect(modeOn(notHers, 'downgradeReason')).toBe('hidden');
    expect('downgradeReason' in notHers).toBe(false);
  });

  it('the bid manager reads every line and edits none of its content', async () => {
    const call = standIn();
    const ls = await linesAs(call, 'tom.hale');
    expect(ls.length).toBeGreaterThan(0);
    for (const l of ls) {
      for (const f of ['answer', 'fit', 'costDays', 'promise', 'partnerCost', 'returnNote']) expect(modeOn(l, f)).not.toBe('edit');
      expect(modeOn(l, 'downgradeReason')).toBe('hidden');
      expect(l.actions.approve.ok).toBe(false);
    }
  });

  it('the policy, before a line loads: margin view is for commercial only; the seller has no workbench', () => {
    expect(resolveFieldMode(DS_BID_07_POLICY, 'marginView', { personas: ['COM'] })).toBe('read');
    for (const p of ['FNL', 'BID', 'PRV', 'FAP', 'TEC']) expect(resolveFieldMode(DS_BID_07_POLICY, 'marginView', { personas: [p] })).toBe('hidden');
    expect(resolveFieldMode(DS_BID_07_POLICY, 'daysAndMoneyByFit', { personas: ['BID'] })).toBe('read');
    for (const f of DS_BID_04_POLICY.fields) expect(resolveFieldMode(DS_BID_04_POLICY, f.field, { personas: ['SEL'] })).toBe('hidden');
  });

  it('the seller cannot open the lines at all', async () => {
    const call = standIn();
    const r = await call('sam.okafor', 'GET', `/bids/${BID}/lines`);
    expect(r.status).toBe(403);
  });
});

describe('workbench: four eyes (D1)', () => {
  const message = (name: string) => TEXT.workbench.focus.fourEyesTitle.replace('{{name}}', name);

  it('shows Daniel that C.24 is his own line and goes to Jordan Lee, before and after he sends it', async () => {
    const call = standIn();
    let c24 = line(await linesAs(call, 'daniel.mensah'), 'C.24');
    const r1 = await call('daniel.mensah', 'PUT', `/bids/${BID}/lines/C.24`, { promise: { release: 'R27.1' } }, { 'If-Match': `"${c24.version}"` });
    c24 = r1.body;
    expect(c24.actions.approve.label).toBe('Send for sign-off');
    expect(fourEyesOf(c24, 'daniel.mensah')).toEqual({ signer: 'Jordan Lee' });
    const sent = (await call('daniel.mensah', 'POST', `/bids/${BID}/lines/C.24/actions/send-for-signoff`, null, { 'If-Match': `"${c24.version}"` })).body;
    expect(sent.holder.login).toBe('jordan.lee');
    expect(fourEyesOf(sent, 'daniel.mensah')).toEqual({ signer: 'Jordan Lee' });
    expect(message(fourEyesOf(sent, 'daniel.mensah')!.signer)).toBe('This is your own line. It goes to Jordan Lee for sign-off.');
    const self = await call('daniel.mensah', 'POST', `/bids/${BID}/lines/C.24/actions/approve`, null, { 'If-Match': `"${sent.version}"` });
    expect(self.status).toBe(403);
    expect(self.body.errors[0].code).toBe('LINE-FOUR-EYES');
    const jordan = line(await linesAs(call, 'jordan.lee'), 'C.24');
    expect(fourEyesOf(jordan, 'jordan.lee')).toBeNull();
    expect(jordan.actions.approve.ok).toBe(true);
  });

  it('a line that simply waits on a reviewer is not a four-eyes case', async () => {
    const call = standIn();
    const b52 = line(await linesAs(call, 'asha.rao'), 'B.52');
    expect(b52.status).toBe('signoff');
    expect(fourEyesOf(b52, 'asha.rao')).toBeNull();
  });
});

describe('workbench: bulk accept under policy, with one-step undo', () => {
  it('takes only strong, unflagged Standard or Configure lines the person can approve now', async () => {
    const call = standIn();
    const ls = await linesAs(call, 'asha.rao');
    const el = bulkEligible(ls, 'asha.rao');
    expect(el.length).toBeGreaterThan(0);
    for (const l of el) {
      expect(l.band).toBe('strong');
      expect(['Standard', 'Configure']).toContain(l.fit);
      expect(l.flags ?? []).toEqual([]);
      expect(l.actions.approve.label).toBe('Approve');
      expect(l.actions.approve.ok).toBe(true); // her own lines, and lines she reviews for someone else
    }
    const refs = el.map((l) => l.ref);
    expect(refs).toEqual(expect.arrayContaining(['A.07', 'A.12', 'B.04', 'B.09', 'B.33', 'C.11', 'D.15']));
    for (const never of ['C.18', 'B.14', 'D.08', 'A.38', 'A.31', 'A.19', 'B.52']) expect(refs).not.toContain(never);
    const held = heldBack(ls, el);
    expect(held.needs + held.costs + held.other).toBe(ls.filter((l) => laneOf(l) !== 'done').length - el.length);
    // The bid manager reads: nothing to accept.
    expect(bulkEligible(await linesAs(call, 'tom.hale'), 'tom.hale')).toEqual([]);
  });

  it("offers and accepts only the person's own lines; the stand-in refuses a colleague's line in a bulk accept", async () => {
    const call = standIn();
    const ls = await linesAs(call, 'asha.rao');
    expect(bulkEligible(ls, 'asha.rao').every((l) => l.owner?.login === 'asha.rao')).toBe(true);
    expect(bulkEligible(ls, 'asha.rao').map((l) => l.ref)).not.toContain('E.02');
    const e02 = line(ls, 'E.02');
    const a07 = line(ls, 'A.07');
    const r = await call('asha.rao', 'POST', `/bids/${BID}/lines/actions/bulk-approve`, {
      lines: [{ ref: 'A.07', version: a07.version }, { ref: 'E.02', version: e02.version }],
    });
    expect(r.status).toBe(200);
    expect(r.body.approved).toBe(1);
    const refused = r.body.items.find((i: { ref: string }) => i.ref === 'E.02');
    expect(refused.ok).toBe(false);
    expect(refused.code).toBe('LINE-ACTION');
    expect(refused.reason).toContain('Li Wei');
    expect(line(await linesAs(call, 'asha.rao'), 'E.02').status).not.toBe('approved');
  });

  it('holds the approvals for the undo window; undo inside it sends nothing', () => {
    vi.useFakeTimers();
    const sent: string[][] = [];
    const hold = new BulkHold<string>((items) => sent.push([...items]), 10_000);
    hold.hold(['A.07', 'A.12']);
    expect(hold.pending).toEqual(['A.07', 'A.12']);
    vi.advanceTimersByTime(9_000);
    expect(hold.undo()).toBe('undone');
    vi.advanceTimersByTime(5_000);
    expect(sent).toEqual([]);
    expect(hold.undo()).toBe('nothing');
    vi.useRealTimers();
  });

  it('sends once the window closes, and says it is too late to undo after that', () => {
    vi.useFakeTimers();
    const sent: string[][] = [];
    const hold = new BulkHold<string>((items) => sent.push([...items]), 10_000);
    hold.hold(['B.04']);
    vi.advanceTimersByTime(10_000);
    expect(sent).toEqual([['B.04']]);
    expect(hold.pending).toBeNull();
    expect(hold.undo()).toBe('too-late');
    vi.useRealTimers();
  });

  it('leaving the page inside the window sends the decision once', () => {
    vi.useFakeTimers();
    const sent: string[][] = [];
    const hold = new BulkHold<string>((items) => sent.push([...items]), 10_000);
    hold.hold(['C.11']);
    hold.flush();
    vi.advanceTimersByTime(20_000);
    expect(sent).toEqual([['C.11']]);
    vi.useRealTimers();
  });

  it('the accepted lines approve on the stand-in, one call each', async () => {
    const call = standIn();
    const el = bulkEligible(await linesAs(call, 'asha.rao'), 'asha.rao');
    for (const l of el) {
      const r = await call('asha.rao', 'POST', `/bids/${BID}/lines/${l.ref}/actions/approve`, null, { 'If-Match': `"${l.version}"` });
      expect(r.status).toBe(200);
      expect(r.body.status).toBe('approved');
    }
    expect(bulkEligible(await linesAs(call, 'asha.rao'), 'asha.rao')).toEqual([]);
  });
});

describe('workbench: totals never count a hidden or missing value as zero', () => {
  it('leaves a priced line with no days out of the sum and says so', () => {
    const t = totals(
      [
        mk({ ref: 'A.1', fit: 'Extend', costDays: 10, cost: { amount: '10500.00', currency: 'GBP' } }),
        mk({ ref: 'A.2', fit: 'Extend' }),
      ],
      null,
    );
    expect(t.priced.days).toMatchObject({ lines: 2, known: 1, missing: 1, hidden: 0, value: 10 });
    expect(t.priced.cost.value).toBe(1_050_000);
  });

  it('leaves out money the person may not see, rather than adding a zero', () => {
    const hidden = mk({ ref: 'B.1', fit: 'Extend', costDays: 5, access: { answer: 'read' } });
    const t = totals([hidden, mk({ ref: 'B.2', fit: 'Partner', partnerCost: { amount: '18000.00', currency: 'GBP', per: 'a year' } })], null);
    expect(t.priced.days).toMatchObject({ known: 0, hidden: 1, value: null });
    expect(t.priced.cost.value).toBeNull();
    expect(t.partner.value).toBe(1_800_000);
  });

  it('has no value at all when nothing could be counted', () => {
    const t = totals([mk({ ref: 'C.1', fit: 'Extend' }), mk({ ref: 'C.2', fit: 'Partner' })], null);
    expect(t.priced.days.value).toBeNull();
    expect(t.partner.value).toBeNull();
    expect(t.partner.missing).toBe(1);
  });

  it('sums money from decimal strings without float drift', () => {
    expect(pence('0.10')! + pence('0.20')!).toBe(30);
    expect(pence(undefined)).toBeNull();
    expect(pence('')).toBeNull();
  });

  it('the bank score is none, not zero, before any line is approved', () => {
    const f = bidFigures(null, [mk({ ref: 'D.1', fit: 'Standard', score: 5 })], null);
    expect(f.score).toBeNull();
    expect(f.projected).toBe(5);
  });
});

describe('workbench: lanes and order', () => {
  it('sorts refs the way the bank numbers them', () => {
    expect(['A.12', 'A.7', 'B.2'].sort(compareRef)).toEqual(['A.7', 'A.12', 'B.2']);
  });

  it('puts another client\'s name first in Needs you, and a priced line in Costs', async () => {
    const call = standIn();
    const ls = await linesAs(call, 'asha.rao');
    expect(laneLines(ls, 'needs', { me: 'asha.rao' })[0].ref).toBe('C.18');
    expect(rowTag(line(ls, 'C.18')).key).toBe('tag.name');
    expect(laneOf(line(ls, 'A.38'))).toBe('costs');
    expect(laneLines(ls, 'needs', { mine: 'asha.rao' }).every((l) => l.holder?.login === 'asha.rao')).toBe(true);
  });

  it('Needs you is only the lines the signed-in person holds; Held by is every open line', async () => {
    const call = standIn();
    for (const login of ['asha.rao', 'daniel.mensah', 'sofia.costa', 'kenji.sato', 'clara.novak']) {
      const ls = await linesAs(call, login);
      const mine = laneLines(ls, 'needs', { me: login });
      expect(mine.length).toBeGreaterThan(0);
      expect(mine.every((l) => l.holder?.login === login && laneOf(l) !== 'done')).toBe(true);
    }
    const asha = laneLines(await linesAs(call, 'asha.rao'), 'needs', { me: 'asha.rao' }).map((l) => l.ref);
    const daniel = laneLines(await linesAs(call, 'daniel.mensah'), 'needs', { me: 'daniel.mensah' }).map((l) => l.ref);
    expect(asha).not.toEqual(daniel);
    expect(laneLines(await linesAs(call, 'tom.hale'), 'needs', { me: 'tom.hale' })).toEqual([]);
    const held = laneLines(await linesAs(call, 'tom.hale'), 'held');
    expect(held.length).toBeGreaterThan(0);
    expect(held.every((l) => !!l.holder && laneOf(l) !== 'done')).toBe(true);
  });

  it('copes with a 420-line bid', () => {
    const many = Array.from({ length: 420 }, (_, i) =>
      mk({ ref: `${String.fromCharCode(65 + (i % 6))}.${i + 1}`, fit: i % 7 === 0 ? 'Extend' : 'Standard', costDays: i % 14 === 0 ? undefined : 3, cost: i % 14 === 0 ? undefined : { amount: '3150.00', currency: 'GBP' } }),
    );
    const all = laneLines(many, 'all');
    expect(all.length).toBe(420);
    const t = totals(all, null);
    expect(t.priced.days.known + t.priced.days.missing).toBe(t.priced.days.lines);
    expect(t.priced.days.missing).toBe(30);
  });
});
