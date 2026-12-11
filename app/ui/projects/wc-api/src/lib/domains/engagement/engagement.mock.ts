import type { MockStore } from '../../mock/mock-store';
import { MockResponse, type MockContext, type MockHandler, type MockRequest } from '../../mock/mock-types';
import { INITIAL_MICROSITES, INITIAL_OPPORTUNITIES } from '../pursuit/pursuit.seed';
import type { MicrositeRecord, OpportunityRecord, SalesStage } from '../pursuit/pursuit.models';
import type {
  AttentionAlert, EngagementEvent, EngagementLevel, LearningLesson, ProspectIntelligence,
  ProspectSection, SellerWorkspace, WorkspaceAction, WorkspaceQuestion,
} from './engagement.models';

export interface EngagementCaller {
  readonly login: string;
  readonly name: string;
  readonly roles: readonly string[];
}

export interface EngagementMockAccess {
  readonly caller: (req: MockRequest) => EngagementCaller | null;
  readonly screenAllowed: (screenIds: readonly string[], roles: readonly string[]) => boolean;
}

interface PursuitState {
  readonly rooms?: readonly MicrositeRecord[];
  readonly opportunities?: readonly OpportunityRecord[];
}

interface LearningState {
  readonly lessons: readonly LearningLesson[];
}

const STAGES: readonly SalesStage[] = ['P0', 'P1', 'P2', 'P3', 'P4', 'P5'];
const SCORE_OVERRIDES: Readonly<Record<string, number>> = {
  'RM-AH-2027': 82,
  'RM-MW-2027': 34,
};
const SECTION_NAMES = ['Executive overview', 'How it works', 'Requirements fit', 'Security & hosting', 'Commercial proposal'];
const DEMO_HISTORY: readonly LearningLesson[] = [
  {
    id: 'LESSON-WIN-01',
    version: 1,
    outcome: 'won',
    accountName: 'Thames Valley Private Bank',
    reason: 'Interactive evaluation',
    lesson: 'A guided sandbox with a named business sponsor moved the evaluation forward before the formal RFP.',
    stage: 'P5',
    competitor: 'Avaloq',
    recordedAt: '2026-12-15T16:00:00Z',
    applied: true,
    destination: 'playbook',
    note: 'Add the guided sandbox checkpoint to the private banking playbook.',
  },
  {
    id: 'LESSON-LOSS-01',
    version: 1,
    outcome: 'lost',
    accountName: 'Northshore Mutual Bank',
    reason: 'Commercial alignment',
    lesson: 'We reached procurement late; an earlier total-cost view would have surfaced the incumbent’s lower migration cost.',
    stage: 'P4',
    competitor: 'Temenos',
    recordedAt: '2026-11-26T12:10:00Z',
    applied: false,
  },
];
const QUESTION_SEEDS: readonly Omit<WorkspaceQuestion, 'opportunityRef' | 'accountName'>[] = [
  {
    id: 'Q-AH-01',
    question: 'Can the family office team see the same suitability trail as the relationship manager?',
    askedBy: 'Harriet Cole',
    askedAt: '2027-01-11T09:18:00Z',
    status: 'open',
  },
  {
    id: 'Q-MW-01',
    question: 'Which Swiss hosting region will hold the mobile mandate data?',
    askedBy: 'Lukas Weber',
    askedAt: '2027-01-10T16:22:00Z',
    status: 'drafted',
  },
];
const ACTION_SEEDS: readonly Omit<WorkspaceAction, 'opportunityRef' | 'accountName'>[] = [
  { id: 'ACT-AH-01', text: 'Send the family onboarding walkthrough', dueDate: '2027-01-11', status: 'overdue' },
  { id: 'ACT-AH-02', text: 'Book a commercial review with the sponsor', dueDate: '2027-01-13', status: 'open' },
  { id: 'ACT-MW-01', text: 'Resolve the room copy check and re-share', dueDate: '2027-01-12', status: 'open' },
  { id: 'ACT-CB-01', text: 'Confirm discovery attendees and success measures', dueDate: '2027-01-14', status: 'open' },
];

class EngagementRefusal extends Error {
  constructor(readonly status: number, readonly code: string, readonly detail: string) {
    super(detail);
  }
}

