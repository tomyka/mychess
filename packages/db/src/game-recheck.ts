/**
 * Traced games checked again (#499, R-315): traceGames checks a game once,
 * against the repertoires the player trains then. When the cover of a side
 * changes (a repertoire added, edited, assigned or unpaused), its traced
 * games are checked against the new cover from their stored trace, and a
 * first mistake found is applied as traceGames applies it: once per game
 * and move, lapsing what the domain allows. Every statement is scoped to
 * `playerId`, the session account.
 */
import {
  coverFingerprint,
  coverOf,
  firstMistake,
  SIDES,
  type Cover,
  type GameMistake,
  type Side,
  type TracePosition,
  type TrainingRepertoire,
} from '@mychess/chess';
import { and, asc, eq, isNotNull } from 'drizzle-orm';
import { z } from 'zod';
import type { Executor } from './client';
import {
  applyMistake,
  oldestFirst,
  storedGames,
  type Pass,
} from './game-deviations';
import {
  coverFingerprints,
  saveFingerprint,
  storedFingerprints,
} from './game-trace-covers';
import { ownedBy } from './imported-games';
import { gameDeviations, gamePositions, importedGames } from './schema';
import { trainingEntries } from './training/entries';
import { serialiseTraining } from './training/serialise';

const positionRowsSchema = z.array(
  z.object({
    gameId: z.uuid(),
    positionKey: z.string(),
    san: z.string().nullable(),
  }),
);

/** The traces of the player's traced games of `side`, by game, in game order. */
async function tracesOf(
  pass: Pass,
  side: Side,
): Promise<Map<string, TracePosition[]>> {
  const rows = positionRowsSchema.parse(
    await pass.tx
      .select({
        gameId: gamePositions.gameId,
        positionKey: gamePositions.positionKey,
        san: gamePositions.san,
      })
      .from(gamePositions)
      .innerJoin(importedGames, eq(importedGames.id, gamePositions.gameId))
      .where(sideTraced(pass.playerId, side))
      .orderBy(asc(gamePositions.gameId), asc(gamePositions.step)),
  );
  const traces = new Map<string, TracePosition[]>();
  for (const { gameId, positionKey, san } of rows) {
    const trace = traces.get(gameId) ?? [];
    trace.push({ key: positionKey, san });
    traces.set(gameId, trace);
  }
  return traces;
}

const sideTraced = (playerId: string, side: Side) =>
  and(
    ownedBy(playerId),
    eq(importedGames.side, side),
    isNotNull(importedGames.tracedAt),
  );

const deviationRowsSchema = z.array(
  z.object({ gameId: z.uuid(), moveKey: z.string() }),
);

/** The moves the player's traced games of `side` were already recorded deviating from, by game. */
async function recordedOf(
  pass: Pass,
  side: Side,
): Promise<Map<string, Set<string>>> {
  const rows = deviationRowsSchema.parse(
    await pass.tx
      .select({
        gameId: gameDeviations.gameId,
        moveKey: gameDeviations.moveKey,
      })
      .from(gameDeviations)
      .innerJoin(importedGames, eq(importedGames.id, gameDeviations.gameId))
      .where(sideTraced(pass.playerId, side)),
  );
  const recorded = new Map<string, Set<string>>();
  for (const { gameId, moveKey } of rows)
    recorded.set(gameId, (recorded.get(gameId) ?? new Set()).add(moveKey));
  return recorded;
}

/** Each traced game of `side` whose first mistake against `cover` adds a deviation. */
async function newMistakes(
  pass: Pass,
  side: Side,
  cover: Cover,
): Promise<Map<string, GameMistake>> {
  const recorded = await recordedOf(pass, side);
  const found = new Map<string, GameMistake>();
  for (const [gameId, trace] of await tracesOf(pass, side)) {
    const mistake = firstMistake(trace, cover);
    const known = recorded.get(gameId);
    if (mistake !== null && !mistake.expected.every((key) => known?.has(key)))
      found.set(gameId, mistake);
  }
  return found;
}

/** Checks the traced games of `side` against `cover`; returns how many got a new deviation. */
async function recheckSide(
  pass: Pass,
  side: Side,
  cover: Cover,
): Promise<number> {
  if (cover.size === 0) return 0;
  const mistakes = await newMistakes(pass, side, cover);
  const games = await storedGames(pass.tx, pass.playerId, [...mistakes.keys()]);
  for (const { game, at } of oldestFirst(games, pass.now)) {
    const mistake = mistakes.get(game.id);
    if (mistake !== undefined) await applyMistake(pass, game.id, mistake, at);
  }
  return mistakes.size;
}

/** Whether the covers `trained` give are those the player's games were last checked against. */
async function coversStand(
  db: Executor,
  playerId: string,
  trained: readonly TrainingRepertoire[],
): Promise<boolean> {
  const wanted = coverFingerprints(trained);
  const stored = await storedFingerprints(db, playerId);
  return SIDES.every((side) => stored.get(side) === wanted[side]);
}

/**
 * Checks the player's traced games again when the cover of a side changed
 * since they were last checked (#499), and applies the new first mistakes
 * as traceGames does. `trained` is what the caller read the player trains
 * (accountRepertoires' `trained`): when its covers are those last checked
 * against, it reads one row per side and returns 0. Otherwise it works
 * under the player's training lock against the repertoires it reads
 * itself, and saves each side's fingerprint. Idempotent: a mistake is
 * applied once per game and move. Returns how many games got a new
 * deviation.
 */
export async function recheckGames(
  db: Executor,
  playerId: string,
  trained: readonly TrainingRepertoire[],
  now: Date,
): Promise<number> {
  if (await coversStand(db, playerId, trained)) return 0;
  return db.transaction(async (tx) => {
    await serialiseTraining(tx, playerId);
    const entries = await trainingEntries(tx, playerId);
    const repertoires = entries.map((entry) => entry.repertoire);
    const pass: Pass = { tx, playerId, now, repertoires };
    const stored = await storedFingerprints(tx, playerId);
    let changed = 0;
    for (const side of SIDES) {
      const cover = coverOf(repertoires, side);
      const fingerprint = coverFingerprint(cover);
      if (stored.get(side) === fingerprint) continue;
      changed += await recheckSide(pass, side, cover);
      await saveFingerprint(tx, playerId, { side, fingerprint, now });
    }
    return changed;
  });
}
