/** Invite links and where accepting one lands (R-234). */
import { ROUTES } from './paths';
import { single, type SearchParams } from './shared';

/** An invite link's page; the token is one path segment. */
export const invitePath = (token: string): string =>
  `/invite/${encodeURIComponent(token)}`;

/**
 * The names of the params accepting an invite lands on Today with (R-234):
 * the coach's id and, for a group invite, the group's. Today reads them
 * and the notice takes them out of the address once shown.
 */
export const LINKED_PARAMS = { coach: 'linked', group: 'group' } as const;

/**
 * Today after accepting an invite, with whom (R-234): the coach and, for a
 * group invite, the group, by id. Today names them only for a coach the
 * session account is linked to, never from the URL.
 */
export const acceptedInvitePath = (
  coachId: string,
  groupId: string | null,
): string => {
  const query = new URLSearchParams({ [LINKED_PARAMS.coach]: coachId });
  if (groupId !== null) query.set(LINKED_PARAMS.group, groupId);
  return `${ROUTES.home}?${query.toString()}`;
};

/** What Today reads of acceptedInvitePath's query: untrusted ids. */
export interface LinkedQuery {
  readonly coachId: string | undefined;
  readonly groupId: string | undefined;
}

/**
 * Today's query after accepting an invite: each id given once, or absent.
 * A repeated one is absent, so the address cannot pick among them; Today
 * still names a coach only from the player's own links.
 */
export const readLinkedQuery = (params: SearchParams): LinkedQuery => ({
  coachId: single.parse(params[LINKED_PARAMS.coach]),
  groupId: single.parse(params[LINKED_PARAMS.group]),
});

/**
 * The invite token of a return path to an invite, or null. The raw segment:
 * the caller parses it with `inviteTokenSchema`.
 */
export const inviteTokenOf = (path: string | null): string | null => {
  const match = /^\/invite\/([^/?#]+)$/u.exec(path ?? '');
  return match?.[1] ?? null;
};