function refusal(req: MockRequest, error: EngagementRefusal): MockResponse {
  const title = error.status === 401
    ? 'Unauthorized'
    : error.status === 403
      ? 'Forbidden'
      : error.status === 404
        ? 'Not Found'
        : error.status === 412
          ? 'Precondition Failed'
          : 'Validation Failed';
  return new MockResponse(error.status, {
    type: `urn:dealstudio:problem:${error.code.toLowerCase()}`,
    title,
    status: error.status,
    detail: error.detail,
    instance: req.path,
    errors: [{ code: error.code }],
  }, { 'Content-Type': 'application/problem+json' });
}

function scoreFor(room: MicrositeRecord | undefined): number {
  if (!room) return 14;
  const override = SCORE_OVERRIDES[room.id];
  if (override !== undefined) return override;
  const visits = room.guests.reduce((sum, guest) => sum + (guest.lastVisitAt ? 2 : 0), 0);
  return Math.max(12, Math.min(76, 22 + visits * 8));
}

function levelFor(score: number): EngagementLevel {
  return score >= 70 ? 'active' : score >= 35 ? 'warming' : 'quiet';
}

function eventData(room: MicrositeRecord | undefined): EngagementEvent[] {
  if (!room || room.id !== 'RM-AH-2027') return [];
  return [
    { id: 'EV-AH-01', kind: 'section_visit', label: 'Requirements fit', occurredAt: '2027-01-11T09:15:00Z', person: 'Harriet Cole' },
    { id: 'EV-AH-02', kind: 'click', label: 'Opened the UK hosting comparison', occurredAt: '2027-01-11T09:13:00Z', person: 'Harriet Cole' },
    { id: 'EV-AH-03', kind: 'download', label: 'Downloaded the evaluation brief', occurredAt: '2027-01-10T16:42:00Z', person: 'Priyanka Shah' },
    { id: 'EV-AH-04', kind: 'section_visit', label: 'Security & hosting', occurredAt: '2027-01-10T16:38:00Z', person: 'Priyanka Shah' },
    { id: 'EV-AH-05', kind: 'click', label: 'Opened the delivery plan', occurredAt: '2027-01-09T11:10:00Z', person: 'Jonathan Reeve' },
  ];
}

function sectionData(events: readonly EngagementEvent[]): ProspectSection[] {
  return SECTION_NAMES.map((name, index) => {
    const relevant = events.filter((event) => event.kind === 'section_visit' && event.label === name);
    const latest = relevant[0]?.occurredAt ?? events[index % Math.max(1, events.length)]?.occurredAt ?? '2027-01-08T10:00:00Z';
    return { name, visits: relevant.length ? relevant.length + (index === 2 ? 2 : 0) : 0, lastVisitedAt: latest };
  });
}

function activePursuits(store: MockStore): { rooms: MicrositeRecord[]; opportunities: OpportunityRecord[] } {
  const state = store.getDoc<PursuitState>('pursuit.state', () => ({
    rooms: [...INITIAL_MICROSITES],
    opportunities: [...INITIAL_OPPORTUNITIES],
  }));
  return {
    rooms: [...(state.rooms ?? INITIAL_MICROSITES)],
    opportunities: [...(state.opportunities ?? INITIAL_OPPORTUNITIES)],
  };
}

function buildIntelligence(opp: OpportunityRecord, room: MicrositeRecord | undefined): ProspectIntelligence {
  const events = eventData(room);
  const score = scoreFor(room);
  const defaultGuests = room?.guests ?? [];
  return {
    opportunityRef: opp.ref,
    accountName: opp.accountName,
    topic: opp.topic,
    stage: opp.stage,
    ownerName: opp.ownerName,
    businessUnit: opp.businessUnit,
    estRevenue: opp.estRevenue,
    currency: opp.currency,
    score,
    scoreLabel: levelFor(score),
    lastActivityAt: events[0]?.occurredAt ?? room?.updatedAt ?? opp.updatedAt,
    roomId: room?.id,
    roomExpiresAt: room?.expiresAt,
    triggers: opp.accountName.includes('Meridian')
      ? ['Swiss digital access expectations are rising', 'Mobile mandate servicing is in the annual plan']
      : ['UK suitability review changes take effect this quarter', 'Legacy reporting renewal is due before Q3'],
    incumbent: opp.competitor ?? 'Not recorded',
    buyingCommittee: defaultGuests.map((guest) => ({
      name: guest.name,
      role: guest.roleTitle,
      status: guest.status,
      lastVisitAt: guest.lastVisitAt,
    })),
    sections: sectionData(events),
    events,
  };
}

