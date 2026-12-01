'use server';

import { ownGameNames } from '@mychess/domain';
import { addGames, type AddGamesOutcome } from '../../../server/imported-games';
import { lichessUsername } from '../../../server/provider-links';
import { requireOnboarded } from '../../../server/session';

/**
 * Stores the uploaded or pasted games for the session account. The side
 * choice and text are parsed by the use case; the account is never taken
 * from the request.
 */
export async function addGamesAction(input: unknown): Promise<AddGamesOutcome> {
  const account = await requireOnboarded();
  const names = ownGameNames(account, await lichessUsername());
  return addGames(account, input, new Date(), names);
}
