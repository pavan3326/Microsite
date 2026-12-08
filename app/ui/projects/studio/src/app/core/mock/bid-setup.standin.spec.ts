import { HttpHeaders, HttpRequest } from '@angular/common/http';
import { dispatch } from '@wc/api/lib/mock/mock-engine';
import { MockStore } from '@wc/api/lib/mock/mock-store';
import { demoPersonByUsername } from '../auth/demo-directory';
import { encodeDemoToken } from '../auth/demo-token';
import { SAMPLE_CSV, SAMPLE_XLSX } from './bid-setup.fixtures';
import { APP_MOCK_HANDLERS, APP_MOCK_RUNTIME } from './mock-runtime';

/**
 * DS-BID-01 to 03 (8 Dec 2026): setting up a bid in the stand-in. Create and its refusals, reading the sample RFP as
 * csv and xlsx, splitting and joining rows, creating the lines, and mapping the bid's scale. The stand-in matches the
 * service call for call (npm run parity:live).
 */
const API = '/api/ds/v1';
const CSV = SAMPLE_CSV;
const XLSX = SAMPLE_XLSX;

const HARROWGATE = {
  opportunity: 'OPP-2027-011', dueDate: '2027-02-26', dueTime: '17:00', timeZone: 'Europe/London', template: 'WEALTH_PLATFORM_RFP', scale: 'UK_ZERO_TO_THREE',
  sections: [
    { code: 'A', name: 'Client onboarding and KYC', owner: 'asha.rao' }, { code: 'B', name: 'Portfolio management and mandates', owner: 'asha.rao' },
    { code: 'C', name: 'Orders and execution', owner: 'asha.rao' }, { code: 'D', name: 'Reporting and statements', owner: 'asha.rao' },
    { code: 'E', name: 'Integration and data', owner: 'li.wei' }, { code: 'F', name: 'Security and access', owner: 'li.wei' },
  ],
  productReviewer: 'daniel.mensah', commercialReviewer: 'sofia.costa', finalApprover: 'jordan.lee',
};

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
type Call = ReturnType<typeof standIn>;

function form(bytes: Uint8Array, name: string, type: string): FormData {
  const f = new FormData();
  f.append('file', new File([bytes as BlobPart], name, { type }));
  return f;
}

const q = (v: number) => `"${v}"`;

async function createHarrowgate(call: Call): Promise<string> {
  const r = await call('tom.hale', 'POST', '/bids', HARROWGATE);
  expect(r.status).toBe(201);
  return r.body.ref as string;
}

/** Uploads and maps the file as suggested, and returns the mapped import. */
async function uploadAndMap(call: Call, ref: string, bytes: Uint8Array, name: string, type: string) {
  const up = await call('tom.hale', 'POST', `/bids/${ref}/imports`, form(bytes, name, type));
  expect(up.status).toBe(201);
  const mapped = await call('tom.hale', 'PUT', `/bids/${ref}/imports/${up.body.id}/mapping`, up.body.mapping, { 'If-Match': q(up.body.version) });
  expect(mapped.status).toBe(200);
  return mapped.body;
}

describe('bid set-up stand-in: creating a bid', () => {
  it('creates the next bid for the opportunity and lists it on the workbench', async () => {
    const call = standIn();
    const ref = await createHarrowgate(call);
    expect(ref).toBe('BID-2027-003');
    const setup = (await call('tom.hale', 'GET', `/bids/${ref}/setup`)).body;
    expect(setup.account).toBe('Harrowgate & Pryce Wealth');
    expect(setup.dueAt).toBe('2027-02-26T17:00:00Z');
    expect(setup.scale).toEqual({ name: 'UK numeric, 0 to 3', own: true });
    expect(setup.sections.map((s: { code: string }) => s.code)).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    const bids = (await call('tom.hale', 'GET', '/bids')).body.items as { ref: string }[];
    expect(bids.map((b) => b.ref)).toContain(ref);
  });

  it('refuses in the service order, with its codes', async () => {
    const call = standIn();
    const asha = await call('asha.rao', 'POST', '/bids', HARROWGATE);
    expect(asha.status).toBe(403);
    expect(asha.body.errors[0].code).toBe('ACCESS-NO-PERMISSION');
    const taken = await call('tom.hale', 'POST', '/bids', { ...HARROWGATE, opportunity: 'OPP-2027-004' });
    expect(taken.status).toBe(409);
    const past = await call('tom.hale', 'POST', '/bids', { ...HARROWGATE, dueDate: '2026-01-02' });
    expect(past.status).toBe(422);
    expect(past.body.errors[0].field).toBe('dueDate');
    const seller = await call('tom.hale', 'POST', '/bids', { ...HARROWGATE, sections: [{ code: 'A', name: 'A', owner: 'sam.okafor' }] });
    expect(seller.status).toBe(422);
    const zone = await call('tom.hale', 'POST', '/bids', { ...HARROWGATE, timeZone: 'Mars/Olympus' });
    expect(zone.status).toBe(422);
    expect(zone.body.errors[0].field).toBe('timeZone');
  });

  it('moves a section and its lines to a new owner, and refuses a stale version', async () => {
    const call = standIn();
    const ref = await createHarrowgate(call);
    const v = (await call('tom.hale', 'GET', `/bids/${ref}/setup`)).body.version as number;
    const stale = await call('tom.hale', 'PUT', `/bids/${ref}/setup`, { finalApprover: 'jordan.lee' }, { 'If-Match': '"9"' });
    expect(stale.status).toBe(412);
    const bad = await call('tom.hale', 'PUT', `/bids/${ref}/setup`, { finalApprover: 'jordan.lee' }, { 'If-Match': 'three' });
    expect(bad.status).toBe(422);
    expect(bad.body.errors[0]).toEqual({ code: 'VAL-FMT', field: 'version' });
    const moved = await call('tom.hale', 'PUT', `/bids/${ref}/setup`, { sections: [{ code: 'D', owner: 'kenji.sato' }] }, { 'If-Match': q(v) });
    expect(moved.status).toBe(200);
    expect(moved.body.sections.find((s: { code: string }) => s.code === 'D').sectionOwner.login).toBe('kenji.sato');
  });
});

