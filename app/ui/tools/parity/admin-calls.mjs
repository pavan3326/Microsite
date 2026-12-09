/**
 * Parity calls for the admin area (DS-ADM-01, -02, -03, -11), run by compare-standin-live.mjs. Reads as each persona,
 * then drives the four-eyes paths: a role asked for by the administrator and approved by security, a role security
 * may not approve for herself, a deal role that puts the person on the deal team and comes off again, the quarterly
 * review prepared and confirmed, list values added, renamed, retired and restored, a product line registered and
 * completed, and an owner-group member asked for by the line admin. Each side keeps its own answers (memo), so ids
 * and versions are taken from that side's earlier calls.
 */
export async function adminCalls({ step, get, memo, API }) {
  const A = '/admin';
  const q = (v) => `"${v}"`;
  const key = (name) => `parity-admin-${name}`.slice(0, 64);
  const send = (method, login, p, body, headers = {}) => ({ method, path: `${API}${A}${p}`, login, body, headers });
  const create = (login, p, body, name) => () => send('POST', login, p, body, { 'Idempotency-Key': key(name) });
  const at = (s, name) => memo[s][name];

  // ---------------------------------------------------------------- reads as each persona
  for (const who of ['casey.morgan', 'riya.shah', 'omar.haddad']) await step(`admin people as ${who}`, get(who, `${A}/people`));
  await step('admin people as asha: refused', get('asha.rao', `${A}/people`));
  for (const who of ['casey.morgan', 'riya.shah', 'omar.haddad']) await step(`person li.wei as ${who}`, get(who, `${A}/people/li.wei`));
  await step('person noor.haddad as omar: not on his line', get('omar.haddad', `${A}/people/noor.haddad`));
  await step('person hana.kobayashi as casey', get('casey.morgan', `${A}/people/hana.kobayashi`));
  for (const who of ['casey.morgan', 'riya.shah']) await step(`waiting requests as ${who}`, get(who, `${A}/grant-requests`));
  await step('all requests as casey', get('casey.morgan', `${A}/grant-requests?status=all`));
  await step('requests with an unknown status', get('casey.morgan', `${A}/grant-requests?status=parked`));
  await step('requests as omar: refused', get('omar.haddad', `${A}/grant-requests`));

  // ---------------------------------------------------------------- add a person
  const priya = { name: 'Priya Nair', jobTitle: 'Solution consultant', email: 'priya.nair@example.com', region: 'UK' };
  await step('casey adds a person without a key', () => send('POST', 'casey.morgan', '/people', priya));
  await step('casey adds Priya Nair', create('casey.morgan', '/people', priya, 'priya'));
  await step('casey adds Priya again with the same key', create('casey.morgan', '/people', priya, 'priya'));
  await step('casey reuses the key for someone else', create('casey.morgan', '/people', { name: 'Someone Else' }, 'priya'));
  await step('casey adds Priya under a new key: exists', create('casey.morgan', '/people', priya, 'priya-2'));
  await step('casey adds a person with a bad email', create('casey.morgan', '/people', { name: 'Tom Bad', email: 'not-an-email' }, 'bad-email'));
  await step('riya adds a person: refused', create('riya.shah', '/people', priya, 'riya-adds'));
  await step('casey edits hana', (s) => send('PUT', 'casey.morgan', '/people/hana.kobayashi', { jobTitle: 'Senior presales consultant' }, { 'If-Match': q(at(s, 'person hana.kobayashi as casey')?.version) }));
  await step('casey edits hana on an old version', (s) => send('PUT', 'casey.morgan', '/people/hana.kobayashi', { jobTitle: 'Again' }, { 'If-Match': q(at(s, 'person hana.kobayashi as casey')?.version) }));

  // ---------------------------------------------------------------- a role, four eyes
  const fnl = { role: 'FNL', scope: { kind: 'productLine', code: 'EMACH_WEALTH' }, reason: 'Joins the Wealth bid team as a functional lead.' };
  await step('session as sam before', get('sam.okafor', '/session'));
  await step('casey asks FNL for sam', create('casey.morgan', '/people/sam.okafor/grant-requests', fnl, 'sam-fnl'));
  await step('casey asks FNL for sam again: waiting', create('casey.morgan', '/people/sam.okafor/grant-requests', fnl, 'sam-fnl-2'));
  await step('casey asks for asha a role she holds', create('casey.morgan', '/people/asha.rao/grant-requests', { ...fnl, reason: 'Again.' }, 'asha-fnl'));
  await step('casey asks BUH on one deal: refused', create('casey.morgan', '/people/asha.rao/grant-requests', { role: 'BUH', scope: { kind: 'deal', code: 'BID-2027-001' }, reason: 'One deal.' }, 'asha-buh'));
  await step('casey asks with no reason', create('casey.morgan', '/people/sam.okafor/grant-requests', { role: 'TEC', scope: { kind: 'productLine', code: 'EMACH_WEALTH' } }, 'sam-tec'));
  await step('casey approves her own request: refused', (s) => send('POST', 'casey.morgan', `/grant-requests/${at(s, 'casey asks FNL for sam')?.id}/actions/approve`, {}));
  await step('riya approves the request for sam', (s) => send('POST', 'riya.shah', `/grant-requests/${at(s, 'casey asks FNL for sam')?.id}/actions/approve`, {}, { 'If-Match': q(at(s, 'casey asks FNL for sam')?.version) }));
  await step('riya approves it again', (s) => send('POST', 'riya.shah', `/grant-requests/${at(s, 'casey asks FNL for sam')?.id}/actions/approve`, {}));
  await step('session as sam after', get('sam.okafor', '/session'));
  await step('person sam as casey', get('casey.morgan', `${A}/people/sam.okafor`));

  await step('casey asks PRV for riya', create('casey.morgan', '/people/riya.shah/grant-requests', { role: 'PRV', scope: { kind: 'productLine', code: 'EMACH_WEALTH' }, reason: 'Covers product review in January.' }, 'riya-prv'));
  await step('riya sees her own request held back', get('riya.shah', `${A}/grant-requests`));
  await step('riya approves a role for herself: refused', (s) => send('POST', 'riya.shah', `/grant-requests/${at(s, 'casey asks PRV for riya')?.id}/actions/approve`, {}));
  await step('riya rejects without a note', (s) => send('POST', 'riya.shah', `/grant-requests/${at(s, 'casey asks PRV for riya')?.id}/actions/reject`, {}));
  await step('riya withdraws casey\'s request: refused', (s) => send('POST', 'riya.shah', `/grant-requests/${at(s, 'casey asks PRV for riya')?.id}/actions/withdraw`));
  await step('casey withdraws the request for riya', (s) => send('POST', 'casey.morgan', `/grant-requests/${at(s, 'casey asks PRV for riya')?.id}/actions/withdraw`, null, { 'If-Match': q(at(s, 'casey asks PRV for riya')?.version) }));
  await step('riya rejects the waiting request for kenji', (s) => send('POST', 'riya.shah', `/grant-requests/${at(s, 'waiting requests as riya.shah')?.items?.[0]?.id}/actions/reject`, { note: 'Li Wei is back before February.' }));

  // ---------------------------------------------------------------- a deal role
  await step('casey asks FNL on BID-2027-001 for kenji', create('casey.morgan', '/people/kenji.sato/grant-requests', { role: 'FNL', scope: { kind: 'deal', code: 'BID-2027-001' }, reason: 'Helps on one bid.' }, 'kenji-deal'));
  await step('riya approves the deal role', (s) => send('POST', 'riya.shah', `/grant-requests/${at(s, 'casey asks FNL on BID-2027-001 for kenji')?.id}/actions/approve`, { note: 'For this bid only.' }));
  await step('person kenji with the deal role', get('casey.morgan', `${A}/people/kenji.sato`));
  const dealGrant = (s) => (at(s, 'person kenji with the deal role')?.grants ?? []).find((g) => g.scope?.kind === 'deal');
  await step('casey removes the deal role without a reason', (s) => send('POST', 'casey.morgan', `/grants/${dealGrant(s)?.id}/actions/revoke`, {}));
  await step('casey removes the deal role', (s) => send('POST', 'casey.morgan', `/grants/${dealGrant(s)?.id}/actions/revoke`, { reason: 'The bid went in.' }, { 'If-Match': q(dealGrant(s)?.version) }));
  await step('casey removes her own role: refused', () => send('POST', 'casey.morgan', '/grants/10/actions/revoke', { reason: 'Test.' }));

  // ---------------------------------------------------------------- the quarterly review
  await step('review as casey', get('casey.morgan', `${A}/access-reviews/current`));
  await step('review as omar: refused', get('omar.haddad', `${A}/access-reviews/current`));
  await step('casey starts the review', create('casey.morgan', '/access-reviews', {}, 'review'));
  await step('casey starts it again', create('casey.morgan', '/access-reviews', {}, 'review-2'));
  await step('casey sends it with lines open', (s) => send('POST', 'casey.morgan', `/access-reviews/${at(s, 'casey starts the review')?.id}/actions/submit`));
  const items = (s) => at(s, 'casey starts the review')?.items ?? [];
  const rid = (s) => at(s, 'casey starts the review')?.id;
  await step('casey keeps her own role: refused', (s) => send('PUT', 'casey.morgan', `/access-reviews/${rid(s)}/items/${items(s).find((i) => i.own)?.id}`, { decision: 'KEEP' }));
  await step('casey removes noor without a note', (s) => send('PUT', 'casey.morgan', `/access-reviews/${rid(s)}/items/${items(s).find((i) => i.person.login === 'noor.haddad')?.id}`, { decision: 'REMOVE' }));
  const n = 30;
  for (let i = 0; i < n; i++) {
    await step(`casey decides review line ${i + 1}`, (s) => {
      const it = items(s).filter((x) => !x.own)[i];
      if (!it) return get('casey.morgan', `${A}/access-reviews/current`)();
      const remove = it.person.login === 'noor.haddad';
      return send('PUT', 'casey.morgan', `/access-reviews/${rid(s)}/items/${it.id}`, remove ? { decision: 'REMOVE', note: 'Moved to another team.' } : { decision: 'KEEP' });
    });
  }
  await step('casey sends the review', (s) => send('POST', 'casey.morgan', `/access-reviews/${rid(s)}/actions/submit`));
  await step('riya confirms with casey\'s line open', (s) => send('POST', 'riya.shah', `/access-reviews/${rid(s)}/actions/confirm`, {}));
  await step('riya keeps casey\'s role', (s) => send('PUT', 'riya.shah', `/access-reviews/${rid(s)}/items/${items(s).find((i) => i.person.login === 'casey.morgan')?.id}`, { decision: 'KEEP' }));
  await step('riya confirms the review', (s) => send('POST', 'riya.shah', `/access-reviews/${rid(s)}/actions/confirm`, { note: 'Checked.' }));
  await step('noor after the review', get('casey.morgan', `${A}/people/noor.haddad`));
  await step('review as riya after', get('riya.shah', `${A}/access-reviews/current`));

  // ---------------------------------------------------------------- lists
  for (const who of ['casey.morgan', 'ben.carter', 'omar.haddad']) await step(`lists as ${who}`, get(who, `${A}/lists`));
  for (const code of ['MEETING_VISIBILITY', 'LEAD_SOURCE', 'OPPORTUNITY_TYPE']) await step(`list ${code} as ben`, get('ben.carter', `${A}/lists/${code}`));
  await step('list OUTCOME_REASON as omar', get('omar.haddad', `${A}/lists/OUTCOME_REASON`));
  await step('ben adds a lead source', create('ben.carter', '/lists/LEAD_SOURCE/values', { label: 'Industry event' }, 'lead-event'));
  await step('ben adds it again', create('ben.carter', '/lists/LEAD_SOURCE/values', { label: 'industry event' }, 'lead-event-2'));
  await step('ben adds a value at a business unit', create('ben.carter', '/lists/OUTCOME_REASON/values', { label: 'Budget withdrawn', scope: { kind: 'businessUnit', code: 'WEALTH' } }, 'outcome-budget'));
  await step('casey adds to a fixed list', create('casey.morgan', '/lists/ACTION_STATUS/values', { label: 'Parked' }, 'action-parked'));
  await step('omar adds a value: refused', create('omar.haddad', '/lists/LEAD_SOURCE/values', { label: 'Referral' }, 'omar-referral'));
  await step('ben renames and moves it to the top', (s) => send('PUT', 'ben.carter', `/lists/LEAD_SOURCE/values/${at(s, 'ben adds a lead source')?.id}`, { label: 'Industry events', order: 0 }, { 'If-Match': q(at(s, 'ben adds a lead source')?.version) }));
  await step('ben retires it', (s) => send('POST', 'ben.carter', `/lists/LEAD_SOURCE/values/${at(s, 'ben adds a lead source')?.id}/actions/retire`));
  await step('the lead sources for new records', get('tom.hale', '/lists/LEAD_SOURCE'));
  await step('the lead sources for old records', get('tom.hale', '/lists/LEAD_SOURCE?include=retired'));
  await step('ben restores it', (s) => send('POST', 'ben.carter', `/lists/LEAD_SOURCE/values/${at(s, 'ben adds a lead source')?.id}/actions/restore`));
  const dealTeam = (s) => (at(s, 'list MEETING_VISIBILITY as ben')?.values ?? []).find((x) => x.code === 'DEAL_TEAM');
  await step('ben retires the deal-team visibility: refused', (s) => send('POST', 'ben.carter', `/lists/MEETING_VISIBILITY/values/${dealTeam(s)?.id}/actions/retire`));
  await step('ben renames the deal-team visibility', (s) => send('PUT', 'ben.carter', `/lists/MEETING_VISIBILITY/values/${dealTeam(s)?.id}`, { label: 'Deal team only' }));
  await step('lists after the changes as ben', get('ben.carter', `${A}/lists`));

  // ---------------------------------------------------------------- product lines and owner groups
  for (const who of ['casey.morgan', 'omar.haddad']) await step(`product lines as ${who}`, get(who, `${A}/product-lines`));
  for (const code of ['EMACH_WEALTH', 'EMACH_LENDING']) await step(`line ${code} as omar`, get('omar.haddad', `${A}/product-lines/${code}`));
  const payments = { name: 'eMACH.ai Payments', businessUnit: 'WEALTH', regions: ['UK'], opportunityTypes: ['RETAIL'] };
  await step('casey registers Payments', create('casey.morgan', '/product-lines', payments, 'payments'));
  await step('casey registers it again', create('casey.morgan', '/product-lines', payments, 'payments-2'));
  await step('casey registers with no regions', create('casey.morgan', '/product-lines', { ...payments, name: 'eMACH.ai Cards', regions: [] }, 'cards'));
  await step('omar registers a line: refused', create('omar.haddad', '/product-lines', { ...payments, name: 'eMACH.ai Cards' }, 'omar-cards'));
  await step('omar completes Wealth', (s) => send('PUT', 'omar.haddad', '/product-lines/EMACH_WEALTH', { currentRelease: 'R27.1' }, { 'If-Match': q(at(s, 'line EMACH_WEALTH as omar')?.version) }));
  await step('omar renames Wealth: refused', () => send('PUT', 'omar.haddad', '/product-lines/EMACH_WEALTH', { name: 'Renamed' }));
  await step('omar edits Lending: refused', () => send('PUT', 'omar.haddad', '/product-lines/EMACH_LENDING', { summary: 'Not mine.' }));
  await step('casey completes Payments', (s) => send('PUT', 'casey.morgan', `/product-lines/${at(s, 'casey registers Payments')?.code}`, { summary: 'Card and account payments.', currentRelease: 'R1.0', knowledgeSource: 'TEMPLATE' }));
  for (const who of ['omar.haddad', 'casey.morgan']) await step(`owner group of Wealth as ${who}`, get(who, `${A}/product-lines/EMACH_WEALTH/owner-group`));
  await step('owner group of Lending as omar: refused', get('omar.haddad', `${A}/product-lines/EMACH_LENDING/owner-group`));
  await step('omar asks CMO for hana', create('omar.haddad', '/people/hana.kobayashi/grant-requests', { role: 'CMO', scope: { kind: 'productLine', code: 'EMACH_WEALTH' }, reason: 'Owns Wealth marketing.' }, 'hana-cmo'));
  await step('omar asks CMO on Lending: refused', create('omar.haddad', '/people/hana.kobayashi/grant-requests', { role: 'CMO', scope: { kind: 'productLine', code: 'EMACH_LENDING' }, reason: 'Not mine.' }, 'hana-cmo-lending'));
  await step('riya approves hana as CMO', (s) => send('POST', 'riya.shah', `/grant-requests/${at(s, 'omar asks CMO for hana')?.id}/actions/approve`, {}));
  await step('omar renames the group', (s) => send('PUT', 'omar.haddad', '/product-lines/EMACH_WEALTH/owner-group', { name: 'Wealth product council' }, { 'If-Match': q(at(s, 'owner group of Wealth as omar.haddad')?.version) }));
  const hana = (s) => (at(s, 'omar renames the group')?.slots ?? []).find((x) => x.role === 'CMO')?.members?.find((m) => m.person.login === 'hana.kobayashi');
  await step('omar removes hana from the group', (s) => send('POST', 'omar.haddad', `/grants/${hana(s)?.grantId}/actions/revoke`, { reason: 'Moved to the Lending team.' }));
  await step('owner group of Wealth after', get('omar.haddad', `${A}/product-lines/EMACH_WEALTH/owner-group`));
  // a line with no group row yet reads as version 0 and renames from it; the old version is then stale
  await step('owner group of Lending as casey', get('casey.morgan', `${A}/product-lines/EMACH_LENDING/owner-group`));
  await step('casey renames the Lending group from version 0', (s) => send('PUT', 'casey.morgan', '/product-lines/EMACH_LENDING/owner-group', { name: 'Lending owners' }, { 'If-Match': q(at(s, 'owner group of Lending as casey')?.version) }));
  await step('casey renames it again on the old version', (s) => send('PUT', 'casey.morgan', '/product-lines/EMACH_LENDING/owner-group', { name: 'Again' }, { 'If-Match': q(at(s, 'owner group of Lending as casey')?.version) }));
  // approval re-checks the person: one disabled after the request cannot be given the role
  await step('casey asks FNL for priya', create('casey.morgan', '/people/priya.nair/grant-requests', { role: 'FNL', scope: { kind: 'global' }, reason: 'Starts on presales.' }, 'priya-fnl'));
  await step('casey disables priya', (s) => send('PUT', 'casey.morgan', '/people/priya.nair', { status: 'DISABLED' }, { 'If-Match': q(at(s, 'casey adds Priya Nair')?.version) }));
  await step('riya approves for a disabled person: refused', (s) => send('POST', 'riya.shah', `/grant-requests/${at(s, 'casey asks FNL for priya')?.id}/actions/approve`, {}));
  // sales operations reads the scopes for list values; someone with no admin screen is refused
  await step('access options as ben', get('ben.carter', `${A}/access-options`));
  await step('access options as asha: refused', get('asha.rao', `${A}/access-options`));
  // put sam back as he was, so the calls that follow see the demo's own people
  const samFnl = (s) => (at(s, 'person sam as casey')?.grants ?? []).find((g) => g.role === 'FNL' && g.active);
  await step('casey removes the FNL role from sam', (s) => send('POST', 'casey.morgan', `/grants/${samFnl(s)?.id}/actions/revoke`, { reason: 'Back to selling only.' }));
  await step('session as sam at the end', get('sam.okafor', '/session'));
  await step('admin people as casey at the end', get('casey.morgan', `${A}/people`));
}
