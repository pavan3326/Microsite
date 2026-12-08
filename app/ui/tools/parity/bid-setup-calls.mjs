/**
 * Parity calls for bid set-up, RFP import and the bid's scale mapping (DS-BID-01 to 03), run by
 * compare-standin-live.mjs. Creates two bids (Harrowgate & Pryce from the sample xlsx, fixed line by line; Al Waha from
 * the sample csv, created with the count difference confirmed) and shows the workbench reads their lines.
 * Each side keeps its own answers (memo), so references, ids and versions are taken from that side's earlier calls.
 */
import fs from 'node:fs';
import path from 'node:path';

export async function bidSetupCalls({ step, get, memo, API, STUDIO }) {
  const FILES = path.join(STUDIO, 'app', 'db', 'demo-files');
  const XLSX = fs.readFileSync(path.join(FILES, 'sample_rfp_harrowgate_pryce.xlsx'));
  const CSV = fs.readFileSync(path.join(FILES, 'sample_rfp_harrowgate_pryce.csv'));
  const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const form = (bytes, name, type) => () => {
    const f = new FormData();
    f.append('file', new File([bytes], name, { type }));
    return f;
  };
  const q = (v) => `"${v}"`;

  // ---------------------------------------------------------------- what a new bid can start from
  for (const who of ['tom.hale', 'asha.rao', 'sam.okafor']) await step(`set-up options as ${who}`, get(who, '/bid-setup/options'));
  await step('people for OPP-2027-011', get('tom.hale', '/bid-setup/opportunities/OPP-2027-011/people'));
  await step('people for an opportunity that does not exist', get('tom.hale', '/bid-setup/opportunities/OPP-2099-001/people'));

  const harrowgate = {
    opportunity: 'OPP-2027-011', dueDate: '2027-02-26', dueTime: '17:00', timeZone: 'Europe/London', template: 'WEALTH_PLATFORM_RFP', scale: 'UK_ZERO_TO_THREE',
    sections: [
      { code: 'A', name: 'Client onboarding and KYC', owner: 'asha.rao' }, { code: 'B', name: 'Portfolio management and mandates', owner: 'asha.rao' },
      { code: 'C', name: 'Orders and execution', owner: 'asha.rao' }, { code: 'D', name: 'Reporting and statements', owner: 'asha.rao' },
      { code: 'E', name: 'Integration and data', owner: 'li.wei' }, { code: 'F', name: 'Security and access', owner: 'li.wei' },
    ],
    productReviewer: 'daniel.mensah', commercialReviewer: 'sofia.costa', finalApprover: 'jordan.lee',
  };
  const post = (login, p, body) => () => ({ method: 'POST', path: `${API}${p}`, login, body });
  await step('asha creates a bid: refused', post('asha.rao', '/bids', harrowgate));
  await step('tom creates with no opportunity', post('tom.hale', '/bids', { ...harrowgate, opportunity: ' ' }));
  await step('tom creates for OPP-2027-004: it has a bid', post('tom.hale', '/bids', { ...harrowgate, opportunity: 'OPP-2027-004' }));
  await step('tom creates with a past due date', post('tom.hale', '/bids', { ...harrowgate, dueDate: '2026-01-02' }));
  await step('tom creates with a made-up time zone', post('tom.hale', '/bids', { ...harrowgate, timeZone: 'Mars/Olympus' }));
  await step('tom creates with no sections', post('tom.hale', '/bids', { ...harrowgate, sections: [] }));
  await step('tom gives a section to the seller', post('tom.hale', '/bids', { ...harrowgate, sections: [{ code: 'A', name: 'Client onboarding and KYC', owner: 'sam.okafor' }] }));
  await step('tom names a reviewer without the role', post('tom.hale', '/bids', { ...harrowgate, productReviewer: 'li.wei' }));
  await step('tom creates the Harrowgate bid', post('tom.hale', '/bids', harrowgate));
  const H = (s) => memo[s]['tom creates the Harrowgate bid']?.ref;

  // ---------------------------------------------------------------- read and change the set-up
  for (const who of ['tom.hale', 'asha.rao', 'sofia.costa', 'sam.okafor']) await step(`Harrowgate set-up as ${who}`, (s) => ({ method: 'GET', path: `${API}/bids/${H(s)}/setup`, login: who }));
  await step('demo bid set-up as tom', get('tom.hale', '/bids/BID-2027-001/setup'));
  await step('second demo bid set-up as tom', get('tom.hale', '/bids/BID-2027-002/setup'));
  await step('set-up options after create', get('tom.hale', '/bid-setup/options'));
  const setupPut = (login, ver, body) => (s) => ({ method: 'PUT', path: `${API}/bids/${H(s)}/setup`, login, headers: { 'If-Match': ver(s) }, body });
  await step('asha changes the set-up: refused', setupPut('asha.rao', () => '"1"', { finalApprover: 'jordan.lee' }));
  await step('tom changes with a stale version', setupPut('tom.hale', () => '"9"', { finalApprover: 'jordan.lee' }));
  await step('tom renames a section: refused', setupPut('tom.hale', (s) => q(memo[s]['Harrowgate set-up as tom.hale']?.version), { sections: [{ code: 'D', name: 'Statements', owner: 'kenji.sato' }] }));
  await step('tom moves section D to kenji', setupPut('tom.hale', (s) => q(memo[s]['Harrowgate set-up as tom.hale']?.version), { sections: [{ code: 'D', owner: 'kenji.sato' }] }));
  await step('tom moves the due time', setupPut('tom.hale', (s) => q(memo[s]['tom moves section D to kenji']?.version), { dueDate: '2027-02-26', dueTime: '12:00', timeZone: 'Europe/London' }));

  // ---------------------------------------------------------------- the bid's scale
  for (const who of ['tom.hale', 'asha.rao', 'sofia.costa']) await step(`Harrowgate scale as ${who}`, (s) => ({ method: 'GET', path: `${API}/bids/${H(s)}/scale-mapping`, login: who }));
  await step('demo bid scale as asha', get('asha.rao', '/bids/BID-2027-001/scale-mapping'));
  const scalePut = (login, ver, body) => (s) => ({ method: 'PUT', path: `${API}/bids/${H(s)}/scale-mapping`, login, headers: { 'If-Match': ver(s) }, body });
  const fits = { Standard: '3', Configure: '3', Extend: '2', Roadmap: '1', Partner: '1', 'Not supported': '0' };
  await step('tom maps the fits: refused', scalePut('tom.hale', () => '"1"', { fits }));
  await step('asha maps five fits', scalePut('asha.rao', (s) => q(memo[s]['Harrowgate scale as asha.rao']?.version), { fits: { ...fits, Partner: undefined } }));
  await step('asha maps the fits', scalePut('asha.rao', (s) => q(memo[s]['Harrowgate scale as asha.rao']?.version), { fits }));
  await step('asha sets a money rule: refused', scalePut('asha.rao', (s) => q(memo[s]['asha maps the fits']?.version), { moneyRules: { 1: 'free' } }));
  await step('sofia sets an unknown rule', scalePut('sofia.costa', (s) => q(memo[s]['asha maps the fits']?.version), { moneyRules: { 1: 'maybe' } }));
  await step('sofia makes a missed date free', scalePut('sofia.costa', (s) => q(memo[s]['asha maps the fits']?.version), { moneyRules: { 1: 'free' } }));

  // ---------------------------------------------------------------- import the sample xlsx and fix it
  const B = (s) => `${API}/bids/${H(s)}`;
  let last = null;
  const imp = (s) => memo[s][last];
  const impStep = async (name, make) => {
    await step(name, make);
    last = name;
  };
  await step('Harrowgate import before any upload', (s) => ({ method: 'GET', path: `${B(s)}/imports/current`, login: 'tom.hale' }));
  await step('asha uploads: refused', (s) => ({ method: 'POST', path: `${B(s)}/imports`, login: 'asha.rao', body: form(XLSX, 'rfp.xlsx', XLSX_TYPE) }));
  await step('tom uploads json instead of a form', (s) => ({ method: 'POST', path: `${B(s)}/imports`, login: 'tom.hale', body: { file: 'rfp.xlsx' } }));
  await step('tom uploads a text file', (s) => ({ method: 'POST', path: `${B(s)}/imports`, login: 'tom.hale', body: form(Buffer.from('hello'), 'rfp.txt', 'text/plain') }));
  await step('tom uploads a csv named xlsx', (s) => ({ method: 'POST', path: `${B(s)}/imports`, login: 'tom.hale', body: form(CSV, 'rfp.xlsx', XLSX_TYPE) }));
  await impStep('tom uploads the sample xlsx', (s) => ({ method: 'POST', path: `${B(s)}/imports`, login: 'tom.hale', body: form(XLSX, 'sample_rfp_harrowgate_pryce.xlsx', XLSX_TYPE) }));
  await step('the import as asha', (s) => ({ method: 'GET', path: `${B(s)}/imports/current`, login: 'asha.rao' }));
  const P = (s, tail) => `${B(s)}/imports/${imp(s)?.id}/${tail}`;
  const at = (login, method, tail, body, ver) => (s) => ({ method, path: P(s, tail), login, headers: { 'If-Match': ver ? ver(s) : q(imp(s)?.version) }, body });
  await step('counts before mapping', at('tom.hale', 'PUT', 'counts', { counts: { A: 10 } }));
  await step('map with no requirement column', at('tom.hale', 'PUT', 'mapping', { reference: 0 }));
  await step('map one column twice', at('tom.hale', 'PUT', 'mapping', { reference: 0, requirement: 0 }));
  await step('map with a stale version', at('tom.hale', 'PUT', 'mapping', { reference: 0, requirement: 2 }, () => '"7"'));
  await impStep('tom maps the columns', (s) => at('tom.hale', 'PUT', 'mapping', { ...imp(s)?.mapping })(s));
  await step('counts for a section the bid lacks', at('tom.hale', 'PUT', 'counts', { counts: { Z: 1 } }));
  await impStep('tom enters the RFP counts', at('tom.hale', 'PUT', 'counts', { counts: { A: 10, B: 11, C: 10, D: 9, E: 10, F: 10 } }));
  await step('commit with a line unfixed', at('tom.hale', 'POST', 'actions/commit', {}));
  await step('asha joins lines: refused', at('asha.rao', 'POST', 'rows/actions/merge', { rows: [1, 2] }));
  await step('join lines that are apart', at('tom.hale', 'POST', 'rows/actions/merge', { rows: [1, 3] }));
  const splitOf = (ref) => (s) => {
    const row = (imp(s)?.rows ?? []).find((r) => r.ref === ref);
    const cut = row?.suggestion?.at ?? 0;
    return at('tom.hale', 'POST', `rows/${row?.id}/actions/split`, {
      parts: [{ text: (row?.requirement ?? '').slice(0, cut).trim() }, { ref: row?.suggestion?.ref, text: (row?.requirement ?? '').slice(cut).trim() }],
    })(s);
  };
  await step('split B.06 adding words', (s) => {
    const row = (imp(s)?.rows ?? []).find((r) => r.ref === 'B.06');
    return at('tom.hale', 'POST', `rows/${row?.id}/actions/split`, { parts: [{ text: 'The solution shall run pre-trade compliance checks.' }, { ref: 'B.07', text: 'Something new.' }] })(s);
  });
  for (const ref of ['B.06', 'D.04', 'F.03']) await impStep(`tom splits ${ref}`, splitOf(ref));
  await impStep('tom joins the E.08 continuation', (s) => {
    const rows = imp(s)?.rows ?? [];
    const cont = rows.find((r) => !r.ref);
    return at('tom.hale', 'POST', 'rows/actions/merge', { rows: [cont?.suggestion?.with, cont?.id] })(s);
  });
  await impStep('tom creates the lines', at('tom.hale', 'POST', 'actions/commit', {}));
  await step('tom uploads again: refused', (s) => ({ method: 'POST', path: `${B(s)}/imports`, login: 'tom.hale', body: form(XLSX, 'again.xlsx', XLSX_TYPE) }));
  await step('commit twice: refused', at('tom.hale', 'POST', 'actions/commit', {}));
  await step('Harrowgate set-up after the lines', (s) => ({ method: 'GET', path: `${B(s)}/setup`, login: 'tom.hale' }));

  // ---------------------------------------------------------------- the workbench sees them
  await step('Harrowgate lines as asha', (s) => ({ method: 'GET', path: `${B(s)}/lines`, login: 'asha.rao' }));
  await step('Harrowgate lines as kenji', (s) => ({ method: 'GET', path: `${B(s)}/lines`, login: 'kenji.sato' }));
  await step('Harrowgate bid as tom', (s) => ({ method: 'GET', path: B(s), login: 'tom.hale' }));
  await step('bids list as tom after set-up', get('tom.hale', '/bids'));

  // ---------------------------------------------------------------- a Gulf bid from the csv, counts confirmed
  const alWaha = {
    ...harrowgate, opportunity: 'OPP-2027-015', timeZone: 'Asia/Dubai', scale: 'GULF_FOUR_POINT',
    sections: harrowgate.sections.map((x) => (x.code === 'F' ? { ...x, owner: 'clara.novak' } : x)),
  };
  await step('tom creates the Al Waha bid', post('tom.hale', '/bids', alWaha));
  const W = (s) => `${API}/bids/${memo[s]['tom creates the Al Waha bid']?.ref}`;
  await step('Al Waha scale as sofia', (s) => ({ method: 'GET', path: `${W(s)}/scale-mapping`, login: 'sofia.costa' }));
  await impStep('tom uploads the sample csv', (s) => ({ method: 'POST', path: `${W(s)}/imports`, login: 'tom.hale', body: form(CSV, 'sample_rfp_harrowgate_pryce.csv', 'text/csv') }));
  const PW = (s, tail) => `${W(s)}/imports/${imp(s)?.id}/${tail}`;
  const atW = (login, method, tail, body) => (s) => ({ method, path: PW(s, tail), login, headers: { 'If-Match': q(imp(s)?.version) }, body });
  await impStep('tom maps the csv', (s) => atW('tom.hale', 'PUT', 'mapping', { ...imp(s)?.mapping })(s));
  await impStep('tom joins the csv continuation', (s) => {
    const cont = (imp(s)?.rows ?? []).find((r) => !r.ref);
    return atW('tom.hale', 'POST', 'rows/actions/merge', { rows: [cont?.suggestion?.with, cont?.id] })(s);
  });
  await step('commit with counts unconfirmed', atW('tom.hale', 'POST', 'actions/commit', {}));
  await impStep('tom confirms the difference', atW('tom.hale', 'POST', 'actions/commit', { acceptCountDifferences: true }));
  await step('Al Waha lines as clara', (s) => ({ method: 'GET', path: `${W(s)}/lines`, login: 'clara.novak' }));
  await step('Al Waha set-up as tom', (s) => ({ method: 'GET', path: `${W(s)}/setup`, login: 'tom.hale' }));
}
