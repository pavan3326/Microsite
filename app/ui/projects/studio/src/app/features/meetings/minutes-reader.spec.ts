import { plainMinutes, readMinutes, withoutSpans, type ReaderMember } from '@wc/api/lib/domains/meeting/minutes';

/**
 * The stand-in's minutes reader against the same cases as the service's RulesMinutesReaderTest (app/api), so the two
 * readers stay identical: the owner and date taken out of an action line are removed from its text, and attendees
 * are drafted and matched like owners.
 */
const TEAM: ReaderMember[] = [
  { userId: 1, login: 'asha.rao', name: 'Asha Rao' },
  { userId: 2, login: 'li.wei', name: 'Li Wei' },
  { userId: 3, login: 'daniel.mensah', name: 'Daniel Mensah' },
  { userId: 4, login: 'dan.cole', name: 'Dan Cole' },
];
const read = (text: string) => readMinutes(plainMinutes(text), TEAM, '2026-12-09');

describe('minutes reader: action text without the owner and date', () => {
  it('removes the phrases it took out, and keeps the raw text and the source line', () => {
    const d = read(
      [
        'Actions',
        '- Li Wei to book the pricing review by 12 Dec 2026',
        '- owner: Asha Rao; due: 2026-12-20; update the tracker',
        '- Send the API list (owner: Li Wei, due 18/12/2026)',
        '- @Asha draft section B on 18 Dec.',
        '- Ask @Asha to draft section C',
        '- Dan to call the bank by Friday',
      ].join('\n'),
    );
    expect(d.actions.map((a) => a.text)).toEqual([
      'Book the pricing review',
      'Update the tracker',
      'Send the API list',
      'Draft section B.',
      'Ask @Asha to draft section C',
      'Dan to call the bank by Friday',
    ]);
    expect(d.actions[0]).toMatchObject({ ownerId: 2, ownerRaw: 'Li Wei', dueDate: '2026-12-12', dueRaw: '12 Dec 2026', sourceLine: 2 });
    expect(d.actions[2]).toMatchObject({ ownerId: 2, dueDate: '2026-12-18' });
    expect(d.actions[3]).toMatchObject({ ownerId: 1, dueDate: '2026-12-18' });
    expect(d.actions[4].ownerId).toBe(1);
    expect(d.actions[5].ownerId).toBeNull();
  });

  it("removes a speaker's \"I will\" with the date", () => {
    const d = read('Li Wei: Action: I will send the API list by 16 Dec 2026');
    expect(d.actions[0]).toMatchObject({ text: 'Send the API list', ownerId: 2 });
  });

  it('keeps table actions as written', () => {
    const d = read('| Action | Owner | Due |\n| Li Wei to check the release by 3 Jan | Li Wei | 3 Jan |');
    expect(d.actions[0].text).toBe('Li Wei to check the release by 3 Jan');
  });

  it('never leaves an empty action', () => {
    expect(withoutSpans('Li Wei by 12 Dec', [[0, 16]])).toBe('Li Wei by 12 Dec');
    expect(withoutSpans('send it, due 3 Jan.', [[9, 18]])).toBe('send it.');
    expect(withoutSpans('eMACH demo by 12 Dec', [[11, 20]])).toBe('eMACH demo');
    expect(withoutSpans('as is', [])).toBe('as is');
  });

  it('keeps a date that is part of the task in the text', () => {
    const d = read('Actions\n- Asha Rao to re-run the 30/09/2026 valuation for the bank\n- Li Wei to send the pack 18 Dec');
    expect(d.actions[0]).toMatchObject({ text: 'Re-run the 30/09/2026 valuation for the bank', dueDate: '2026-09-30' });
    expect(d.actions[1].text).toBe('Send the pack');
  });

  it('reads a Present line under Actions as an action', () => {
    const d = read('Actions\n- Present: revised pricing to the CFO by 18 Dec');
    expect(d.actions.length).toBe(1);
    expect(d.attendees).toEqual([]);
  });

  it('turns the sample minutes line into the service example', () => {
    const team = [...TEAM, { userId: 5, login: 'tom.hale', name: 'Tom Hale' }];
    const d = readMinutes(plainMinutes('AP: Tom Hale to book the pricing review by 12 Dec 2026'), team, '2026-12-09');
    expect(d.actions[0]).toMatchObject({ text: 'Book the pricing review', ownerId: 5, dueDate: '2026-12-12', sourceLine: 1 });
  });
});

describe('minutes reader: attendees', () => {
  it('matches an Attendees line to the team and keeps unknown names unmatched', () => {
    const d = read('Attendees: Asha Rao (Functional lead), li wei, Priya Nair - bank CIO; Daniel Mensah and Asha Rao\nSummary\nWe met.');
    expect(d.attendees.map((a) => a.name)).toEqual(['Asha Rao', 'li wei', 'Priya Nair', 'Daniel Mensah']);
    expect(d.attendees.map((a) => a.userId)).toEqual([1, 2, null, 3]);
    expect(d.attendees.every((a) => a.sourceLine === 1)).toBe(true);
    expect(d.summary).toBe('We met.');
  });

  it('keeps a role after a dash with its person', () => {
    const d = read('Attendees: Asha Rao - Head of Sales and Marketing, Li Wei & Daniel Mensah');
    expect(d.attendees.map((a) => a.name)).toEqual(['Asha Rao', 'Li Wei', 'Daniel Mensah']);
  });

  it('reads the list under an attendees heading until a blank line', () => {
    const d = read('Present\n- Asha Rao\n- Dan\n- Li Wei\n\nTalked about the plan.');
    expect(d.attendees.map((a) => a.name)).toEqual(['Asha Rao', 'Dan', 'Li Wei']);
    expect(d.attendees[1].userId).toBeNull();
    expect(d.attendees[2].sourceLine).toBe(4);
    expect(d.summary).toBe('Talked about the plan.');
  });
});

describe('minutes reader: a date written in the minutes', () => {
  // Recorded on 20 Jan 2027, held on 9 December 2026 as the minutes say: "18 Dec" is that December.
  it('anchors a day with no year to the date written in the minutes (RulesMinutesReader.writtenDate)', () => {
    const late = (text: string) => readMinutes(plainMinutes(text), TEAM, '2027-01-20');
    expect(late('Solution review\nDate: 9 December 2026\n\nActions\n- Li Wei to send the diagram, due 18 Dec').actions[0].dueDate).toBe('2026-12-18');
    expect(late('Actions\n- Li Wei to send the diagram, due 18 Dec').actions[0].dueDate).toBe('2027-12-18');
    expect(late('Date: 9 December\nActions\n- Li Wei to send the diagram, due 18 Dec').actions[0].dueDate).toBe('2027-12-18');
  });
});
