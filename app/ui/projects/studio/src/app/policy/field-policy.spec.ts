import { TestBed } from '@angular/core/testing';
import {
  WC_APP_CAPABILITIES,
  WcFieldPolicyScope,
  WcSessionService,
  applyFieldModes,
  editableFields,
  modesFromAccess,
  pickEditable,
  provideWcFieldPolicy,
  resolveFieldMode,
  visibleColumns,
} from '@wc/core';
import { DS_CAPABILITIES } from '../core/capabilities';
import { DS_BID_01_POLICY } from './DS-BID-01.policy';
import { DS_BID_04_POLICY } from './DS-BID-04.policy';
import { DS_BID_07_POLICY } from './DS-BID-07.policy';
import { DS_FIELD_POLICIES } from './field-policies.generated';

const line = DS_BID_04_POLICY;

describe('field policy: the same field resolves differently per persona', () => {
  it('answer: edit for the owning functional lead, read for a lead who does not own it and for the reviewer, hidden for the seller', () => {
    expect(resolveFieldMode(line, 'answer', { personas: ['FNL'], isOwner: true })).toBe('edit');
    expect(resolveFieldMode(line, 'answer', { personas: ['FNL'], isOwner: false })).toBe('read');
    expect(resolveFieldMode(line, 'answer', { personas: ['PRV'] })).toBe('read');
    expect(resolveFieldMode(line, 'answer', { personas: ['SEL'] })).toBe('hidden');
  });

  it('costDays (the policy row "Days"): edit for the owner, edit for commercial only while the line waits on them, read for the bid manager, hidden for leadership', () => {
    expect(resolveFieldMode(line, 'costDays', { personas: ['TEC'], isOwner: true })).toBe('edit');
    expect(resolveFieldMode(line, 'costDays', { personas: ['COM'], isHolder: true })).toBe('edit');
    expect(resolveFieldMode(line, 'costDays', { personas: ['COM'], isHolder: false })).toBe('read');
    expect(resolveFieldMode(line, 'costDays', { personas: ['BID'] })).toBe('read');
    expect(resolveFieldMode(line, 'costDays', { personas: ['BUH'] })).toBe('hidden');
  });

  it('return note: only the reviewer holding the sign-off writes it', () => {
    expect(resolveFieldMode(line, 'returnNote', { personas: ['PRV'], isHolder: true })).toBe('edit');
    expect(resolveFieldMode(line, 'returnNote', { personas: ['PRV'], isHolder: false })).toBe('read');
    expect(resolveFieldMode(line, 'returnNote', { personas: ['FAP'] })).toBe('hidden');
  });

  it('assignment and due date: the bid manager only', () => {
    expect(resolveFieldMode(line, 'owner', { personas: ['BID'] })).toBe('edit');
    expect(resolveFieldMode(line, 'owner', { personas: ['FNL'], isOwner: true })).toBe('read');
    expect(resolveFieldMode(DS_BID_01_POLICY, 'dueAt', { personas: ['BID'] })).toBe('edit');
    expect(resolveFieldMode(DS_BID_01_POLICY, 'dueAt', { personas: ['SEL'] })).toBe('read');
  });

  it('margin view: commercial only, so leadership and the bid manager never see the column', () => {
    const cols = [{ id: 'totals', f: 'daysAndMoneyByFit' }, { id: 'margin', f: 'marginView' }, { id: 'ref', f: null }];
    const ids = (personas: string[]) => visibleColumns(DS_BID_07_POLICY, { personas }, cols, (c) => c.f).map((c) => c.id);
    expect(ids(['COM'])).toEqual(['totals', 'margin', 'ref']);
    expect(ids(['BID'])).toEqual(['totals', 'ref']);
    expect(ids(['BUH'])).toEqual(['ref']);
  });

  it('fails closed: an unknown field or an unlisted persona is hidden; several personas take the most open mode', () => {
    expect(resolveFieldMode(line, 'noSuchField', { personas: ['BID'] })).toBe('hidden');
    expect(resolveFieldMode(line, 'answer', { personas: [] })).toBe('hidden');
    expect(resolveFieldMode(line, 'answer', { personas: ['SEL', 'PRV'] })).toBe('read');
  });

  it('accepts only what the person may change', () => {
    const owner = { personas: ['FNL'], isOwner: true };
    expect(pickEditable(line, owner, { answer: 'x', fit: 'Standard' }).rejected).toEqual([]);
    const reviewer = { personas: ['PRV'], isHolder: true };
    const r = pickEditable(line, reviewer, { answer: 'x', fit: 'Standard' });
    expect(r.rejected).toEqual(['answer', 'fit']);
    expect(r.accepted).toEqual({});
    expect(editableFields(line, reviewer)).toEqual(['returnNote']);
  });

  it('disables every control the person may not edit', () => {
    const calls: string[] = [];
    const control = (name: string, enabled: boolean) => ({ enabled, enable: () => calls.push(`enable ${name}`), disable: () => calls.push(`disable ${name}`) });
    const controls: Record<string, ReturnType<typeof control>> = { answer: control('answer', true), fit: control('fit', false), days: control('days', true) };
    applyFieldModes({ answer: 'read', fit: 'edit', days: 'edit' }, (f) => controls[f]);
    expect(calls).toEqual(['disable answer', 'enable fit']);
  });

  it('generates one policy file per screen with field rules, every field resolvable', () => {
    expect(Object.keys(DS_FIELD_POLICIES)).toEqual(expect.arrayContaining([
      'DS-BID-01', 'DS-BID-02', 'DS-BID-03', 'DS-BID-04', 'DS-BID-07', 'DS-BID-11',
      'DS-MTG-01', 'DS-MTG-02', 'DS-MTG-03',
      'DS-STU-01', 'DS-STU-02', 'DS-STU-03', 'DS-SEL-01', 'DS-SEL-04', 'DS-SEL-05', 'DS-SEL-06',
      'DS-SEL-02', 'DS-SEL-09', 'DS-LDR-01', 'DS-LDR-02',
      'DS-DSK-02', 'DS-DSK-03', 'DS-DSK-04', 'DS-SEL-07', 'DS-SBX-02', 'DS-SBX-03',
    ]));
    for (const p of Object.values(DS_FIELD_POLICIES)) for (const f of p.fields) expect(f.field).toMatch(/^[a-z][A-Za-z0-9]*$/);
  });
});