describe('bid set-up stand-in: importing the RFP', () => {
  it('reads the sample xlsx and suggests the splits and the join', async () => {
    const call = standIn();
    const ref = await createHarrowgate(call);
    const imp = await uploadAndMap(call, ref, XLSX, 'sample_rfp_harrowgate_pryce.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(imp.fileKind).toBe('xlsx');
    expect(imp.sheet).toBe('Requirements');
    const rows = imp.rows as { ref?: string; suggestion?: { kind: string } }[];
    expect(rows.filter((r) => r.suggestion?.kind === 'split').map((r) => r.ref)).toEqual(['B.06', 'D.04', 'F.03']);
    expect(rows.filter((r) => r.suggestion?.kind === 'merge')).toHaveLength(1);
  });

  it('reads the sample csv the same way as the xlsx', async () => {
    const call = standIn();
    const ref = await createHarrowgate(call);
    const fromCsv = await uploadAndMap(call, ref, CSV, 'sample_rfp_harrowgate_pryce.csv', 'text/csv');
    expect(fromCsv.fileKind).toBe('csv');
    const call2 = standIn();
    const ref2 = await createHarrowgate(call2);
    const fromXlsx = await uploadAndMap(call2, ref2, XLSX, 'sample_rfp_harrowgate_pryce.xlsx', 'application/octet-stream');
    const strip = (rows: { ref?: string; requirement?: string }[]) => rows.map((r) => [r.ref, r.requirement]);
    expect(strip(fromCsv.rows)).toEqual(strip(fromXlsx.rows));
  });

  it('refuses a file that is not what its name says', async () => {
    const call = standIn();
    const ref = await createHarrowgate(call);
    const txt = await call('tom.hale', 'POST', `/bids/${ref}/imports`, form(new TextEncoder().encode('hello'), 'rfp.txt', 'text/plain'));
    expect(txt.status).toBe(415);
    const fake = await call('tom.hale', 'POST', `/bids/${ref}/imports`, form(CSV, 'rfp.xlsx', 'application/octet-stream'));
    expect(fake.status).toBe(422);
  });

  it('splits and joins rows, then creates the lines the workbench shows', async () => {
    const call = standIn();
    const ref = await createHarrowgate(call);
    let imp = await uploadAndMap(call, ref, XLSX, 'sample_rfp_harrowgate_pryce.xlsx', 'application/octet-stream');
    const P = (tail: string) => `/bids/${ref}/imports/${imp.id}/${tail}`;

    const counted = await call('tom.hale', 'PUT', P('counts'), { counts: { A: 10, B: 11, C: 10, D: 9, E: 10, F: 10 } }, { 'If-Match': q(imp.version) });
    expect(counted.status).toBe(200);
    imp = counted.body;

    const blocked = await call('tom.hale', 'POST', P('actions/commit'), {}, { 'If-Match': q(imp.version) });
    expect(blocked.status).toBe(422);
    expect(blocked.body.errors[0].code).toBe('IMPORT-ROWS-UNFIXED');

    const adding = imp.rows.find((r: { ref?: string }) => r.ref === 'B.06');
    const changed = await call('tom.hale', 'POST', P(`rows/${adding.id}/actions/split`),
      { parts: [{ text: 'The solution shall run pre-trade compliance checks.' }, { ref: 'B.07', text: 'Something new.' }] }, { 'If-Match': q(imp.version) });
    expect(changed.status).toBe(422);

    for (const r of ['B.06', 'D.04', 'F.03']) {
      const row = imp.rows.find((x: { ref?: string }) => x.ref === r);
      const cut = row.suggestion.at as number;
      const res = await call('tom.hale', 'POST', P(`rows/${row.id}/actions/split`),
        { parts: [{ text: row.requirement.slice(0, cut).trim() }, { ref: row.suggestion.ref, text: row.requirement.slice(cut).trim() }] }, { 'If-Match': q(imp.version) });
      expect(res.status).toBe(200);
      imp = res.body;
    }
    const cont = imp.rows.find((r: { ref?: string }) => !r.ref);
    const joined = await call('tom.hale', 'POST', P('rows/actions/merge'), { rows: [cont.suggestion.with, cont.id] }, { 'If-Match': q(imp.version) });
    expect(joined.status).toBe(200);
    imp = joined.body;
    expect(imp.blockers).toBe(0);

    const done = await call('tom.hale', 'POST', P('actions/commit'), {}, { 'If-Match': q(imp.version) });
    expect(done.body.errors).toBeUndefined();
    expect(done.status).toBe(200);
    expect(done.body.status).toBe('committed');

    const again = await call('tom.hale', 'POST', P('actions/commit'), {}, { 'If-Match': q(done.body.version) });
    expect(again.status).toBe(409);

    const ashaLines = (await call('asha.rao', 'GET', `/bids/${ref}/lines`)).body;
    expect(ashaLines.total).toBeGreaterThan(0);
    const all = (await call('tom.hale', 'GET', `/bids/${ref}/lines`)).body.items as { ref: string; status: string }[];
    expect(all.map((l) => l.ref)).toEqual(expect.arrayContaining(['B.07', 'D.05', 'F.04']));
    expect(all.every((l) => l.status === 'drafted')).toBe(true);
  });

  it('asks the bid manager to confirm counts that do not match', async () => {
    const call = standIn();
    const ref = await createHarrowgate(call);
    let imp = await uploadAndMap(call, ref, CSV, 'sample_rfp_harrowgate_pryce.csv', 'text/csv');
    const P = (tail: string) => `/bids/${ref}/imports/${imp.id}/${tail}`;
    const counts = await call('tom.hale', 'PUT', P('counts'), { counts: { A: 99, B: 1, C: 1, D: 1, E: 1, F: 1 } }, { 'If-Match': q(imp.version) });
    expect(counts.status).toBe(200);
    imp = counts.body;
    const cont = imp.rows.find((r: { ref?: string }) => !r.ref);
    imp = (await call('tom.hale', 'POST', P('rows/actions/merge'), { rows: [cont.suggestion.with, cont.id] }, { 'If-Match': q(imp.version) })).body;
    const unconfirmed = await call('tom.hale', 'POST', P('actions/commit'), {}, { 'If-Match': q(imp.version) });
    expect(unconfirmed.status).toBe(422);
    const confirmed = await call('tom.hale', 'POST', P('actions/commit'), { acceptCountDifferences: true }, { 'If-Match': q(imp.version) });
    expect(confirmed.status).toBe(200);
  });
});

describe('bid set-up stand-in: the bid\'s scale', () => {
  it('lets the fit owner map fits and the commercial reviewer set money rules, on the bid\'s own copy', async () => {
    const call = standIn();
    const ref = await createHarrowgate(call);
    const asView = (await call('asha.rao', 'GET', `/bids/${ref}/scale-mapping`)).body;
    const fits = { Standard: '3', Configure: '3', Extend: '2', Roadmap: '1', Partner: '1', 'Not supported': '0' };
    const tom = await call('tom.hale', 'PUT', `/bids/${ref}/scale-mapping`, { fits }, { 'If-Match': q(asView.version) });
    expect(tom.status).toBe(403);
    const mapped = await call('asha.rao', 'PUT', `/bids/${ref}/scale-mapping`, { fits }, { 'If-Match': q(asView.version) });
    expect(mapped.status).toBe(200);
    const money = await call('asha.rao', 'PUT', `/bids/${ref}/scale-mapping`, { moneyRules: { 1: 'free' } }, { 'If-Match': q(mapped.body.version) });
    expect(money.status).toBe(403);
    const sofia = await call('sofia.costa', 'PUT', `/bids/${ref}/scale-mapping`, { moneyRules: { 1: 'free' } }, { 'If-Match': q(mapped.body.version) });
    expect(sofia.status).toBe(200);

    // The library scale and the demo bid are untouched: the copy is the bid's own.
    const demo = (await call('asha.rao', 'GET', '/bids/BID-2027-001/scale-mapping')).body;
    expect(demo.own).toBe(false);
  });
});
