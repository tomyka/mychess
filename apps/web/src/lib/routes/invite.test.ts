import { describe, expect, it } from 'vitest';
import {
  acceptedInvitePath,
  invitePath,
  inviteTokenOf,
  readLinkedQuery,
} from './invite';

describe('invitePath', () => {
  it('is /invite/ followed by the token', () => {
    expect(invitePath('abc_-1')).toBe('/invite/abc_-1');
  });

  it('encodes the token as one path segment', () => {
    expect(invitePath('a/b?c')).toBe('/invite/a%2Fb%3Fc');
  });
});

describe('acceptedInvitePath (R-234)', () => {
  it('lands on Today with the coach, and the group when there is one', () => {
    expect(acceptedInvitePath('c1', null)).toBe('/?linked=c1');
    expect(acceptedInvitePath('c1', 'g1')).toBe('/?linked=c1&group=g1');
  });

  it('encodes the ids', () => {
    expect(acceptedInvitePath('a&b', 'c d')).toBe('/?linked=a%26b&group=c+d');
  });
});

describe('inviteTokenOf', () => {
  it('gives the token of an invite return path, else null', () => {
    const token = `${'A'.repeat(42)}_`;
    expect(inviteTokenOf(`/invite/${token}`)).toBe(token);
    expect(inviteTokenOf('/settings')).toBeNull();
    expect(inviteTokenOf(null)).toBeNull();
  });

  it('takes only a whole invite path, not one with more after the token', () => {
    expect(inviteTokenOf('/invite/abc/more')).toBeNull();
    expect(inviteTokenOf('/invite/abc?x=1')).toBeNull();
    expect(inviteTokenOf('/x/invite/abc')).toBeNull();
    expect(inviteTokenOf('/invite/')).toBeNull();
  });
});

// Each route that takes a query reads it beside its link builder (#402):
// what the builder writes, the reader reads back; anything else is absent.
describe('query readers (#402)', () => {
  /** A link's query as Next hands it to the page. */
  const queryOf = (link: string): Record<string, string> =>
    Object.fromEntries(new URL(link, 'http://x').searchParams);

  it('reads back who an accepted invite linked with, a single value each', () => {
    expect(readLinkedQuery(queryOf(acceptedInvitePath('c1', 'g1')))).toEqual({
      coachId: 'c1',
      groupId: 'g1',
    });
    expect(readLinkedQuery(queryOf(acceptedInvitePath('c1', null)))).toEqual({
      coachId: 'c1',
      groupId: undefined,
    });
    // A repeated param names no one (the address is not to be trusted).
    expect(readLinkedQuery({ linked: ['c1', 'c2'], group: ['g1'] })).toEqual({
      coachId: undefined,
      groupId: undefined,
    });
    expect(readLinkedQuery({})).toEqual({
      coachId: undefined,
      groupId: undefined,
    });
  });
});
