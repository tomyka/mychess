import { grade, startReview, type ReviewState } from '@mychess/chess';
import type { GameToStore } from '@mychess/domain';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { gamePriority } from '../src/game-priority';
import { syncGameTraining } from '../src/game-training';
import { addImportedGames } from '../src/imported-games';
import { deleteRepertoire } from '../src/repertoires/delete';
import { deleteAccount, useTestDatabase } from '../src/testing';
import { reviewsOf } from '../src/training/reviews';
import { openTransaction, seedPlayer } from './support/coaching';
import { graphOf, newRepertoire } from './support/repertoires';
import { keysOf, writeReview } from './support/training';

const { db, client } = useTestDatabase();

const NOW = new Date('2026-12-14T12:00:00Z');
const LATER = new Date('2026-12-15T12:00:00Z');
const DAY_MS = 86_400_000;
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY_MS);
const GAME_TIME = new Date('2026-12-10T10:00:00Z');

const QUEENS = graphOf('1. d4 d5 2. Bf4 Nf6 3. e3 *');
const [, BF4 = ''] = keysOf(QUEENS);
/** Another White repertoire: 2. c4 where Queens plays 2. Bf4. */
const GAMBIT = graphOf('1. d4 d5 2. c4 *');
/** A White repertoire of 1. e4: the game's 1. d4 is a mistake against it. */
const KINGS = graphOf('1. e4 e5 *');
const [E4 = ''] = keysOf(KINGS);

/** A game White ('p') played on 10 December 2026: 2. c4 where Queens plays 2. Bf4. */
function mistakeGame(n: number): GameToStore {
  const moves = '1. d4 d5 2. c4 e6 3. Nc3';
  const black = `Opp ${String(n)}`;
  const pgn = [
    '[White "P"]',
    `[Black "${black}"]`,
    '[UTCDate "2026.12.10"]',
    '[UTCTime "10:00:00"]',
    '',
    `${moves} *`,
  ].join('\n');
  return {
    game: n,
    players: { white: 'P', black },
    value: {
      source: 'pgn',
      sourceGameId: null,
      pgn,
      white: 'P',
      black,
      result: '*',
      playedOn: '2026-12-10',
      event: 'Club',
      eco: null,
      opening: null,
      side: 'white',
      played: 'otb',
      timeControl: null,
    },
    fingerprint: `fp-${String(n)}`,
  };
}

const deviationRows = z.array(
  z.object({
    move_key: z.string(),
    played_san: z.string(),
    lapsed: z.boolean(),
    current: z.boolean(),
  }),
);
const deviations = async () =>
  deviationRows.parse(
    (
      await client.query(
        'select move_key, played_san, lapsed, current from game_deviations order by game_id, move_key',
      )
    ).rows,
  );
const coverRows = z.array(z.object({ side: z.string(), updated_at: z.date() }));
const covers = async () =>
  coverRows.parse(
    (
      await client.query(
        'select side, updated_at from game_trace_covers order by side',
      )
    ).rows,
  );

const reviewOf = async (key: string): Promise<ReviewState | undefined> =>
  (await reviewsOf(db, 'p')).get(key)?.review;

const sync = (now: Date) => syncGameTraining(db, 'p', now);

const white = (name: string, graph = QUEENS, now = daysAgo(60)) =>
  newRepertoire(db, { ownerId: 'p', side: 'white', name, graph, now });

/** A learned Review of `key`, last answered 30 days ago. */
async function learn(key: string): Promise<ReviewState> {
  const learned = startReview(key, daysAgo(30));
  await writeReview(db, 'p', learned, { learnedAt: daysAgo(30) });
  return learned;
}