describe('field policy keys match the API', () => {
  it('names DS-BID-04 fields exactly as the line resource does, one entry per key ("Days" covers two)', () => {
    expect(line.fields.map((f) => f.field)).toEqual([
      'section', 'priority', 'requirement', 'answer', 'fit', 'bankCode', 'score', 'downgradeReason', 'source', 'band', 'origin',
      'costDays', 'costNote', 'cost', 'promise', 'partnerCost', 'flags', 'claim', 'returnNote', 'holder', 'since', 'owner',
    ]);
    expect(line.fields.filter((f) => f.label === 'Days').map((f) => f.field)).toEqual(['costDays', 'costNote']);
  });

  it('the access map on a record decides: unlisted fields are hidden', () => {
    const modes = modesFromAccess(line, { answer: 'edit', fit: 'read' });
    expect(modes['answer']).toBe('edit');
    expect(modes['fit']).toBe('read');
    expect(modes['costDays']).toBe('hidden');
  });
});

describe('field policy scope: reads the persona from the session', () => {
  function scopeFor(capabilities: string[]): WcFieldPolicyScope {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: WC_APP_CAPABILITIES, useValue: DS_CAPABILITIES }, ...provideWcFieldPolicy(line)] });
    TestBed.inject(WcSessionService).set({
      user: { id: 'u', name: 'U', firstName: 'U', initials: 'U', officeId: 'o', officeName: 'o' },
      roles: ['r'],
      activeRole: 'r',
      capabilities,
      businessDate: '2027-01-11',
      valuationAsAt: '2027-01-11',
      adviserScope: [],
    });
    return TestBed.inject(WcFieldPolicyScope);
  }

  it('resolves the same field three ways for three personas', () => {
    const fnl = scopeFor(['persona.FNL']);
    fnl.setRecord({ isOwner: true });
    expect(fnl.mode('answer')).toBe('edit');
    expect(scopeFor(['persona.BID']).mode('answer')).toBe('read');
    expect(scopeFor(['persona.SEL']).mode('answer')).toBe('hidden');
  });
});

describe('field policy scope: the server access map wins over the rules', () => {
  it('uses the record access map while one is set, and the rules again once it is cleared', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: WC_APP_CAPABILITIES, useValue: DS_CAPABILITIES }, ...provideWcFieldPolicy(line)] });
    TestBed.inject(WcSessionService).set({
      user: { id: 'u', name: 'U', firstName: 'U', initials: 'U', officeId: 'o', officeName: 'o' },
      roles: ['r'],
      activeRole: 'r',
      capabilities: ['persona.FNL'],
      businessDate: '2027-01-11',
      valuationAsAt: '2027-01-11',
      adviserScope: [],
    });
    const scope = TestBed.inject(WcFieldPolicyScope);
    expect(scope.mode('answer')).toBe('read');
    scope.setAccess({ answer: 'edit' });
    expect(scope.mode('answer')).toBe('edit');
    expect(scope.mode('fit')).toBe('hidden');
    scope.setAccess(null);
    expect(scope.mode('fit')).toBe('read');
  });
});
