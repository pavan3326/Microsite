/**
 * Parity calls for the submission check, read as the bank, final sign-off, export and lock (DS-BID-11), and the
 * workbench's bulk approve and reopen, run by compare-standin-live.mjs. Uses the demo bid made for this flow
 * (BID-2027-002, six lines, nothing flagged): bulk approve, reopen one and approve it again, return with a note,
 * sign off, export, then show every write is refused on the locked bid. The export is compared by its type and layout
 * (both sides answer a file), not byte for byte.
 */
export async function submissionCalls({ step, get, memo, API }) {
  const B1 = 'BID-2027-001';
  const B2 = 'BID-2027-002';
  const S = (b) => `${API}/bids/${b}/submission`;
  const q = (v) => `"${v}"`;
  const versions = (s, name) => (memo[s][name]?.items ?? []).map((l) => ({ ref: l.ref, version: l.version }));

  // ---------------------------------------------------------------- the check, by role
  for (const who of ['tom.hale', 'jordan.lee', 'sam.okafor', 'asha.rao']) await step(`submission check ${B2} as ${who}`, get(who, `/bids/${B2}/submission`));
  // BID-2027-001's check is not compared here: the bid calls above edited its lines, and the service stamps an edit
  // with the real clock while the stand-in uses the demo clock, so "oldest first" orders those lines differently.
  // Its content is covered by SubmissionApiTest and submission.spec.ts.
  for (const who of ['tom.hale', 'sam.okafor']) await step(`read as the bank ${B2} as ${who}`, get(who, `/bids/${B2}/submission/bank-view`));
  await step(`read as the bank ${B1} as jordan.lee`, get('jordan.lee', `/bids/${B1}/submission/bank-view`));
  await step('submission check for a bid that does not exist', get('tom.hale', '/bids/BID-2099-001/submission'));

  // ---------------------------------------------------------------- refusals before the lines are done
  await step('jordan approves too early: refused', () => ({ method: 'POST', path: `${S(B2)}/actions/approve`, login: 'jordan.lee', body: {} }));
  await step('tom approves the submission: refused', () => ({ method: 'POST', path: `${S(B2)}/actions/approve`, login: 'tom.hale', body: {} }));
  await step('export before sign-off: refused', get('tom.hale', `/bids/${B2}/submission/export`));
  await step('jordan returns without a note: refused', () => ({ method: 'POST', path: `${S(B2)}/actions/return`, login: 'jordan.lee', body: { note: ' ' } }));
  await step('jordan returns with a note', () => ({ method: 'POST', path: `${S(B2)}/actions/return`, login: 'jordan.lee', body: { note: 'Tighten the security answers before we send.' } }));

  // ---------------------------------------------------------------- bulk approve and reopen
  await step(`bulk approve an empty list: refused`, () => ({ method: 'POST', path: `${API}/bids/${B2}/lines/actions/bulk-approve`, login: 'asha.rao', body: { lines: [] } }));
  await step(`bulk approve a line named twice: refused`, () => ({ method: 'POST', path: `${API}/bids/${B2}/lines/actions/bulk-approve`, login: 'asha.rao', body: { lines: [{ ref: 'R.01', version: 1 }, { ref: 'R.01', version: 1 }] } }));
  await step(`lines ${B1} as asha before bulk`, get('asha.rao', `/bids/${B1}/lines`));
  await step(`bulk approve on ${B1}: a result per line`, (s) => {
    const v = Object.fromEntries(versions(s, `lines ${B1} as asha before bulk`).map((l) => [l.ref, l.version]));
    return { method: 'POST', path: `${API}/bids/${B1}/lines/actions/bulk-approve`, login: 'asha.rao', body: { lines: [{ ref: 'A.07', version: v['A.07'] }, { ref: 'C.18', version: v['C.18'] }, { ref: 'A.07X', version: 1 }, { ref: 'B.04', version: 99 }] } };
  });
  await step(`lines ${B2} as asha`, get('asha.rao', `/bids/${B2}/lines`));
  await step(`asha bulk approves every line of ${B2}`, (s) => ({ method: 'POST', path: `${API}/bids/${B2}/lines/actions/bulk-approve`, login: 'asha.rao', body: { lines: versions(s, `lines ${B2} as asha`) } }));
  // Bulk accept covers only the caller's own lines: Li Wei's two S lines were refused to Asha; Li Wei accepts them.
  await step(`lines ${B2} as li`, get('li.wei', `/bids/${B2}/lines`));
  await step(`li bulk approves the S lines of ${B2}`, (s) => ({ method: 'POST', path: `${API}/bids/${B2}/lines/actions/bulk-approve`, login: 'li.wei', body: { lines: versions(s, `lines ${B2} as li`).filter((l) => l.ref.startsWith('S.')) } }));
  await step('R.01 as li after bulk', get('li.wei', `/bids/${B2}/lines/R.01`));
  await step('R.01 as asha after bulk', get('asha.rao', `/bids/${B2}/lines/R.01`));
  await step('li reopens R.01: refused', (s) => ({ method: 'POST', path: `${API}/bids/${B2}/lines/R.01/actions/reopen`, login: 'li.wei', headers: { 'If-Match': q(memo[s]['R.01 as asha after bulk']?.version) }, body: {} }));
  await step('asha reopens R.01 without If-Match: refused', () => ({ method: 'POST', path: `${API}/bids/${B2}/lines/R.01/actions/reopen`, login: 'asha.rao', body: {} }));
  await step('asha reopens R.01', (s) => ({ method: 'POST', path: `${API}/bids/${B2}/lines/R.01/actions/reopen`, login: 'asha.rao', headers: { 'If-Match': q(memo[s]['R.01 as asha after bulk']?.version) }, body: { note: 'One more look at the wording.' } }));
  await step(`submission check ${B2} after reopen`, get('tom.hale', `/bids/${B2}/submission`));
  await step('asha approves R.01 again', (s) => ({ method: 'POST', path: `${API}/bids/${B2}/lines/R.01/actions/approve`, login: 'asha.rao', headers: { 'If-Match': q(memo[s]['asha reopens R.01']?.version) } }));

  // ---------------------------------------------------------------- sign off, export, lock
  await step(`submission check ${B2} ready, as jordan`, get('jordan.lee', `/bids/${B2}/submission`));
  await step(`read as the bank ${B2} when ready`, get('jordan.lee', `/bids/${B2}/submission/bank-view`));
  await step('jordan approves and locks', () => ({ method: 'POST', path: `${S(B2)}/actions/approve`, login: 'jordan.lee', body: { note: 'Good to go.' } }));
  for (const who of ['tom.hale', 'sam.okafor']) await step(`submission check ${B2} after sign-off as ${who}`, get(who, `/bids/${B2}/submission`));
  await step('tom exports the response', get('tom.hale', `/bids/${B2}/submission/export`));
  await step('sam exports the response: refused', get('sam.okafor', `/bids/${B2}/submission/export`));
  await step(`lines ${B2} after the lock`, get('asha.rao', `/bids/${B2}/lines`));
  await step('asha edits a locked line: refused', (s) => ({ method: 'PUT', path: `${API}/bids/${B2}/lines/S.01`, login: 'asha.rao', headers: { 'If-Match': q((memo[s][`lines ${B2} after the lock`]?.items ?? []).find((l) => l.ref === 'S.01')?.version) }, body: { answer: 'Changed after the lock.' } }));
  await step('bulk approve on the locked bid: refused', (s) => ({ method: 'POST', path: `${API}/bids/${B2}/lines/actions/bulk-approve`, login: 'asha.rao', body: { lines: versions(s, `lines ${B2} after the lock`).slice(0, 1) } }));
  await step('asha reopens a locked line: refused', (s) => ({ method: 'POST', path: `${API}/bids/${B2}/lines/R.02/actions/reopen`, login: 'asha.rao', headers: { 'If-Match': q((memo[s][`lines ${B2} after the lock`]?.items ?? []).find((l) => l.ref === 'R.02')?.version) }, body: {} }));
  await step('jordan approves again: refused', () => ({ method: 'POST', path: `${S(B2)}/actions/approve`, login: 'jordan.lee', body: {} }));
  await step('jordan returns after the lock: refused', () => ({ method: 'POST', path: `${S(B2)}/actions/return`, login: 'jordan.lee', body: { note: 'Too late.' } }));
}