function buildWorkspace(store: MockStore, now: Date): SellerWorkspace {
  const { rooms, opportunities } = activePursuits(store);
  const open = opportunities.filter((opp) => opp.outcome === 'open');
  const questions = QUESTION_SEEDS.flatMap((question) => {
    const opp = open.find((item) => item.roomId === (question.id.startsWith('Q-AH') ? 'RM-AH-2027' : 'RM-MW-2027'));
    return opp ? [{ ...question, opportunityRef: opp.ref, accountName: opp.accountName }] : [];
  });
  const actions = ACTION_SEEDS.flatMap((action) => {
    const roomId = action.id.startsWith('ACT-AH') ? 'RM-AH-2027' : action.id.startsWith('ACT-MW') ? 'RM-MW-2027' : undefined;
    const opp = roomId
      ? open.find((item) => item.roomId === roomId)
      : open.find((item) => item.accountName.includes('Caledonian'));
    return opp ? [{ ...action, opportunityRef: opp.ref, accountName: opp.accountName }] : [];
  });
  const items: SellerWorkspace['items'][number][] = open.map((opp): SellerWorkspace['items'][number] => {
    const roomId = opp.roomId;
    const room = roomId ? rooms.find((item) => item.id === roomId) : undefined;
    const score = scoreFor(room);
    const daysToExpiry = room?.expiresAt
      ? Math.ceil((new Date(room.expiresAt).getTime() - now.getTime()) / 86_400_000)
      : undefined;
    const attention = questions.find((question) => question.opportunityRef === opp.ref && question.status === 'open')
      ? 'A prospect question needs a reply'
      : room?.status === 'in_review'
        ? 'Room approval is holding the next step'
        : daysToExpiry !== undefined && daysToExpiry <= 14
          ? 'Room access expires soon'
          : score < 35 && opp.stage !== 'P0'
            ? 'Engagement has gone quiet'
            : undefined;
    return {
      opportunityRef: opp.ref,
      accountName: opp.accountName,
      topic: opp.topic,
      stage: opp.stage,
      outcome: opp.outcome,
      ownerName: opp.ownerName,
      businessUnit: opp.businessUnit,
      estRevenue: opp.estRevenue,
      currency: opp.currency,
      updatedAt: opp.updatedAt,
      engagementScore: score,
      roomId: room?.id,
      roomStatus: room?.status ?? 'none',
      roomExpiresAt: room?.expiresAt,
      guests: room?.guests.length ?? 0,
      lastEngagedAt: eventData(room)[0]?.occurredAt ?? room?.guests.find((guest) => guest.lastVisitAt)?.lastVisitAt,
      openQuestionCount: questions.filter((question) => question.opportunityRef === opp.ref && question.status === 'open').length,
      nextAction: actions.find((action) => action.opportunityRef === opp.ref && action.status !== 'done')?.text ?? 'Confirm the next client milestone',
      attention,
    };
  });
  return { items, openQuestions: questions.filter((item) => item.status === 'open'), nextActions: actions, attentionCount: items.filter((item) => item.attention).length };
}

function buildAlerts(workspace: SellerWorkspace): AttentionAlert[] {
  return workspace.items.flatMap((item) => item.attention
    ? [{
        id: `AL-${item.opportunityRef}`,
        opportunityRef: item.opportunityRef,
        accountName: item.accountName,
        severity: item.openQuestionCount > 0 || item.roomStatus === 'in_review' ? 'urgent' as const : 'watch' as const,
        message: item.attention,
        stage: item.stage,
      }]
    : []);
}

