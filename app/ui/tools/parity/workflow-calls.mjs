/**
 * Calls for the newer seller/leadership workflows. The run creates its own uniquely named room and pursuit; it never
 * clears service state. Generated identifiers are tagged for symbolisation by compare-standin-live.mjs.
 */
const RUN = `${Date.now()}-${process.pid}`;
const ACCOUNT = `Parity Banking ${RUN}`;
const WEBSITE = `https://parity-${RUN}.example`;
const q = (version) => `"${version}"`;
const bodyAt = (memo, side, name) => memo[side][name];
const versionAt = (memo, side, name) => q(bodyAt(memo, side, name)?.version);
const roomId = (memo, side) => bodyAt(memo, side, 'create parity room')?.id;
const opportunityRef = (memo, side) => bodyAt(memo, side, 'create parity opportunity')?.ref;
const proposalId = (memo, side) => bodyAt(memo, side, 'create parity proposal')?.id;
const sandboxId = (memo, side) => bodyAt(memo, side, 'create parity sandbox request')?.id;

async function pursuitCalls({ step, get, memo, API }) {
  const rooms = `${API}/pursuit/rooms`;
  const opportunities = `${API}/pursuit/opportunities`;
  const roomPath = (side, suffix = '') => `${rooms}/${encodeURIComponent(roomId(memo, side))}${suffix}`;
  const opportunityPath = (side, suffix = '') => `${opportunities}/${encodeURIComponent(opportunityRef(memo, side))}${suffix}`;

  for (const who of ['sam.okafor', 'jordan.lee']) await step(`pursuit rooms as ${who}`, get(who, '/pursuit/rooms'));
  await step('pursuit opportunities as sam.okafor', get('sam.okafor', '/pursuit/opportunities'));
  await step('pursuit opportunities as tom.hale', get('tom.hale', '/pursuit/opportunities'));
  await step('pursuit opportunities as clara.novak: refused', get('clara.novak', '/pursuit/opportunities'));

  await step('create parity room', () => ({
    method: 'POST', path: rooms, login: 'sam.okafor', symbol: 'room',
    headers: { 'Idempotency-Key': `parity-room-${RUN}` },
    body: {
      accountName: ACCOUNT, websiteUrl: WEBSITE, productLine: 'Intellect Wealth', engagementType: 'new-logo',
      templateId: 'tpl-uk-private-wealth', expiryDays: 30, notes: 'Parity lifecycle verification room.',
    },
  }));
  await step('submit parity room with another guard open: refused', (side) => ({
    method: 'POST', path: roomPath(side, '/actions/submit-approval'), login: 'sam.okafor',
    headers: { 'If-Match': versionAt(memo, side, 'create parity room') }, body: {},
  }));
  await step('resolve parity room guard', (side) => ({
    method: 'POST', path: roomPath(side, '/guards/G-COPY/actions/resolve'), login: 'sam.okafor',
    headers: { 'If-Match': versionAt(memo, side, 'create parity room') }, body: {},
  }));
  await step('submit parity room', (side) => ({
    method: 'POST', path: roomPath(side, '/actions/submit-approval'), login: 'sam.okafor',
    headers: { 'If-Match': versionAt(memo, side, 'resolve parity room guard') }, body: {},
  }));
  await step('seller cannot approve parity room: refused', (side) => ({
    method: 'POST', path: roomPath(side, '/actions/approve'), login: 'sam.okafor',
    headers: { 'If-Match': versionAt(memo, side, 'submit parity room') }, body: {},
  }));
  await step('approve parity room', (side) => ({
    method: 'POST', path: roomPath(side, '/actions/approve'), login: 'jordan.lee',
    headers: { 'If-Match': versionAt(memo, side, 'submit parity room') }, body: {},
  }));

  await step('create parity opportunity', () => ({
    method: 'POST', path: opportunities, login: 'sam.okafor', symbol: 'opportunity',
    headers: { 'Idempotency-Key': `parity-opportunity-${RUN}` },
    body: {
      accountName: ACCOUNT, contactName: 'Avery Example', topic: 'Private wealth platform evaluation',
      leadSource: 'Parity verification', businessUnit: 'iGCB / Wealth', leadCategory: 'Prospect',
      lob: 'Private Banking', initialStage: 'P0',
    },
  }));
  await step('update parity opportunity P0', (side) => ({
    method: 'PUT', path: opportunityPath(side), login: 'sam.okafor',
    headers: { 'If-Match': versionAt(memo, side, 'create parity opportunity') },
    body: { dealType: 'new-logo', estCloseDate: '2027-06-30', estRevenue: 480000 },
  }));
  await step('advance parity opportunity to P1', (side) => ({
    method: 'POST', path: opportunityPath(side, '/actions/advance'), login: 'sam.okafor',
    headers: { 'If-Match': versionAt(memo, side, 'update parity opportunity P0') }, body: {},
  }));
  await step('update parity opportunity P1', (side) => ({
    method: 'PUT', path: opportunityPath(side), login: 'sam.okafor',
    headers: { 'If-Match': versionAt(memo, side, 'advance parity opportunity to P1') },
    body: {
      productPillar: 'Intellect Wealth Qube', demoType: 'Guided product demonstration',
      demoDate: '2027-01-15', painPoints: 'Manual suitability and fragmented reporting.', ddrSubmitted: true,
    },
  }));
  await step('advance parity opportunity to P2', (side) => ({
    method: 'POST', path: opportunityPath(side, '/actions/advance'), login: 'sam.okafor',
    headers: { 'If-Match': versionAt(memo, side, 'update parity opportunity P1') }, body: {},
  }));
  await step('update parity opportunity P2', (side) => ({
    method: 'PUT', path: opportunityPath(side), login: 'sam.okafor',
    headers: { 'If-Match': versionAt(memo, side, 'advance parity opportunity to P2') },
    body: { dealType: 'new-logo', estCloseDate: '2027-06-30', estRevenue: 480000, competitor: 'Temenos' },
  }));
  await step('advance parity opportunity to P3', (side) => ({
    method: 'POST', path: opportunityPath(side, '/actions/advance'), login: 'sam.okafor',
    headers: { 'If-Match': versionAt(memo, side, 'update parity opportunity P2') }, body: {},
  }));
  await step('update parity opportunity P3 fitment', (side) => ({
    method: 'PUT', path: opportunityPath(side), login: 'sam.okafor',
    headers: { 'If-Match': versionAt(memo, side, 'advance parity opportunity to P3') },
    body: {
      fitmentPct: 88,
      dwpFactors: { sponsorAccess: 30, solutionFit: 40, commercialAlignment: 30, competitiveEdge: 30 },
    },
  }));
  await step('recommend Bid for parity opportunity', (side) => ({
    method: 'POST', path: opportunityPath(side, '/actions/bid-decision'), login: 'sam.okafor',
    headers: { 'If-Match': versionAt(memo, side, 'update parity opportunity P3 fitment') },
    body: {
      mode: 'recommend', verdict: 'bid', callDate: '2027-01-11', rfpDueDate: '2027-02-15',
      winThemes: 'Fast implementation and a secure client evaluation.', competitiveEdge: 'Strong wealth workflow fit.',
      commercialNotes: 'Indicative year-one investment recorded.',
    },
  }));
  await step('business head agrees parity Bid', (side) => ({
    method: 'POST', path: opportunityPath(side, '/actions/bid-decision'), login: 'elena.duarte',
    headers: { 'If-Match': versionAt(memo, side, 'recommend Bid for parity opportunity') },
    body: { mode: 'agree', verdict: 'bid' },
  }));
  await step('advance parity opportunity to P4', (side) => ({
    method: 'POST', path: opportunityPath(side, '/actions/advance'), login: 'sam.okafor',
    headers: { 'If-Match': versionAt(memo, side, 'business head agrees parity Bid') }, body: {},
  }));
  await step('update parity opportunity P4', (side) => ({
    method: 'PUT', path: opportunityPath(side), login: 'sam.okafor',
    headers: { 'If-Match': versionAt(memo, side, 'advance parity opportunity to P4') },
    body: { sowStatus: 'Drafted', legalStatus: 'In review' },
  }));
  await step('advance parity opportunity to P5', (side) => ({
    method: 'POST', path: opportunityPath(side, '/actions/advance'), login: 'sam.okafor',
    headers: { 'If-Match': versionAt(memo, side, 'update parity opportunity P4') }, body: {},
  }));
  await step('close parity opportunity as won', (side) => ({
    method: 'POST', path: opportunityPath(side, '/actions/close'), login: 'sam.okafor',
    headers: { 'If-Match': versionAt(memo, side, 'advance parity opportunity to P5') },
    body: {
      outcome: 'won', actualCloseDate: '2027-01-11', actualRevenue: 480000,
      competitor: 'Temenos', summary: 'Won through verified parity of the pursuit lifecycle.',
    },
  }));
  await step('closed parity opportunity cannot be edited: refused', (side) => ({
    method: 'PUT', path: opportunityPath(side), login: 'sam.okafor',
    headers: { 'If-Match': versionAt(memo, side, 'close parity opportunity as won') }, body: { estRevenue: 490000 },
  }));
}