describe('syncGameTraining: repertoire changes (#499, R-318)', () => {
  beforeEach(async () => {
    await seedPlayer(db, 'p', 'p@example.lt');
  });

  it('checks a game traced before a repertoire covered it, once', async () => {
    const learned = await learn(BF4);
    await addImportedGames(db, 'p', [mistakeGame(1)], NOW);
    expect(await sync(NOW)).toEqual({ traced: 1, changed: 0 });
    expect(await deviations()).toEqual([]);
    await white('Mano');
    expect(await sync(NOW)).toEqual({ traced: 0, changed: 1 });
    expect(await reviewOf(BF4)).toEqual(grade(learned, 'lapse', GAME_TIME));
    expect(await deviations()).toEqual([
      { move_key: BF4, played_san: 'c4', lapsed: true, current: true },
    ]);
    expect(await sync(LATER)).toEqual({ traced: 0, changed: 0 });
    expect((await reviewOf(BF4))?.lapses).toEqual([GAME_TIME]);
    expect(await deviations()).toHaveLength(1);
  });

  it('applies nothing twice over games traced before the covers were stored', async () => {
    const learned = await learn(BF4);
    await white('Mano');
    await addImportedGames(db, 'p', [mistakeGame(1)], NOW);
    expect(await sync(NOW)).toEqual({ traced: 1, changed: 1 });
    expect(await covers()).toEqual([
      { side: 'black', updated_at: NOW },
      { side: 'white', updated_at: NOW },
    ]);
    await client.query('delete from game_trace_covers');
    expect(await sync(LATER)).toEqual({ traced: 0, changed: 0 });
    expect(await reviewOf(BF4)).toEqual(grade(learned, 'lapse', GAME_TIME));
    expect(await deviations()).toHaveLength(1);
  });

  it('reads nothing more and takes no lock while the cover stands', async () => {
    await white('Mano');
    expect(await sync(NOW)).toEqual({ traced: 0, changed: 0 });
    const holder = await openTransaction(client, [
      "select pg_advisory_xact_lock(hashtext('training:p'))",
    ]);
    try {
      expect(await sync(LATER)).toEqual({ traced: 0, changed: 0 });
    } finally {
      await holder.finish();
    }
    expect((await covers()).map((row) => row.updated_at)).toEqual([NOW, NOW]);
  });

  it('checks again the games traced against a cover since replaced', async () => {
    await white('Mano');
    await sync(NOW);
    // Queens and the gambit: 2. c4 is a repertoire move, so no mistake.
    const gambitId = await white('Gambitas', GAMBIT, NOW);
    await addImportedGames(db, 'p', [mistakeGame(1)], NOW);
    expect(await sync(NOW)).toEqual({ traced: 1, changed: 0 });
    expect(await deviations()).toEqual([]);
    // Back to Queens alone, the cover last checked: the game is checked again.
    expect((await deleteRepertoire(db, gambitId, 'p', NOW)).ok).toBe(true);
    expect(await sync(LATER)).toEqual({ traced: 0, changed: 1 });
    expect(await deviations()).toEqual([
      { move_key: BF4, played_san: 'c4', lapsed: false, current: true },
    ]);
  });

  it('makes an earlier mistake the game one, keeping the lapse applied (R-318)', async () => {
    const bf4 = await learn(BF4);
    const e4 = await learn(E4);
    const queensId = await white('Mano');
    await addImportedGames(db, 'p', [mistakeGame(1)], NOW);
    await sync(NOW);
    // Queens gives way to 1. e4: the game's 1. d4 is its mistake now.
    expect((await deleteRepertoire(db, queensId, 'p', NOW)).ok).toBe(true);
    await white('Karaliaus', KINGS, NOW);
    expect(await sync(NOW)).toEqual({ traced: 0, changed: 1 });
    expect(await deviations()).toEqual(
      [
        { move_key: BF4, played_san: 'c4', lapsed: true, current: false },
        { move_key: E4, played_san: 'd4', lapsed: true, current: true },
      ].sort((a, b) => (a.move_key < b.move_key ? -1 : 1)),
    );
    expect(await reviewOf(BF4)).toEqual(grade(bf4, 'lapse', GAME_TIME));
    expect(await reviewOf(E4)).toEqual(grade(e4, 'lapse', GAME_TIME));
    const priority = await gamePriority(db, 'p', [BF4, E4], NOW);
    expect([...priority.mistakes.keys()]).toEqual([E4]);
  });

  it('counts the later mistake again, lapsing nothing twice, when the earlier one goes', async () => {
    await learn(BF4);
    await learn(E4);
    const queensId = await white('Mano');
    await addImportedGames(db, 'p', [mistakeGame(1)], NOW);
    await sync(NOW);
    expect((await deleteRepertoire(db, queensId, 'p', NOW)).ok).toBe(true);
    const kingsId = await white('Karaliaus', KINGS, NOW);
    await sync(NOW);
    expect((await deleteRepertoire(db, kingsId, 'p', LATER)).ok).toBe(true);
    await white('Mano', QUEENS, LATER);
    expect(await sync(LATER)).toEqual({ traced: 0, changed: 1 });
    expect((await reviewOf(BF4))?.lapses).toEqual([GAME_TIME]);
    expect((await reviewOf(E4))?.lapses).toEqual([GAME_TIME]);
    const priority = await gamePriority(db, 'p', [BF4, E4], LATER);
    expect([...priority.mistakes.keys()]).toEqual([BF4]);
  });

  it('goes with the account', async () => {
    await white('Mano');
    await sync(NOW);
    expect(await covers()).toHaveLength(2);
    await deleteAccount(db, 'p', NOW);
    expect(await covers()).toEqual([]);
  });
});
