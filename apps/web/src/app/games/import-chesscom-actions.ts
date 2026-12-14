'use server';

import {
  importFromChesscom,
  type ChesscomImportOutcome,
} from '../../server/chesscom-games';
import { requireOnboarded } from '../../server/session';

/**
 * Imports the session account's games from its linked Chess.com account
 * (#436). It takes no input: the account comes from the session and the
 * Chess.com username from the account's own link, never from the request.
 */
export async function importFromChesscomAction(): Promise<ChesscomImportOutcome> {
  const account = await requireOnboarded();
  return importFromChesscom(account, new Date());
}
