import { WC_STATUS_TONE, wcToneForStatus } from './status';

describe('controlled status vocabulary (04 §4.2, ST-02)', () => {
  it('Decision VOCAB-01: Actioned = info, Issued = success, Current = success (good standing), In progress = info', () => {
    expect(wcToneForStatus('Actioned')).toBe('info');
    expect(wcToneForStatus('Issued')).toBe('success');
    expect(wcToneForStatus('Current')).toBe('success');
    expect(wcToneForStatus('In progress')).toBe('info');
    expect(wcToneForStatus('Cleared')).toBe('success');
  });

  it('Decision VOCAB-01: the freshness and step families resolve from the vocabulary', () => {
    expect([WC_STATUS_TONE['Ageing'], WC_STATUS_TONE['Stale']]).toEqual(['warning', 'error']);
    expect([WC_STATUS_TONE['Locked'], WC_STATUS_TONE['Complete']]).toEqual(['locked', 'success']);
  });

  /** The intents each vocabulary CR asks for (conflicts resolved once, see status.ts). */
  const ASKED: Readonly<Record<string, string>> = {
    // CR-F8-01
    'Pending authorisation': 'pending', 'Held – decision required': 'warning', Paused: 'neutral', Ended: 'neutral', 'Within tolerance': 'success',
    'Outside tolerance': 'warning', 'Within policy': 'success', 'Outside policy': 'warning', 'Routed for override': 'pending', Computed: 'info',
    'Order created': 'success', Flagged: 'warning', Delivered: 'success', 'Partially delivered': 'warning', 'Not delivered': 'error', Complete: 'success',
    'Partial — components unavailable': 'warning', 'In force': 'success', 'Awaiting client signature': 'pending', Collected: 'success', Scheduled: 'info',
    'Held — not collected': 'warning', Skipped: 'neutral',
    // CR-F3-02
    New: 'info', Contacted: 'info', Interested: 'info', Converted: 'success', Nurture: 'neutral', Closed: 'neutral', Open: 'info', Actioned: 'info',
    Dismissed: 'neutral', Expired: 'error', 'Not reached': 'neutral', 'In progress': 'info', Blocked: 'error', Met: 'success',
    // CR-F9-08 and CR-F2-05
    'Awaiting outcome': 'warning', 'Held — action outstanding': 'warning', 'Did not take place': 'neutral', 'Not started': 'neutral', Drafted: 'info',
    Reviewed: 'success', 'Not captured': 'neutral', Undecided: 'warning', Accepted: 'success', Amended: 'success', Expiring: 'warning', Held: 'success',
    'Not held': 'error', 'Not yet': 'warning', Applied: 'pending', Granted: 'success', Refused: 'error', Competent: 'success', 'Competence withdrawn': 'error',
    Certified: 'success', Structured: 'info', Unstructured: 'neutral', None: 'success', 'Open matter': 'warning', Attributed: 'success',
    'Held — service not evidenced': 'warning', Available: 'success', Clash: 'warning', 'Non-working day': 'warning', 'Not scheduled': 'neutral',
    // CR-F5-02
    Reopened: 'warning', Ageing: 'warning', Stale: 'error', 'Partly stale': 'warning', 'Substantially stale': 'error', 'Conflict — reconciliation required': 'warning',
    Consistent: 'success', 'Discovery in progress': 'info', 'Discovery complete': 'success', Outstanding: 'warning', 'Not due': 'success',
    // CR-F7-02
    'In pre-issue QA': 'pending', 'Cleared for issue': 'info', 'In review': 'pending', 'Awaiting issue': 'pending', 'Implementation unlocked': 'success',
    'Waiting on client acknowledgement': 'pending', 'Locked — client declined': 'locked', 'Awaiting suitability': 'pending', 'Awaiting account': 'pending',
    'Awaiting funds': 'pending', Placed: 'info', Executed: 'info', Funded: 'success', 'Signed off': 'success', 'Above ceiling': 'warning',
    'Breaches restriction': 'warning', Unrated: 'warning', Match: 'success', Mismatch: 'warning', 'Inside target market': 'success',
    'Advisory mismatch': 'warning', 'Negative target market': 'error', Recorded: 'success', 'Not recorded': 'neutral', Concluded: 'success',
    'Past target': 'error', 'Returned with reason': 'warning',
    // CR-F6-02
    Prioritised: 'info', 'Within surplus': 'success', 'Over surplus': 'warning', 'Sequenced — within surplus': 'success',
    'Over surplus — client accepted': 'warning', 'Not yet promoted': 'warning', Promoted: 'success', Split: 'success', Merged: 'success',
    'Not planned': 'neutral', 'Not yet projected': 'neutral', 'Not yet modelled': 'neutral', Projected: 'info', Modelled: 'info', 'On track': 'success',
    Close: 'warning', 'Off track': 'error', Likely: 'success', 'At risk': 'warning', Unlikely: 'error', Sustained: 'success', Depleting: 'warning',
    Depleted: 'error', 'Fund now': 'success', Defer: 'neutral', 'Scale back': 'warning', 'Marginal-rate basis': 'warning',
    // CR-F4-04
    Enquiry: 'neutral', Onboarding: 'info', 'Discovery booked': 'info', Verified: 'success', Requested: 'pending', Received: 'info',
    'Partially completed': 'pending', Completed: 'success', 'Not booked': 'neutral',
  };

  it('CR-F8-01 / F3-02 / F9-08 / F5-02 / F7-02 / F6-02 / F2-05 / F4-04: every status those CRs list is in the vocabulary with its intent', () => {
    const wrong = Object.entries(ASKED).filter(([label, tone]) => WC_STATUS_TONE[label] !== tone);
    expect(wrong).toEqual([]);
  });

  it('resolves the labels two CRs asked for differently to one intent each (ST-02)', () => {
    expect(['Qualified', 'Due', 'Attaining competence', 'Captured', 'Sent'].map(wcToneForStatus)).toEqual(['info', 'warning', 'pending', 'info', 'pending']);
  });
  /** 02_SCREEN_CATALOGUE_PM_DESK section 0.8 (6 Oct 2026): every desk label with the intent the catalogue gives it. */
  const DESK: readonly (readonly [string, string])[] = [
    ['In band', 'success'],
    ['Breached', 'error'],
    ['Ramp-up', 'info'],
    ['Off-model (mandate)', 'neutral'],
    ['Unreconciled', 'warning'],
    ['Running', 'pending'],
    ['Paused — market blocked', 'neutral'],
    ['Market blocked', 'neutral'],
    ['Due within 15 days', 'warning'],
    ['Cured', 'success'],
    ['Escalated', 'error'],
    ['Awaiting compliance check', 'pending'],
    ['Awaiting client consent', 'pending'],
    ['Released to order book', 'success'],
    ['Partly released', 'info'],
    ['Awaiting client approval', 'pending'],
    ['Recommendation issued', 'info'],
    ['Checks passed', 'info'],
    ['Stopped at checks', 'error'],
    ['Authorised', 'info'],
    ['In block', 'info'],
    ['With dealer', 'pending'],
    ['Filled', 'info'],
    ['Allocated', 'success'],
    ['Carried forward', 'neutral'],
    ['Executing', 'info'],
    ['Awaiting allocation', 'pending'],
    ['Deviation awaiting sign-off', 'pending'],
    ['Residue break', 'error'],
    ['SAST acknowledgement needed', 'pending'],
    ['Awaiting you', 'pending'],
    ['Referred back', 'warning'],
    ['Pass', 'success'],
    ['Passive breach — corrective', 'warning'],
    ['Advisory — acknowledge', 'warning'],
    ['Roll-up unreconciled', 'warning'],
    ['Below buffer', 'error'],
    ['Capacity flag', 'warning'],
    ['SAST', 'pending'],
    ['Tradability advisory', 'warning'],
    ['Cost not evidenced', 'error'],
    ['No observable price', 'warning'],
    ['Outside band', 'error'],
    ['Blocked — cap', 'error'],
    ['Blocked — buffer', 'error'],
    ['Held — price missing', 'warning'],
    ['Held — holdings stale', 'warning'],
    ['Advisory — not ordered', 'neutral'],
    ['Not accepted', 'warning'],
    // Already in the vocabulary with the same intent.
    ['Draft', 'neutral'], ['Returned', 'warning'], ['Captured', 'info'], ['Partially filled', 'warning'], ['Cancelled', 'neutral'],
    ['Blocked', 'error'], ['Confirmed', 'success'], ['Signed off', 'success'], ['Withdrawn', 'neutral'], ['Clear', 'success'],
    ['Due today', 'warning'], ['Overdue', 'error'],
  ];

  it('PMS desk (catalogue 0.8): every desk status label resolves to its intent', () => {
    const wrong = DESK.filter(([label, tone]) => WC_STATUS_TONE[label] !== tone);
    expect(wrong).toEqual([]);
  });

  it('PMS desk: Lapsed keeps its existing Error intent (clash with the catalogue Neutral logged for 04 section 4.2)', () => {
    expect(wcToneForStatus('Lapsed')).toBe('error');
  });
});
