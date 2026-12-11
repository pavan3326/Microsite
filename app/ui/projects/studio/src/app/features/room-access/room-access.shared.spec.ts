import type { RoomGuest } from '@wc/api/lib/domains/room/room.models';
import { addDays, guestTone, orderGuests } from './room-access.shared';

const guest = (name: string, status: RoomGuest['status'], endingSoon = false): RoomGuest => ({
  id: name.length,
  name,
  email: `${name.toLowerCase()}@bank.example`,
  role: 'PBE',
  roleTitle: 'Business evaluator',
  status,
  linkExpiresOn: '2027-01-29',
  endingSoon,
  invitedBy: 'Sam Okafor',
  invitedAt: '2027-01-04T10:00:00Z',
  version: 1,
});

describe('buying-team access helpers', () => {
  it('lists links needing a look first: ending soon, ended, invited, active, then removed', () => {
    const rows = [guest('Zoe', 'removed'), guest('Ann', 'active'), guest('Bea', 'invited'), guest('Cal', 'expired'), guest('Dan', 'active', true)];
    expect(orderGuests(rows).map((g) => g.name)).toEqual(['Dan', 'Cal', 'Bea', 'Ann', 'Zoe']);
  });

  it('keeps an ended link neutral, not an error', () => {
    expect(guestTone({ status: 'active' })).toBe('success');
    expect(guestTone({ status: 'invited' })).toBe('pending');
    expect(guestTone({ status: 'expired' })).toBe('neutral');
    expect(guestTone({ status: 'removed' })).toBe('locked');
  });

  it('adds whole days across a month end', () => {
    expect(addDays('2027-01-25', 14)).toBe('2027-02-08');
  });
});
