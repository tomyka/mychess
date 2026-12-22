import 'server-only';
// A repertoire's gaps from the session player's own games (R-323). The
// db reads are scoped to the account given, which is always the session
// account: Imported games are private (R-283), so no page shows them to a
// coach. Kept per repertoire version and games stamp (#521): a render
// reads one cheap stamp and checks the games again only when it moved.
import type { RepertoireGraph } from '@mychess/chess';
import { gapGamesStamp, ownGameGaps } from '@mychess/db';
import { vilniusDay } from '@mychess/domain';
import type { RepertoireGap } from '../lib/repertoire-gaps';
import { getDb } from './db';
import { gapsCache } from './gaps-cache';

/** How many repertoires' gaps the process keeps. */
const CACHED_GAPS = 500;

const cache = gapsCache<readonly RepertoireGap[]>(CACHED_GAPS);

/** The repertoire read, at the version its graph is. */
export interface GapsOf {
  /** The session account. */
  readonly accountId: string;
  readonly repertoireId: string;
  readonly version: number;
  readonly graph: RepertoireGraph;
}

/** The gaps of `graph` from the games of `accountId`, the session account, ranked. */
export async function repertoireGaps({
  accountId,
  repertoireId,
  version,
  graph,
}: GapsOf): Promise<readonly RepertoireGap[]> {
  const db = getDb();
  const now = new Date();
  // The stamp is read before the gaps: a change landing in between is
  // stored under the older stamp, which the next read no longer gives.
  const key = {
    accountId,
    repertoireId,
    version,
    stamp: await gapGamesStamp(db, accountId, graph.side, now),
    day: vilniusDay(now),
  };
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  const gaps = (await ownGameGaps(db, accountId, graph, now)).map(
    ({ fromKey, san, games, lastGameId }) => ({
      fromKey,
      san,
      games,
      lastGameId,
    }),
  );
  cache.set(key, gaps);
  return gaps;
}