async function engagementCalls({ step, get, memo, API }) {
  const lead = (side) => encodeURIComponent(opportunityRef(memo, side));
  const learning = `${API}/engagement/learning`;
  await step('seller workspace as sam.okafor', get('sam.okafor', '/engagement/workspace'));
  await step('seller workspace as tom.hale: refused', get('tom.hale', '/engagement/workspace'));
  await step('prospect intelligence for parity lead', (side) => ({
    method: 'GET', path: `${API}/engagement/prospects/${lead(side)}`, login: 'sam.okafor',
  }));
  await step('leadership pipeline as elena.duarte', get('elena.duarte', '/engagement/leadership/pipeline'));
  await step('leadership pipeline as sam.okafor: refused', get('sam.okafor', '/engagement/leadership/pipeline'));
  await step('win-loss learning as ben.carter', get('ben.carter', '/engagement/learning'));
  await step('win-loss learning as sam.okafor: refused', get('sam.okafor', '/engagement/learning'));

  const lessonId = (side) => {
    const rows = memo[side]['win-loss learning as ben.carter']?.lessons ?? [];
    return rows.find((lesson) => lesson.accountName === ACCOUNT)?.id;
  };
  const lessonVersion = (side) => {
    const rows = memo[side]['win-loss learning as ben.carter']?.lessons ?? [];
    return rows.find((lesson) => lesson.accountName === ACCOUNT)?.version;
  };
  await step('seller cannot record parity learning: refused', (side) => ({
    method: 'POST', path: `${learning}/${encodeURIComponent(lessonId(side))}/actions/record`, login: 'sam.okafor',
    headers: { 'If-Match': q(lessonVersion(side)) },
    body: { destination: 'playbook', note: 'Capture the verified win driver.' },
  }));
  await step('record parity learning action', (side) => ({
    method: 'POST', path: `${learning}/${encodeURIComponent(lessonId(side))}/actions/record`, login: 'ben.carter',
    headers: { 'If-Match': q(lessonVersion(side)) },
    body: { destination: 'playbook', note: 'Capture the verified win driver.' },
  }));
  await step('record parity learning with stale version: refused', (side) => ({
    method: 'POST', path: `${learning}/${encodeURIComponent(lessonId(side))}/actions/record`, login: 'ben.carter',
    headers: { 'If-Match': '"1"' }, body: { destination: 'template', note: 'Stale write verification.' },
  }));
}

