/**
 * Parity calls for the knowledge library (`library.yaml`: DS-KNW-06 answers, DS-KNW-13 promotion, DS-KNW-07 proof),
 * run by compare-standin-live.mjs after the bid calls. Reads by every persona the screen policy lists, the stale rule,
 * the workbench lookup, an answer written, sent, returned, sent again and approved, the security owner's rule, a stale
 * answer refused for use and then reviewed, a bid answer promoted with a client's name scrubbed, and proof through
 * legal to a seller's pick. Decisions are dated on the business date on both sides, so the whole record compares.
 */
export async function libraryCalls({ step, get, memo, API }) {
  const L = `${API}/library`;
  const q = (v) => `"${v}"`;
  const ver = (s, name) => q(memo[s][name]?.version);

  // ---------------------------------------------------------------- reading, by persona
  for (const who of ['grace.lindqvist', 'li.wei', 'asha.rao', 'samuel.osei', 'omar.haddad', 'sam.okafor', 'tom.hale']) {
    await step(`library answers as ${who}`, get(who, '/library/answers'));
  }
  await step('library stale answers as grace', get('grace.lindqvist', '/library/answers?status=stale'));
  await step('library search "statement branding" as asha', get('asha.rao', '/library/answers?q=statement%20branding'));
  await step('library security answers as li', get('li.wei', '/library/answers?kind=SECURITY&status=mine'));
  await step('library bad filter: refused', get('grace.lindqvist', '/library/answers?status=old'));
  await step('library answer ANS-0011 as asha', get('asha.rao', '/library/answers/ANS-0011'));
  await step('library draft ANS-0007 as asha: not found', get('asha.rao', '/library/answers/ANS-0007'));
  await step('library lending answer as asha: out of scope', get('asha.rao', '/library/answers/ANS-0016'));

  // ---------------------------------------------------------------- the workbench lookup
  await step('library find for line A.07 as asha', get('asha.rao', '/library/answers/search?bidRef=BID-2027-001&lineRef=A.07'));
  await step('library find "encryption keys" as asha', get('asha.rao', '/library/answers/search?q=encryption%20keys&limit=3'));
  await step('library find with no words: refused', get('asha.rao', '/library/answers/search'));
  await step('library find as sam: refused screen', get('sam.okafor', '/library/answers/search?q=onboarding'));
  await step('library use stale ANS-0011: refused', () => ({ method: 'POST', path: `${L}/answers/ANS-0011/actions/use`, login: 'asha.rao', body: { bidRef: 'BID-2027-001', lineRef: 'A.07' } }));
  await step('library use ANS-0001', () => ({ method: 'POST', path: `${L}/answers/ANS-0001/actions/use`, login: 'asha.rao', body: { bidRef: 'BID-2027-001', lineRef: 'A.07' } }));

  // ---------------------------------------------------------------- write, send, return, approve
  await step('grace writes an answer without a key: refused', () => ({ method: 'POST', path: `${L}/answers`, login: 'grace.lindqvist', body: { topic: 'Tax' } }));
  await step('asha writes an answer: refused', () => ({ method: 'POST', path: `${L}/answers`, login: 'asha.rao', headers: { 'Idempotency-Key': 'lib-parity-asha-1' }, body: { topic: 'Tax' } }));
  await step('grace writes an answer with no question', () => ({ method: 'POST', path: `${L}/answers`, login: 'grace.lindqvist', headers: { 'Idempotency-Key': 'lib-parity-grace-0' }, body: { topic: 'Corporate actions', answerText: 'Yes.' } }));
  const draft = {
    topic: 'Corporate actions', question: 'Do you process voluntary corporate actions with client elections?',
    answerText: 'Yes. Ashcombe & Hale clients elect online, and the election flows to the custodian before the deadline.',
  };
  await step('grace writes an answer', () => ({ method: 'POST', path: `${L}/answers`, login: 'grace.lindqvist', headers: { 'Idempotency-Key': 'lib-parity-grace-1' }, body: draft }));
  await step('grace repeats the same create', () => ({ method: 'POST', path: `${L}/answers`, login: 'grace.lindqvist', headers: { 'Idempotency-Key': 'lib-parity-grace-1' }, body: draft }));
  await step('grace reuses the key differently: refused', () => ({ method: 'POST', path: `${L}/answers`, login: 'grace.lindqvist', headers: { 'Idempotency-Key': 'lib-parity-grace-1' }, body: { ...draft, topic: 'Other' } }));
  const ref = (s) => memo[s]['grace writes an answer']?.ref;
  await step('grace sends it without a source: refused', (s) => ({ method: 'POST', path: `${L}/answers/${ref(s)}/actions/submit`, login: 'grace.lindqvist', headers: { 'If-Match': ver(s, 'grace writes an answer') } }));
  await step('grace adds the source with a stale version', (s) => ({ method: 'PUT', path: `${L}/answers/${ref(s)}`, login: 'grace.lindqvist', headers: { 'If-Match': '"9"' }, body: { source: { text: 'Product guide R26.3, Corporate actions', release: 'R26.3' } } }));
  await step('grace adds the source', (s) => ({ method: 'PUT', path: `${L}/answers/${ref(s)}`, login: 'grace.lindqvist', headers: { 'If-Match': ver(s, 'grace writes an answer') }, body: { source: { text: 'Product guide R26.3, Corporate actions', release: 'R26.3' } } }));
  await step('grace sends it with a client name: refused', (s) => ({ method: 'POST', path: `${L}/answers/${ref(s)}/actions/submit`, login: 'grace.lindqvist', headers: { 'If-Match': ver(s, 'grace adds the source') } }));
  await step('grace takes the name out', (s) => ({ method: 'PUT', path: `${L}/answers/${ref(s)}`, login: 'grace.lindqvist', headers: { 'If-Match': ver(s, 'grace adds the source') }, body: { answerText: 'Yes. Clients elect online, and the election flows to the custodian before the deadline.' } }));
  await step('grace sends it', (s) => ({ method: 'POST', path: `${L}/answers/${ref(s)}/actions/submit`, login: 'grace.lindqvist', headers: { 'If-Match': ver(s, 'grace takes the name out') } }));
  await step('it as samuel', (s) => ({ method: 'GET', path: `${L}/answers/${ref(s)}`, login: 'samuel.osei' }));
  await step('samuel returns it without a note: refused', (s) => ({ method: 'POST', path: `${L}/answers/${ref(s)}/actions/return`, login: 'samuel.osei', headers: { 'If-Match': ver(s, 'grace sends it') }, body: { note: ' ' } }));
  await step('samuel returns it', (s) => ({ method: 'POST', path: `${L}/answers/${ref(s)}/actions/return`, login: 'samuel.osei', headers: { 'If-Match': ver(s, 'grace sends it') }, body: { note: 'Say which custodians are covered.' } }));
  await step('grace sends it again', (s) => ({ method: 'POST', path: `${L}/answers/${ref(s)}/actions/submit`, login: 'grace.lindqvist', headers: { 'If-Match': ver(s, 'samuel returns it') } }));
  await step('grace approves: refused', (s) => ({ method: 'POST', path: `${L}/answers/${ref(s)}/actions/approve`, login: 'grace.lindqvist', headers: { 'If-Match': ver(s, 'grace sends it again') } }));
  await step('samuel approves it', (s) => ({ method: 'POST', path: `${L}/answers/${ref(s)}/actions/approve`, login: 'samuel.osei', headers: { 'If-Match': ver(s, 'grace sends it again') }, body: { note: 'Good. Clear and short.' } }));
  await step('asha now finds it', (s) => ({ method: 'GET', path: `${L}/answers/${ref(s)}`, login: 'asha.rao' }));
  await step('grace changes approved wording: back to draft', (s) => ({ method: 'PUT', path: `${L}/answers/${ref(s)}`, login: 'grace.lindqvist', headers: { 'If-Match': ver(s, 'samuel approves it') }, body: { question: 'Do you process voluntary corporate actions?' } }));

  // ---------------------------------------------------------------- security answers are the owner's
  await step('ANS-0012 as grace', get('grace.lindqvist', '/library/answers/ANS-0012'));
  await step('grace edits li\'s security answer: refused', (s) => ({ method: 'PUT', path: `${L}/answers/ANS-0012`, login: 'grace.lindqvist', headers: { 'If-Match': ver(s, 'ANS-0012 as grace') }, body: { answerText: 'Changed.' } }));
  await step('grace reviews li\'s security answer: refused', (s) => ({ method: 'POST', path: `${L}/answers/ANS-0012/actions/review`, login: 'grace.lindqvist', headers: { 'If-Match': ver(s, 'ANS-0012 as grace') } }));
  await step('li writes a security answer', () => ({ method: 'POST', path: `${L}/answers`, login: 'li.wei', headers: { 'Idempotency-Key': 'lib-parity-li-1' }, body: { topic: 'Backup and recovery', question: 'What are your recovery time and point objectives?', answerText: 'Recovery within four hours, with at most fifteen minutes of data lost.', source: 'Security pack 2026, Resilience' } }));

  // ---------------------------------------------------------------- stale: refused, then reviewed
  await step('ANS-0011 as li', get('li.wei', '/library/answers/ANS-0011'));
  await step('li reviews ANS-0011 with a past date: refused', (s) => ({ method: 'POST', path: `${L}/answers/ANS-0011/actions/review`, login: 'li.wei', headers: { 'If-Match': ver(s, 'ANS-0011 as li') }, body: { reviewDate: '2026-12-01' } }));
  await step('li reviews ANS-0011', (s) => ({ method: 'POST', path: `${L}/answers/ANS-0011/actions/review`, login: 'li.wei', headers: { 'If-Match': ver(s, 'ANS-0011 as li') } }));
  await step('asha uses ANS-0011 now', () => ({ method: 'POST', path: `${L}/answers/ANS-0011/actions/use`, login: 'asha.rao', body: {} }));
  await step('library counts as grace after the changes', get('grace.lindqvist', '/library/answers'));

  // ---------------------------------------------------------------- promotion
  await step('promotion candidates as grace', get('grace.lindqvist', '/library/promotions/candidates'));
  await step('promotion candidates as asha: refused', get('asha.rao', '/library/promotions/candidates'));
  await step('promoted as asha', get('asha.rao', '/library/promotions'));
  await step('promoted as grace', get('grace.lindqvist', '/library/promotions'));
  const promote = (wording) => ({ bidRef: 'BID-2027-001', lineRef: 'C.05', question: 'Do you support model portfolios for advisers?', wording, owner: 'grace.lindqvist' });
  await step('grace promotes with a name left: refused', () => ({ method: 'POST', path: `${L}/promotions`, login: 'grace.lindqvist', headers: { 'Idempotency-Key': 'lib-parity-promo-0' }, body: promote('Ashcombe & Hale advisers use model portfolios today.') }));
  await step('grace promotes A.19 again: refused', () => ({ method: 'POST', path: `${L}/promotions`, login: 'grace.lindqvist', headers: { 'Idempotency-Key': 'lib-parity-promo-1' }, body: { ...promote('Text.'), lineRef: 'A.19' } }));
  await step('grace promotes a drafted line: refused', () => ({ method: 'POST', path: `${L}/promotions`, login: 'grace.lindqvist', headers: { 'Idempotency-Key': 'lib-parity-promo-2' }, body: { ...promote('Text.'), lineRef: 'A.38' } }));
  await step('grace promotes C.05', () => ({ method: 'POST', path: `${L}/promotions`, login: 'grace.lindqvist', headers: { 'Idempotency-Key': 'lib-parity-promo-3' }, body: promote('Advisers build and keep model portfolios, and the bank approves each model before it is used.') }));
  await step('promoted as asha after', get('asha.rao', '/library/promotions'));
  await step('promotion candidates as grace after', get('grace.lindqvist', '/library/promotions/candidates?bidRef=BID-2027-001'));

  // ---------------------------------------------------------------- proof
  for (const who of ['grace.lindqvist', 'clara.novak', 'sam.okafor']) await step(`proof as ${who}`, get(who, '/library/proof'));
  await step('proof waiting for legal as clara', get('clara.novak', '/library/proof?state=with_legal'));
  await step('expired proof as sam: not found', get('sam.okafor', '/library/proof/PRF-0004'));
  await step('PRF-0004 as grace', get('grace.lindqvist', '/library/proof/PRF-0004'));
  await step('sam picks expired proof: not found', () => ({ method: 'POST', path: `${L}/proof/PRF-0004/actions/pick`, login: 'sam.okafor', body: { usedFor: 'BID-2027-001' } }));
  await step('sam picks PRF-0001', () => ({ method: 'POST', path: `${L}/proof/PRF-0001/actions/pick`, login: 'sam.okafor', body: { usedFor: 'BID-2027-001' } }));
  await step('PRF-0005 as grace', get('grace.lindqvist', '/library/proof/PRF-0005'));
  await step('grace sends PRF-0005 without consent: refused', (s) => ({ method: 'POST', path: `${L}/proof/PRF-0005/actions/send-to-legal`, login: 'grace.lindqvist', headers: { 'If-Match': ver(s, 'PRF-0005 as grace') } }));
  await step('grace records the consent', (s) => ({ method: 'PUT', path: `${L}/proof/PRF-0005`, login: 'grace.lindqvist', headers: { 'If-Match': ver(s, 'PRF-0005 as grace') }, body: { consent: 'Two site visits a year, booked through us, prospects under NDA.' } }));
  await step('grace sends PRF-0005 to legal', (s) => ({ method: 'POST', path: `${L}/proof/PRF-0005/actions/send-to-legal`, login: 'grace.lindqvist', headers: { 'If-Match': ver(s, 'grace records the consent') } }));
  await step('clara declines without a note: refused', (s) => ({ method: 'POST', path: `${L}/proof/PRF-0005/actions/decline`, login: 'clara.novak', headers: { 'If-Match': ver(s, 'grace sends PRF-0005 to legal') }, body: {} }));
  await step('clara confirms PRF-0005', (s) => ({ method: 'POST', path: `${L}/proof/PRF-0005/actions/confirm`, login: 'clara.novak', headers: { 'If-Match': ver(s, 'grace sends PRF-0005 to legal') }, body: { note: 'Covered for site visits under NDA.' } }));
  await step('sam sees PRF-0005 now', get('sam.okafor', '/library/proof/PRF-0005'));
  await step('clara edits the summary: refused', (s) => ({ method: 'PUT', path: `${L}/proof/PRF-0005`, login: 'clara.novak', headers: { 'If-Match': ver(s, 'clara confirms PRF-0005') }, body: { summary: 'Changed.' } }));
  await step('grace changes the consent: back to draft', (s) => ({ method: 'PUT', path: `${L}/proof/PRF-0005`, login: 'grace.lindqvist', headers: { 'If-Match': ver(s, 'clara confirms PRF-0005') }, body: { consent: 'One site visit a year.' } }));
  await step('grace adds proof', () => ({ method: 'POST', path: `${L}/proof`, login: 'grace.lindqvist', headers: { 'Idempotency-Key': 'lib-parity-proof-1' }, body: { kind: 'AWARD', title: 'Wealth platform of the year 2026', summary: 'Judged on adviser tools and client reporting.', useUntil: '2027-12-31' } }));
  await step('proof counts as grace after', get('grace.lindqvist', '/library/proof'));
}