export function engagementMockHandlersFor(apiBasePath: string, access: EngagementMockAccess, now: () => Date): MockHandler[] {
  const base = `${apiBasePath}/engagement`;
  const call = (req: MockRequest, screens: readonly string[]) => {
    const user = access.caller(req);
    if (!user) throw new EngagementRefusal(401, 'AUTH-INVALID', 'Sign in first.');
    if (!access.screenAllowed(screens, user.roles)) throw new EngagementRefusal(403, 'ACCESS-SCREEN', 'This screen is not part of your role. Ask an administrator if you need it.');
    return user;
  };
  const wrap = (fn: (req: MockRequest, ctx: MockContext) => unknown) => (req: MockRequest, ctx: MockContext) => {
    try {
      const result = fn(req, ctx);
      return result instanceof MockResponse ? result : new MockResponse(200, result);
    } catch (error) {
      if (error instanceof EngagementRefusal) return refusal(req, error);
      throw error;
    }
  };

  return [
    {
      method: 'GET',
      path: `${base}/workspace`,
      operationId: 'getSellerWorkspace',
      handle: wrap((req, ctx) => {
        call(req, ['DS-SEL-02']);
        return buildWorkspace(ctx.store, now());
      }),
    },
    {
      method: 'GET',
      path: `${base}/prospects/:opportunityRef`,
      operationId: 'getProspectIntelligence',
      handle: wrap((req, ctx) => {
        call(req, ['DS-SEL-09']);
        const { rooms, opportunities } = activePursuits(ctx.store);
        const opp = opportunities.find((item) => item.ref === req.params['opportunityRef']);
        if (!opp) throw new EngagementRefusal(404, 'NOT-FOUND', 'We could not find that pursuit.');
        const room = rooms.find((item) => item.id === opp.roomId);
        return buildIntelligence(opp, room);
      }),
    },
    {
      method: 'GET',
      path: `${base}/leadership/pipeline`,
      operationId: 'getLeadershipPipeline',
      handle: wrap((req, ctx) => {
        call(req, ['DS-LDR-01']);
        const workspace = buildWorkspace(ctx.store, now());
        const open = workspace.items.filter((item) => item.outcome === 'open');
        const stages = STAGES.map((stage) => {
          const inStage = open.filter((item) => item.stage === stage);
          return { stage, count: inStage.length, value: inStage.reduce((sum, item) => sum + (item.estRevenue ?? 0), 0) };
        });
        const engagement = (['active', 'warming', 'quiet'] as const).map((label) => ({
          label,
          count: open.filter((item) => levelFor(item.engagementScore) === label).length,
        }));
        const { rooms } = activePursuits(ctx.store);
        const proposals = ctx.store.getDoc<Array<{ id: string; roomId: string; status: string; yearOneTotal: number; discounts?: Array<{ status: string }> }>>('commercial.proposals', () => []);
        const latestByRoom = new Map<string, typeof proposals[number]>();
        for (const p of proposals) {
          if (p.roomId && !latestByRoom.has(p.roomId)) latestByRoom.set(p.roomId, p);
        }
        const reconciliation = open.map((item) => {
          const prop = item.roomId ? latestByRoom.get(item.roomId) : undefined;
          return {
            opportunityRef: item.opportunityRef,
            accountName: item.accountName,
            stage: item.stage,
            ownerName: item.ownerName,
            estRevenue: item.estRevenue,
            currency: item.currency,
            roomId: item.roomId,
            roomStatus: item.roomStatus,
            guests: item.guests,
            engagementScore: item.engagementScore,
            ...(prop ? {
              proposalId: prop.id,
              proposalStatus: prop.status,
              proposalValue: prop.yearOneTotal,
              pendingDiscount: (prop.discounts ?? []).some((d) => d.status === 'pending'),
            } : {}),
          };
        });
        return {
          stages,
          engagement,
          alerts: buildAlerts(workspace),
          totalOpenValue: open.reduce((sum, item) => sum + (item.estRevenue ?? 0), 0),
          activeRooms: rooms.filter((room) => room.status === 'published' && (!room.expiresAt || new Date(room.expiresAt) > now())).length,
          roomsInReview: rooms.filter((room) => room.status === 'in_review').length,
          draftRooms: rooms.filter((room) => room.status === 'draft' || room.status === 'returned').length,
          proposalCount: proposals.length,
          proposalsAwaitingDiscount: proposals.filter((p) => (p.discounts ?? []).some((d) => d.status === 'pending')).length,
          commercialPipelineValue: reconciliation.reduce((sum, r) => sum + (r.proposalValue ?? 0), 0),
          reconciliation,
        };
      }),
    },
    {
      method: 'GET',
      path: `${base}/learning`,
      operationId: 'getWinLossLearning',
      handle: wrap((req, ctx) => {
        call(req, ['DS-LDR-02']);
        const { opportunities } = activePursuits(ctx.store);
        const saved = ctx.store.getDoc<LearningState>('engagement.learning.state', () => ({ lessons: [...DEMO_HISTORY] }));
        const closed = opportunities.filter((opp) => opp.outcome === 'won' || opp.outcome === 'lost');
        const lessons = [...saved.lessons];
        const knownRefs = new Set(lessons.map((lesson) => lesson.accountName));
        for (const opp of closed) {
          if (knownRefs.has(opp.accountName)) continue;
          lessons.push({
            id: `LESSON-${opp.ref}`,
            version: 1,
            outcome: opp.outcome as 'won' | 'lost',
            accountName: opp.accountName,
            reason: opp.closure?.lostReason ?? (opp.outcome === 'won' ? 'Client outcome' : 'Not recorded'),
            lesson: opp.closure?.summary ?? 'Capture the decision drivers while the evaluation is still fresh.',
            stage: opp.stage,
            competitor: opp.closure?.competitor ?? opp.competitor,
            recordedAt: opp.closure?.closedAt ?? opp.updatedAt,
            applied: false,
          });
        }
        const won = lessons.filter((lesson) => lesson.outcome === 'won').length;
        const lost = lessons.filter((lesson) => lesson.outcome === 'lost').length;
        return { summary: { won, lost, winRate: won + lost ? Math.round((won / (won + lost)) * 100) : 0 }, lessons };
      }),
    },
    {
      method: 'POST',
      path: `${base}/learning/:lessonId/actions/record`,
      operationId: 'recordLearningAction',
      handle: wrap((req, ctx) => {
        const user = call(req, ['DS-LDR-02']);
        if (!user.roles.includes('SOP')) throw new EngagementRefusal(403, 'FIELD-READ-ONLY', 'Only Sales Operations can record a learning action.');
        const body = (req.body ?? {}) as { destination?: string; note?: string };
        const destinations = ['template', 'answer-library', 'playbook'];
        if (!body.destination || !destinations.includes(body.destination) || !body.note?.trim() || body.note.trim().length < 4) {
          throw new EngagementRefusal(422, 'VAL-REQUIRED', 'Choose a destination and add a short action note.');
        }
        const state = ctx.store.getDoc<LearningState>('engagement.learning.state', () => ({ lessons: [...DEMO_HISTORY] }));
        const { opportunities } = activePursuits(ctx.store);
        const opportunity = opportunities.find((item) => `LESSON-${item.ref}` === req.params['lessonId'] && (item.outcome === 'won' || item.outcome === 'lost'));
        const lesson = state.lessons.find((item) => item.id === req.params['lessonId']) ?? (opportunity ? {
          id: `LESSON-${opportunity.ref}`,
          version: 1,
          outcome: opportunity.outcome as 'won' | 'lost',
          accountName: opportunity.accountName,
          reason: opportunity.closure?.lostReason ?? (opportunity.outcome === 'won' ? 'Client outcome' : 'Not recorded'),
          lesson: opportunity.closure?.summary ?? 'Capture the decision drivers while the evaluation is still fresh.',
          stage: opportunity.stage,
          competitor: opportunity.closure?.competitor ?? opportunity.competitor,
          recordedAt: opportunity.closure?.closedAt ?? opportunity.updatedAt,
          applied: false,
        } : undefined);
        if (!lesson) throw new EngagementRefusal(404, 'NOT-FOUND', 'We could not find that lesson.');
        const rawIfMatch = req.headers.get('If-Match')?.trim();
        const matchedVersion = rawIfMatch ? Number(rawIfMatch.replace(/^W\//, '').replaceAll('"', '')) : NaN;
        if (!Number.isInteger(matchedVersion) || matchedVersion !== lesson.version) {
          throw new EngagementRefusal(412, 'VERSION-STALE', 'This lesson changed while you were editing. Refresh and try again.');
        }
        const updated = {
          ...lesson,
          version: lesson.version + 1,
          applied: true,
          destination: body.destination as LearningLesson['destination'],
          note: body.note.trim(),
        };
        const hasLesson = state.lessons.some((item) => item.id === lesson.id);
        ctx.store.setDoc('engagement.learning.state', {
          lessons: hasLesson
            ? state.lessons.map((item) => item.id === lesson.id ? updated : item)
            : [...state.lessons, updated],
        });
        return new MockResponse(200, updated, { ETag: `"${updated.version}"` });
      }),
    },
  ];
}
