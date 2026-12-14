import {
  grade,
  startReview,
  type ReviewState,
  type TrainingRepertoire,
} from '@mychess/chess';
import type { GameToStore } from '@mychess/domain';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { traceGames } from '../src/game-deviations';
import { recheckGames } from '../src/game-recheck';
import { addImportedGames } from '../src/imported-games';
import { deleteRepertoire } from '../src/repertoires/delete';
import { deleteAccount, useTestDatabase } from '../src/testing';
import { trainingEntries } from '../src/training/entries';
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
  }),
);
const deviations = async () =>
  deviationRows.parse(
    (
      await client.query(
        'select move_key, played_san, lapsed from game_deviations order by game_id, move_key',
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

/** What the player trains now, as Today hands it to recheckGames. */
const trained = async (): Promise<TrainingRepertoire[]> =>
  (await trainingEntries(db, 'p')).map((entry) => entry.repertoire);

const queens = (now = daysAgo(60)) =>
  newRepertoire(db, {
    ownerId: 'p',
    side: 'white',
    name: 'Mano',
    graph: QUEENS,
    now,
  });

/** A learned Review of 2. Bf4, last answered 30 days ago. */
async function learnBf4(): Promise<ReviewState> {
  const learned = startReview(BF4, daysAgo(30));
  await writeReview(db, 'p', learned, { learnedAt: daysAgo(30) });
  return learned;
}

describe('recheckGames (#499)', () => {
  beforeEach(async () => {
    await seedPlayer(db, 'p', 'p@example.lt');
  });

  it('checks a game traced before a repertoire covered it, once', async () => {
    const learned = await learnBf4();
    await addImportedGames(db, 'p', [mistakeGame(1)], NOW);
    await traceGames(db, 'p', NOW);
    expect(await deviations()).toEqual([]);
    await queens();
    expect(await recheckGames(db, 'p', await trained(), NOW)).toBe(1);
    expect(await reviewOf(BF4)).toEqual(grade(learned, 'lapse', GAME_TIME));
    expect(await deviations()).toEqual([
      { move_key: BF4, played_san: 'c4', lapsed: true },
    ]);
    expect(await recheckGames(db, 'p', await trained(), LATER)).toBe(0);
    expect((await reviewOf(BF4))?.lapses).toEqual([GAME_TIME]);
    expect(await deviations()).toHaveLength(1);
  });

  it('checks against the repertoires it reads, not those it was handed', async () => {
    await addImportedGames(db, 'p', [mistakeGame(1)], NOW);
    await traceGames(db, 'p', NOW);
    await queens();
    expect(await recheckGames(db, 'p', [], NOW)).toBe(1);
    expect(await deviations()).toEqual([
      { move_key: BF4, played_san: 'c4', lapsed: false },
    ]);
  });

  it('applies nothing twice on its first run over games traced already', async () => {
    const learned = await learnBf4();
    await queens();
    await addImportedGames(db, 'p', [mistakeGame(1)], NOW);
    await traceGames(db, 'p', NOW);
    expect(await recheckGames(db, 'p', await trained(), NOW)).toBe(0);
    expect(await reviewOf(BF4)).toEqual(grade(learned, 'lapse', GAME_TIME));
    expect(await deviations()).toHaveLength(1);
    expect(await covers()).toEqual([
      { side: 'black', updated_at: NOW },
      { side: 'white', updated_at: NOW },
    ]);
  });

  it('reads nothing more and takes no lock while the cover stands', async () => {
    await queens();
    expect(await recheckGames(db, 'p', await trained(), NOW)).toBe(0);
    const holder = await openTransaction(client, [
      "select pg_advisory_xact_lock(hashtext('training:p'))",
    ]);
    try {
      expect(await recheckGames(db, 'p', await trained(), LATER)).toBe(0);
    } finally {
      await holder.finish();
    }
    expect((await covers()).map((row) => row.updated_at)).toEqual([NOW, NOW]);
  });

  it('checks again the games traced against a cover since replaced', async () => {
    await queens();
    expect(await recheckGames(db, 'p', await trained(), NOW)).toBe(0);
    // Queens and the gambit: 2. c4 is a repertoire move, so no mistake.
    const gambitId = await newRepertoire(db, {
      ownerId: 'p',
      side: 'white',
      name: 'Gambitas',
      graph: GAMBIT,
      now: NOW,
    });
    await addImportedGames(db, 'p', [mistakeGame(1)], NOW);
    await traceGames(db, 'p', NOW);
    expect(await deviations()).toEqual([]);
    // Back to Queens alone, the cover last checked: the game is checked again.
    expect((await deleteRepertoire(db, gambitId, 'p', NOW)).ok).toBe(true);
    expect(await recheckGames(db, 'p', await trained(), LATER)).toBe(1);
    expect(await deviations()).toEqual([
      { move_key: BF4, played_san: 'c4', lapsed: false },
    ]);
  });

  it('goes with the account', async () => {
    await queens();
    await recheckGames(db, 'p', await trained(), NOW);
    expect(await covers()).toHaveLength(2);
    await deleteAccount(db, 'p', NOW);
    expect(await covers()).toEqual([]);
  });
});