async function commercialCalls({ step, get, memo, API }) {
  const proposals = `${API}/commercial/proposals`;
  const proposalPath = (side, suffix = '') => `${proposals}/${encodeURIComponent(proposalId(memo, side))}${suffix}`;
  await step('sales lead cannot create parity proposal: refused', () => ({
    method: 'POST', path: proposals, login: 'sam.okafor',
    headers: { 'Idempotency-Key': `parity-proposal-denied-${RUN}` },
    body: { roomId: 'RM-AH-2027', roomName: 'Denied', currency: 'GBP', features: [], infrastructure: {} },
  }));
  await step('create parity proposal', (side) => ({
    method: 'POST', path: proposals, login: 'sofia.costa', symbol: 'proposal',
    // Initial validity is generated from each side's clock; subsequent user-entered validity is compared exactly.
    ignoreFields: ['validUntil'],
    headers: { 'Idempotency-Key': `parity-proposal-${RUN}` },
    body: {
      // The seeded room is shared with the commercial role; a newly created room belongs only to its seller team.
      roomId: 'RM-AH-2027', roomName: 'Ashcombe & Hale Private Bank', currency: 'GBP',
      features: [
        { id: 'wealth-core', name: 'Wealth platform', kind: 'platform', weeks: 12, price: 0 },
        { id: 'client-portal', name: 'Client portal', kind: 'optional', weeks: 8, price: 18000 },
      ],
      infrastructure: { monthlyHosting: 2300, annualPlatform: 120000, implementationOnce: 85000, region: 'UK London' },
    },
  }));
  await step('commercial cannot approve its own parity discount: refused', (side) => ({
    method: 'POST', path: proposalPath(side, '/discount-requests/DISC-1/actions/approve'), login: 'sofia.costa',
    headers: { 'If-Match': versionAt(memo, side, 'create parity proposal') }, body: { note: 'Not a BU approver.' },
  }));
  await step('parity proposal rejects discount above ceiling: refused', (side) => ({
    method: 'PUT', path: proposalPath(side), login: 'sofia.costa',
    headers: { 'If-Match': versionAt(memo, side, 'create parity proposal') },
    body: { validUntil: '2027-03-15', discountPct: 19, assumptions: ['Parity scope.'] },
  }));
  await step('update parity proposal at standard discount', (side) => ({
    method: 'PUT', path: proposalPath(side), login: 'sofia.costa',
    headers: { 'If-Match': versionAt(memo, side, 'create parity proposal') },
    body: { validUntil: '2027-03-15', discountPct: 4, assumptions: ['Parity scope.', 'Hosting held for year one.'] },
  }));
  await step('business head cannot request parity discount: refused', (side) => ({
    method: 'POST', path: proposalPath(side, '/discount-requests'), login: 'elena.duarte',
    headers: { 'If-Match': versionAt(memo, side, 'update parity proposal at standard discount'), 'Idempotency-Key': `parity-discount-denied-${RUN}` },
    body: { discountPct: 8, reason: 'Competitive evaluation allowance.' },
  }));
  await step('request parity business-unit discount', (side) => ({
    method: 'POST', path: proposalPath(side, '/discount-requests'), login: 'sofia.costa', symbol: 'discount',
    headers: { 'If-Match': versionAt(memo, side, 'update parity proposal at standard discount'), 'Idempotency-Key': `parity-discount-${RUN}` },
    symbolPath: 'discounts.0.id',
    body: { discountPct: 8, reason: 'Competitive evaluation allowance.' },
  }));
  const discountId = (side) => memo[side]['request parity business-unit discount']?.discounts?.[0]?.id;
  await step('approve parity discount', (side) => ({
    method: 'POST',
    path: proposalPath(side, `/discount-requests/${encodeURIComponent(discountId(side))}/actions/approve`),
    login: 'elena.duarte', headers: { 'If-Match': versionAt(memo, side, 'request parity business-unit discount') },
    body: { note: 'Business-unit approval for this scoped evaluation.' },
  }));
  await step('commercial cannot add parity redline: refused', (side) => ({
    method: 'POST', path: proposalPath(side, '/redlines'), login: 'sofia.costa',
    headers: { 'If-Match': versionAt(memo, side, 'approve parity discount') },
    body: { clause: 'Data residency', original: 'Standard region.', proposed: 'UK region.', rationale: 'Match client policy.' },
  }));
  await step('add parity proposal redline', (side) => ({
    method: 'POST', path: proposalPath(side, '/redlines'), login: 'clara.novak', symbol: 'redline',
    headers: { 'If-Match': versionAt(memo, side, 'approve parity discount') },
    body: {
      clause: 'Data residency', original: 'Standard region.', proposed: 'UK region.',
      rationale: 'Match the agreed client residency requirement.',
    },
  }));
}

