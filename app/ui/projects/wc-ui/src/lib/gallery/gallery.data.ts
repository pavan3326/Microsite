import { WcOption } from '../core/types';
import { WcActivity } from '../data/timeline.component';
import { WcAlertGrounding } from '../domain/grounding.component';
import { WcQueueItem } from '../domain/queue-row.component';
import { WcDocument } from '../domain/document-list.component';
import { WcFacet } from '../table/table.models';

/**
 * A fixed wall-clock time for gallery samples, independent of the machine zone (the library formats in the
 * zone listed in docs/dev/INDIA_CONFIG_BACKLOG.md; D-003 decides the zone).
 */
export function sampleTime(y: number, m: number, d: number, h: number, min: number): Date {
  return new Date(Date.UTC(y, m, d, h - 1, min));
}

/** Gallery seed: neutral sample data; today 6 Oct 2026; valuations as at 3 Oct 2026. */
export const G_TODAY = sampleTime(2026, 9, 6, 8, 40);
export const G_VALUATION_DATE = sampleTime(2026, 9, 3, 17, 30);

/** One sample client account for the table demos. */
export interface GClient {
  id: string;
  name: string;
  type: 'Individual' | 'Joint' | 'Trust' | 'Company';
  reference: string;
  manager: string;
  stage: string;
  aum: number | null;
  nextReview: string;
  documents: 'Complete' | 'Expiring' | 'Overdue';
  risk: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  holders: number;
  change: number;
}

const NAMES: [string, GClient['type']][] = [
  ['Alder', 'Joint'],
  ['Birch', 'Individual'],
  ['Cedar', 'Joint'],
  ['Delta Family Trust', 'Trust'],
  ['Elm', 'Individual'],
  ['Fir', 'Joint'],
  ['Grove', 'Individual'],
  ['Hazel', 'Joint'],
  ['Iris', 'Individual'],
  ['Juniper', 'Joint'],
  ['Kestrel Holdings Ltd', 'Company'],
  ['Laurel', 'Individual'],
  ['Maple', 'Joint'],
  ['Nimbus', 'Individual'],
  ['Oak', 'Joint'],
  ['Pine', 'Individual'],
  ['Quartz', 'Joint'],
  ['Rowan', 'Individual'],
  ['Spruce', 'Joint'],
  ['Teak', 'Individual'],
  ['Umber', 'Joint'],
  ['Vale', 'Individual'],
  ['Willow', 'Joint'],
  ['Yew', 'Individual'],
];

export const G_STAGES = ['Onboarding', 'Active', 'Review', 'Rebalance', 'Closing'];
const STAGES = ['Active', 'Active', 'Review', 'Active', 'Onboarding', 'Rebalance', 'Active', 'Closing'];
const RISK = ['3 · Conservative', '4 · Moderate', '5 · Moderate', '6 · Growth', '4 · Moderate'];
const DOCS: GClient['documents'][] = ['Complete', 'Complete', 'Expiring', 'Complete', 'Overdue', 'Complete', 'Complete'];
const SEV: GClient['severity'][] = ['high', 'medium', 'low', 'high', 'critical', 'low', 'medium'];

export const G_CLIENTS: GClient[] = NAMES.map(([name, type], i) => ({
  id: `C-${String(1040 + i * 7).padStart(5, '0')}`,
  name: type === 'Trust' || type === 'Company' ? name : `${name} account`,
  type,
  reference: `REF-${String(2200 + i * 13)}`,
  manager: i % 5 === 3 ? 'Sample Manager B' : 'Sample Manager A',
  stage: STAGES[i % STAGES.length],
  aum: i === 5 ? null : Math.round((2_840_500 - i * 71_350 + (i % 3) * 132_000) * 100) / 100 + (i % 4) * 0.35,
  nextReview: `2026-${String(((i * 5) % 12) + 1).padStart(2, '0')}-${String(((i * 7) % 27) + 1).padStart(2, '0')}`,
  documents: DOCS[i % DOCS.length],
  risk: RISK[i % RISK.length],
  severity: SEV[i % SEV.length],
  holders: type === 'Joint' ? 2 : 1,
  change: i % 6 === 2 ? -12_450.5 : 3_120.25 * ((i % 5) + 1),
}));

export const G_FACETS: WcFacet[] = [
  {
    id: 'stage',
    label: 'Stage',
    kind: 'multi',
    quick: true,
    options: G_STAGES.map((s) => ({ value: s, label: s, count: G_CLIENTS.filter((c) => c.stage === s).length })),
  },
  {
    id: 'documents',
    label: 'Documents',
    kind: 'single',
    options: [
      { value: 'Complete', label: 'Complete', count: 16 },
      { value: 'Expiring', label: 'Expiring', count: 4 },
      { value: 'Overdue', label: 'Overdue', count: 4 },
    ],
  },
  { id: 'mine', label: 'My accounts only', kind: 'toggle' },
  { id: 'review', label: 'Next review', kind: 'date-range' },
];

export const G_FUNDS: WcOption<string>[] = [
  { value: 'XS0000000001', label: 'Sample Balanced Fund A', hint: 'ISIN XS0000000001 · Multi-asset' },
  { value: 'XS0000000099', label: 'Sample Restricted Fund', hint: 'On the restricted list', disabled: true },
  { value: 'XS0000000002', label: 'Sample Global Equity Fund', hint: 'ISIN XS0000000002 · Global equity' },
  { value: 'XS0000000003', label: 'Sample Large Cap Fund', hint: 'ISIN XS0000000003 · Large cap' },
  { value: 'XS0000000004', label: 'Sample Flexi Cap Fund', hint: 'ISIN XS0000000004 · Flexi cap' },
  { value: 'XS0000000005', label: 'Sample Hybrid 60/40 Fund', hint: 'ISIN XS0000000005 · Hybrid' },
  { value: 'XS0000000006', label: 'Sample Liquid Fund', hint: 'ISIN XS0000000006 · Money market' },
  { value: 'XS0000000007', label: 'Sample Index Fund', hint: 'ISIN XS0000000007 · Index' },
  { value: 'XS0000000008', label: 'Sample Short Duration Bond Fund', hint: 'ISIN XS0000000008 · Fixed income' },
];

