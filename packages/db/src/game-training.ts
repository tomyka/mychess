/**
 * The game sync (#498, #499, #502, R-315, R-318): a player's Imported
 * games brought into their training. It traces the games not yet traced
 * (`traceUntraced`) and settles their mistakes against the repertoires
 * the player trains now; when the cover of a side changed since its games
 * were last checked (a repertoire added, edited, assigned or unpaused, by
 * chess `coverFingerprint`), it settles every traced game of that side
 * again, from its stored trace. One transaction under the player's training
 * lock, so a training batch and a sync never grade the same Review at once.
 * Today's page calls it before it reads, and so do an upload and an account
 * import; a read never writes. Every statement is scoped to `playerId`,
 * the session account.
 */
import {
  SIDES,
  type Side,
  type TracePosition,
  type TrainingRepertoire,
} from '@mychess/chess';
import { and, asc, eq, inArray, isNotNull, or, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor, Tx } from './client';
import { settleGames, type Pass, type TracedGame } from './game-deviations';
import {
  coverFingerprints,
  saveFingerprint,
  storedFingerprints,
} from './game-trace-covers';
import { hasUntracedGames, traceUntraced } from './game-traces';
import { ownedBy } from './imported-games';
import { gamePositions, importedGames } from './schema';
import { trainingEntries } from './training/entries';
import { serialiseTraining } from './training/serialise';

/** What a sync did. */
export interface GameSyncResult {
  /** Games traced, each for the first time since it was stored or its side changed. */
  readonly traced: number;
  /** Games whose mistake changed: one recorded, or another counting now (R-318). */
  readonly changed: number;
}

const NOTHING: GameSyncResult = { traced: 0, changed: 0 };

/** The repertoires the player trains, teaching material and paused ones too. */
const trainedRepertoires = async (
  db: Executor,
  playerId: string,
): Promise<TrainingRepertoire[]> =>
  (await trainingEntries(db, playerId)).map((entry) => entry.repertoire);

/** The sides whose cover `repertoires` give is not the one their games were last checked against. */
async function changedSides(
  db: Executor,
  playerId: string,
  repertoires: readonly TrainingRepertoire[],
): Promise<Side[]> {
  const wanted = coverFingerprints(repertoires);
  const stored = await storedFingerprints(db, playerId);
  return SIDES.filter((side) => stored.get(side) !== wanted[side]);
}

/** Whether a sync has work: a game not yet traced, or a side's cover changed. */
async function hasWork(db: Executor, playerId: string): Promise<boolean> {
  if (await hasUntracedGames(db, playerId)) return true;
  const repertoires = await trainedRepertoires(db, playerId);
  return (await changedSides(db, playerId, repertoires)).length > 0;
}

/** The player's traced games of the `sides`, and those of `ids`. */
function toSettle(
  playerId: string,
  sides: readonly Side[],
  ids: readonly string[],
): SQL | undefined {
  const which = [
    ...(sides.length > 0 ? [inArray(importedGames.side, [...sides])] : []),
    ...(ids.length > 0 ? [inArray(importedGames.id, [...ids])] : []),
  ];
  return and(
    ownedBy(playerId),
    isNotNull(importedGames.tracedAt),
    or(...which),
  );
}

const gameRowsSchema = z.array(
  z.object({ id: z.uuid(), side: z.enum(SIDES), playedAt: z.date() }),
);

const positionRowsSchema = z.array(
  z.object({
    gameId: z.uuid(),
    positionKey: z.string(),
    san: z.string().nullable(),
  }),
);

/**
 * The traces of the games `where` names (a condition on imported_games,
 * scoped by the caller to the player), by game, in game order.
 */
export async function tracesOf(
  db: Executor,
  where: SQL | undefined,
): Promise<Map<string, TracePosition[]>> {
  const rows = positionRowsSchema.parse(
    await db
      .select({
        gameId: gamePositions.gameId,
        positionKey: gamePositions.positionKey,
        san: gamePositions.san,
      })
      .from(gamePositions)
      .innerJoin(importedGames, eq(importedGames.id, gamePositions.gameId))
      .where(where)
      .orderBy(asc(gamePositions.gameId), asc(gamePositions.step)),
  );
  const traces = new Map<string, TracePosition[]>();
  for (const { gameId, positionKey, san } of rows)
    traces.set(gameId, [
      ...(traces.get(gameId) ?? []),
      { key: positionKey, san },
    ]);
  return traces;
}

/**
 * The traced games of the `sides` and of `ids`, with their traces, the
 * oldest game time first (then by id): the order their mistakes are
 * applied in, so a batch's lapses do not depend on how it was stored.
 */
async function tracedGames(
  tx: Tx,
  playerId: string,
  { sides, ids }: { sides: readonly Side[]; ids: readonly string[] },
): Promise<TracedGame[]> {
  if (sides.length === 0 && ids.length === 0) return [];
  const where = toSettle(playerId, sides, ids);
  const games = gameRowsSchema.parse(
    await tx
      .select({
        id: importedGames.id,
        side: importedGames.side,
        playedAt: importedGames.playedAt,
      })
      .from(importedGames)
      .where(where)
      .orderBy(asc(importedGames.playedAt), asc(importedGames.id)),
  );
  const traces = await tracesOf(tx, where);
  return games.map((game) => ({ ...game, trace: traces.get(game.id) ?? [] }));
}

/** Records that the games of each of `sides` were checked against its cover now. */
async function saveCovers(pass: Pass, sides: readonly Side[]): Promise<void> {
  const fingerprints = coverFingerprints(pass.repertoires);
  for (const side of sides)
    await saveFingerprint(pass.tx, pass.playerId, {
      side,
      fingerprint: fingerprints[side],
      now: pass.now,
    });
}

/**
 * Brings the player's games into their training at `now`: traces a batch
 * of the games not yet traced and settles their mistakes, and settles
 * again every traced game of a side whose cover changed (R-315, R-318).
 * Most calls find nothing to do and take no lock: one read of the games
 * not yet traced, one of the repertoires, one of the stored covers.
 * Idempotent: a game is traced once per side, and a mistake is recorded
 * and lapsed once per game and move.
 */
export async function syncGameTraining(
  db: Executor,
  playerId: string,
  now: Date,
): Promise<GameSyncResult> {
  if (!(await hasWork(db, playerId))) return NOTHING;
  return db.transaction(async (tx) => {
    await serialiseTraining(tx, playerId);
    const repertoires = await trainedRepertoires(tx, playerId);
    const pass: Pass = { tx, playerId, now, repertoires };
    const ids = await traceUntraced(tx, playerId, now);
    const sides = await changedSides(tx, playerId, repertoires);
    const games = await tracedGames(tx, playerId, { sides, ids });
    const changed = await settleGames(pass, games);
    await saveCovers(pass, sides);
    return { traced: ids.length, changed };
  });
}