async function sandboxCalls({ step, get, memo, API }) {
  const requests = `${API}/sandbox/requests`;
  const requestPath = (side, action) => `${requests}/${encodeURIComponent(sandboxId(memo, side))}/actions/${action}`;
  await step('sandbox queue as sam.okafor', get('sam.okafor', '/sandbox/requests'));
  await step('sandbox queue as tom.hale: refused', get('tom.hale', '/sandbox/requests'));
  await step('create parity sandbox request', (side) => ({
    method: 'POST', path: requests, login: 'sam.okafor', symbol: 'sandbox',
    headers: { 'Idempotency-Key': `parity-sandbox-${RUN}` },
    body: {
      roomId: roomId(memo, side), roomName: ACCOUNT, selectedFeatures: ['wealth-core', 'client-portal'],
      region: 'UK London', requestedDays: 21, entities: ['Parity Bank UK', 'Parity Bank Europe'],
      day0Target: '2027-01-20', notes: 'Synthetic data only; parity lifecycle verification.',
    },
  }));
  await step('seller cannot claim parity sandbox: refused', (side) => ({
    method: 'POST', path: requestPath(side, 'claim'), login: 'sam.okafor',
    headers: { 'If-Match': versionAt(memo, side, 'create parity sandbox request') }, body: {},
  }));
  await step('ops claims parity sandbox', (side) => ({
    method: 'POST', path: requestPath(side, 'claim'), login: 'ivan.kowalski',
    headers: { 'If-Match': versionAt(memo, side, 'create parity sandbox request') }, body: {},
  }));
  await step('ops claims parity sandbox twice: refused', (side) => ({
    method: 'POST', path: requestPath(side, 'claim'), login: 'ivan.kowalski',
    headers: { 'If-Match': versionAt(memo, side, 'ops claims parity sandbox') }, body: {},
  }));
  let previous = 'ops claims parity sandbox';
  for (const [key, label] of [
    ['scope', 'parity scope check'], ['identity', 'parity identity check'], ['data', 'parity data check'],
    ['security', 'parity security check'], ['day0', 'parity day-zero check'],
  ]) {
    const name = `ops records ${label}`;
    await step(name, (side) => ({
      method: 'POST', path: requestPath(side, 'day0-check'), login: 'ivan.kowalski',
      headers: { 'If-Match': versionAt(memo, side, previous) },
      body: { readinessKey: key, passed: true, note: 'Verified against the synthetic-data checklist.' },
    }));
    previous = name;
  }
  await step('ops extends ready parity sandbox', (side) => ({
    method: 'POST', path: requestPath(side, 'extend'), login: 'ivan.kowalski',
    headers: { 'If-Match': versionAt(memo, side, previous) }, body: { days: 7, note: 'Approved short extension.' },
  }));
  await step('ops expires parity sandbox', (side) => ({
    method: 'POST', path: requestPath(side, 'expire'), login: 'ivan.kowalski',
    headers: { 'If-Match': versionAt(memo, side, 'ops extends ready parity sandbox') }, body: {},
  }));
  await step('ops reclaims parity sandbox', (side) => ({
    method: 'POST', path: requestPath(side, 'reclaim'), login: 'ivan.kowalski',
    headers: { 'If-Match': versionAt(memo, side, 'ops expires parity sandbox') }, body: { note: 'Evaluation complete.' },
  }));
}

export const workflowCalls = [pursuitCalls, engagementCalls, commercialCalls, sandboxCalls];
