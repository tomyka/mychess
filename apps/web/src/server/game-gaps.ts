import 'server-only';
// A repertoire's gaps from the session player's own games (R-323). The
// db read is scoped to the account given, which is always the session
// account: Imported games are private (R-283), so no page shows them to a
// coach.
import type { RepertoireGraph } from '@mychess/chess';
import { ownGameGaps } from '@mychess/db';
import type { RepertoireGap } from '../lib/repertoire-gaps';
import { getDb } from './db';

/** The gaps of `graph` from the games of `accountId`, the session account, ranked. */
export async function repertoireGaps(
  accountId: string,
  graph: RepertoireGraph,
): Promise<RepertoireGap[]> {
  const gaps = await ownGameGaps(getDb(), accountId, graph, new Date());
  return gaps.map(({ fromKey, san, games, lastGameId }) => ({
    fromKey,
    san,
    games,
    lastGameId,
  }));
}