export const G_GROUNDING: WcAlertGrounding = {
  name: 'Review overdue',
  severity: 'high',
  nudgeClass: 'compliance',
  obligation: 'Periodic portfolio review',
  trigger: 'Last review 14 Aug 2025',
  threshold: '12 months',
  raised: '14 Aug 2026',
  stage: 'Escalated',
  due: 'Overdue by 53 days',
  resolves: 'Hold and record the periodic review',
  citation: { label: 'Periodic portfolio review' },
  citationStatus: 'Needs compliance confirmation',
  source: 'Sample alert catalogue',
  actionLabel: 'Schedule review',
};

export const G_QUEUE: WcQueueItem[] = [
  {
    id: 'q1',
    severity: 'critical',
    nudgeClass: 'compliance',
    household: { id: 'C-01082', name: 'Alder account', canOpen: true, route: '/' },
    title: 'KYC documents overdue',
    stage: 'Final',
    due: '2026-09-30',
    actionLabel: 'Request documents',
    grounding: { ...G_GROUNDING, name: 'KYC documents overdue', severity: 'critical', citationStatus: 'Needs compliance confirmation' },
  },
  {
    id: 'q2',
    severity: 'high',
    nudgeClass: 'compliance',
    household: { id: 'C-01040', name: 'Birch account', canOpen: true, route: '/' },
    title: 'Review overdue',
    stage: 'Escalated',
    due: '2026-08-14',
    actionLabel: 'Schedule review',
    grounding: G_GROUNDING,
  },
  {
    id: 'q3',
    severity: 'medium',
    nudgeClass: 'commercial',
    household: { id: 'C-01047', name: 'Cedar account', canOpen: true, route: '/' },
    title: 'Cash above the model allocation',
    stage: 'First',
    due: '2026-10-09',
    actionLabel: 'Open rebalance',
    snoozeCount: 0,
  },
  {
    id: 'q4',
    severity: 'low',
    nudgeClass: 'commercial',
    household: { id: 'C-01096', name: 'Elm account', canOpen: false },
    title: 'Drift from model above threshold',
    stage: 'First',
    due: '2026-10-18',
    actionLabel: 'Open review',
    snoozeCount: 2,
  },
  {
    id: 'q5',
    severity: 'medium',
    nudgeClass: 'compliance',
    household: { id: 'C-01061', name: 'Fir account', canOpen: true, route: '/' },
    title: 'Risk profile expires in 12 days',
    stage: 'First',
    due: '2026-10-18',
    actionLabel: 'Renew risk profile',
    status: 'actioned',
  },
];

export const G_TIMELINE: WcActivity[] = [
  { id: 'a1', type: 'note', title: 'Note added: review preparation', at: sampleTime(2026, 9, 6, 8, 12), author: 'Sample Manager A', body: 'The client asked to move the review forward by a month and to revisit the cash allocation. Agenda: confirm the investment objective, check the drift from the model and agree whether to rebalance before the quarter end.', internal: true },
  { id: 'a2', type: 'email', title: 'Email sent: Your review meeting on 9 Oct 2026', at: sampleTime(2026, 9, 6, 7, 55), author: 'Sample Manager A', attachments: ['Review agenda.pdf'] },
  { id: 'a3', type: 'stage', title: 'Stage changed to Active', at: sampleTime(2026, 9, 5, 16, 4) },
  { id: 'a4', type: 'task', title: 'Task completed: collect updated address proof', at: sampleTime(2026, 9, 5, 11, 20), author: 'Sample Operations' },
  { id: 'a5', type: 'meeting', title: 'Meeting held: Strategy discussion', at: sampleTime(2026, 8, 19, 10, 30), author: 'Sample Manager A', body: 'Agreed to keep the current strategy and review the allocation next quarter.' },
  { id: 'a6', type: 'system', title: 'Valuation refreshed', at: sampleTime(2026, 9, 3, 17, 30) },
];

export const G_DOCUMENTS: WcDocument[] = [
  {
    id: 'd1',
    name: 'Client agreement',
    templateClass: 'Agreement',
    status: 'Signed',
    statusDate: '2026-09-18',
    channel: 'Portal',
    durable: true,
    canResend: true,
    superseded: [{ id: 'd1a', name: 'Client agreement (v1)', templateClass: 'Agreement', status: 'Superseded', statusDate: '2026-09-14' }],
  },
  { id: 'd2', name: 'Fee schedule 2026', templateClass: 'Fee schedule', status: 'Sent for signature', statusDate: '2026-09-03', channel: 'Email', deliveryNote: 'reminder due', durable: true, canResend: true },
  { id: 'd3', name: 'Disclosure document', templateClass: 'Disclosure', status: 'Issued', statusDate: '2026-09-18', channel: 'Portal', durable: true },
  { id: 'd4', name: 'Quarterly report pack', templateClass: 'Report pack', status: 'Delivery failed', statusDate: '2026-09-27', channel: 'Email', deliveryNote: 'No permitted channel' },
  { id: 'd5', name: 'Valuation statement Q3 2026', templateClass: 'Statement', status: 'Generating' },
];

export const G_AUM_CATEGORIES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep'];
export const G_AUM_SERIES = [174.9, 176.2, 173.4, 175.8, 177.1, 178.9, 180.2, 179.3, 182.4].map((v) => v * 1_000_000);
