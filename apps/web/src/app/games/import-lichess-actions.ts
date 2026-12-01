'use server';

import {
  importFromLichess,
  type LichessImportOutcome,
} from '../../server/lichess-games';
import { requireOnboarded } from '../../server/session';

/**
 * Imports the session account's games from its linked Lichess account. It
 * takes no input: the account comes from the session and the Lichess id from
 * the account's own link, never from the request.
 */
export async function importFromLichessAction(): Promise<LichessImportOutcome> {
  const account = await requireOnboarded();
  return importFromLichess(account, new Date());
}
