import { grade, startReview, type ReviewState } from '@mychess/chess';
import type { GameToStore } from '@mychess/domain';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  addImportedGames,
  deleteImportedGame,
  setImportedGameSide,
} from '../src/imported-games';
import { exportedGameRows } from '../src/game-export';
import { gamePriority } from '../src/game-priority';
import { syncGameTraining } from '../src/game-training';
import { importedGames } from '../src/schema';
import { deleteAccount, useTestDatabase } from '../src/testing';
import { reviewsOf } from '../src/training/reviews';
import { seedPlayer } from './support/coaching';
import { graphOf, newRepertoire } from './support/repertoires';
import { keysOf, writeReview } from './support/training';

const { db, client } = useTestDatabase();

const NOW = new Date('2026-12-14T12:00:00Z');
const DAY_MS = 86_400_000;
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY_MS);

const QUEENS = graphOf('1. d4 d5 2. Bf4 Nf6 3. e3 *');
const [D4 = '', BF4 = ''] = keysOf(QUEENS);
const fromOf = (key: string) => key.split('|')[0] ?? '';

/** A game of `moves` White ('p') played on `day`, ending at `time` UTC. */
function game(n: number, moves: string, day = '2026.12.10'): GameToStore {
  const pgn = [
    '[White "P"]',
    `[Black "Opp ${String(n)}"]`,
    `[UTCDate "${day}"]`,
    '[UTCTime "10:00:00"]',
    '',
    `${moves} *`,
  ].join('\n');
  return {
    game: n,
    players: { white: 'P', black: `Opp ${String(n)}` },
    value: {
      source: 'pgn',
      sourceGameId: null,
      pgn,
      white: 'P',
      black: `Opp ${String(n)}`,
      result: '*',
      playedOn: day.replaceAll('.', '-'),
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

/** The mistake game: 2. c4 where the repertoire plays 2. Bf4. */
const MISTAKE = game(1, '1. d4 d5 2. c4 e6 3. Nc3');
const FOLLOWED = game(2, '1. d4 d5 2. Bf4 Nf6 3. e3');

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
        'select move_key, played_san, lapsed from game_deviations order by move_key',
      )
    ).rows,
  );
const countOf = async (table: string): Promise<number> =>
  z
    .array(z.object({ n: z.coerce.number() }))
    .parse((await client.query(`select count(*) as n from ${table}`)).rows)[0]
    ?.n ?? -1;

const reviewOf = async (key: string): Promise<ReviewState | undefined> =>
  (await reviewsOf(db, 'p')).get(key)?.review;

/** Syncs the player's games at `now`; how many games it traced. */
const traced = async (playerId: string, now: Date): Promise<number> =>
  (await syncGameTraining(db, playerId, now)).traced;

async function gameIds(): Promise<string[]> {
  const rows = await db.select({ id: importedGames.id }).from(importedGames);
  return rows.map((r) => r.id);
}

describe('syncGameTraining: new games (R-315)', () => {
  beforeEach(async () => {
    await seedPlayer(db, 'p', 'p@example.lt');
    await newRepertoire(db, {
      ownerId: 'p',
      side: 'white',
      name: 'Mano',
      graph: QUEENS,
      now: daysAgo(60),
    });
  });

  it('stores each game trace once and marks the game traced', async () => {
    await addImportedGames(db, 'p', [FOLLOWED], NOW);
    expect(await traced('p', NOW)).toBe(1);
    // White's 1. d4, 2. Bf4 and 3. e3: the game ends on Black's move.
    expect(await countOf('game_positions')).toBe(3);
    expect(await traced('p', NOW)).toBe(0);
    expect(await deviations()).toEqual([]);
  });

  it('lapses a learned move once, at the game time', async () => {
    const learned = startReview(BF4, daysAgo(30));
    await writeReview(db, 'p', learned, { learnedAt: daysAgo(30) });
    await addImportedGames(db, 'p', [MISTAKE], NOW);
    await traced('p', NOW);
    const gameTime = new Date('2026-12-10T10:00:00Z');
    expect(await reviewOf(BF4)).toEqual(grade(learned, 'lapse', gameTime));
    expect(await deviations()).toEqual([
      { move_key: BF4, played_san: 'c4', lapsed: true },
    ]);
    // The same game again, and the game read again after a side change.
    await addImportedGames(db, 'p', [MISTAKE], NOW);
    const [id = ''] = await gameIds();
    await setImportedGameSide(db, 'p', id, 'black');
    await setImportedGameSide(db, 'p', id, 'white');
    expect(await traced('p', NOW)).toBe(1);
    expect((await reviewOf(BF4))?.lapses).toEqual([gameTime]);
    expect(await deviations()).toHaveLength(1);
  });

  it('lapses every game of a batch, whatever order they were stored in', async () => {
    const learned = startReview(BF4, daysAgo(30));
    await writeReview(db, 'p', learned, { learnedAt: daysAgo(30) });
    const later = game(3, '1. d4 d5 2. c4 e6', '2026.12.12');
    const earlier = game(4, '1. d4 d5 2. c4 Nf6', '2026.12.08');
    await addImportedGames(db, 'p', [later, earlier], NOW);
    expect(await traced('p', NOW)).toBe(2);
    expect((await reviewOf(BF4))?.lapses).toEqual([
      new Date('2026-12-08T10:00:00Z'),
      new Date('2026-12-12T10:00:00Z'),
    ]);
  });

  it('stops counting a mistake once the game is the other side', async () => {
    await addImportedGames(db, 'p', [MISTAKE], NOW);
    await traced('p', NOW);
    const [id = ''] = await gameIds();
    expect((await gamePriority(db, 'p', [BF4], NOW)).mistakes.size).toBe(1);
    await setImportedGameSide(db, 'p', id, 'black');
    await traced('p', NOW);
    expect((await gamePriority(db, 'p', [BF4], NOW)).mistakes.size).toBe(0);
    await setImportedGameSide(db, 'p', id, 'white');
    await traced('p', NOW);
    expect((await gamePriority(db, 'p', [BF4], NOW)).mistakes.size).toBe(1);
  });

  it('stores the game time once traced, and traced again applies nothing twice', async () => {
    const learned = startReview(BF4, daysAgo(30));
    await writeReview(db, 'p', learned, { learnedAt: daysAgo(30) });
    await addImportedGames(db, 'p', [MISTAKE], NOW);
    const playedAt = async () =>
      (await db.select({ at: importedGames.playedAt }).from(importedGames))[0]
        ?.at;
    expect(await playedAt()).toBeNull();
    await traced('p', NOW);
    const gameTime = new Date('2026-12-10T10:00:00Z');
    expect(await playedAt()).toEqual(gameTime);
    // As the played_at migration leaves every game: to be traced again.
    await client.query('update imported_games set traced_at = null');
    expect(await traced('p', NOW)).toBe(1);
    expect((await reviewOf(BF4))?.lapses).toEqual([gameTime]);
    expect(await deviations()).toEqual([
      { move_key: BF4, played_san: 'c4', lapsed: true },
    ]);
  });

  it('records a mistake on a move not yet learned without a lapse', async () => {
    await addImportedGames(db, 'p', [MISTAKE], NOW);
    await traced('p', NOW);
    expect(await reviewOf(BF4)).toBeUndefined();
    expect(await deviations()).toEqual([
      { move_key: BF4, played_san: 'c4', lapsed: false },
    ]);
  });

  it('leaves a Review answered after the game as it is', async () => {
    const answered = grade(
      startReview(BF4, daysAgo(30)),
      'pass',
      new Date('2026-12-12T09:00:00Z'),
    );
    await writeReview(db, 'p', answered, { learnedAt: daysAgo(30) });
    await addImportedGames(db, 'p', [MISTAKE], NOW);
    await traced('p', NOW);
    expect(await reviewOf(BF4)).toEqual(answered);
    expect((await deviations())[0]?.lapsed).toBe(false);
  });

  it('goes with its game and with the account', async () => {
    await addImportedGames(db, 'p', [MISTAKE], NOW);
    await traced('p', NOW);
    const [id = ''] = await gameIds();
    expect(await deleteImportedGame(db, 'p', id)).toBe(true);
    expect(await countOf('game_positions')).toBe(0);
    expect(await countOf('game_deviations')).toBe(0);
    await addImportedGames(db, 'p', [game(3, '1. d4 d5 2. c4')], NOW);
    await traced('p', NOW);
    await deleteAccount(db, 'p', NOW);
    expect(await countOf('game_positions')).toBe(0);
    expect(await countOf('game_deviations')).toBe(0);
  });

  it('hands the applied mistakes over in the export', async () => {
    await addImportedGames(db, 'p', [MISTAKE], NOW);
    await traced('p', NOW);
    const rows = [];
    for await (const row of exportedGameRows(db, 'p')) rows.push(row);
    expect(rows[0]?.deviations).toEqual([
      {
        position: `${fromOf(BF4)} 0 1`,
        san: 'Bf4',
        played: 'c4',
        lapsed: false,
        appliedAt: NOW.toISOString(),
      },
    ]);
  });
});

describe('gamePriority (R-315)', () => {
  beforeEach(async () => {
    await seedPlayer(db, 'p', 'p@example.lt');
    await seedPlayer(db, 'q', 'q@example.lt');
  });

  it('weighs the games of the period that reached each position, and the mistakes', async () => {
    await addImportedGames(
      db,
      'p',
      [
        game(1, '1. d4 d5 2. c4', '2026.12.14'),
        game(2, '1. d4 d5 2. Bf4', '2026.09.15'),
        game(3, '1. d4 d5 2. Bf4', '2025.06.01'),
      ],
      NOW,
    );
    await addImportedGames(db, 'q', [game(4, '1. d4 d5 2. c4')], NOW);
    await newRepertoire(db, {
      ownerId: 'p',
      side: 'white',
      name: 'Mano',
      graph: QUEENS,
      now: NOW,
    });
    await traced('p', NOW);
    await traced('q', NOW);
    const priority = await gamePriority(db, 'p', [D4, BF4], NOW);
    // Each game counts from its time (10:00 UTC): today's is two hours
    // old, the September one 90 days more; last year's is out of the period.
    const twoHours = 2 / 24;
    const today = 0.5 ** (twoHours / 90);
    const september = 0.5 ** ((90 + twoHours) / 90);
    expect(priority.frequency.get(fromOf(BF4))).toBeCloseTo(
      today + september,
      10,
    );
    expect(priority.frequency.get(fromOf(D4))).toBeCloseTo(
      today + september,
      10,
    );
    expect(priority.mistakes.get(BF4)).toBeCloseTo(today, 10);
    expect([...priority.mistakes.keys()]).toEqual([BF4]);
  });

  it('is empty without moves or without games', async () => {
    const none = await gamePriority(db, 'p', [], NOW);
    expect(none.frequency.size + none.mistakes.size).toBe(0);
    const noGames = await gamePriority(db, 'p', [D4], NOW);
    expect(noGames.frequency.size + noGames.mistakes.size).toBe(0);
    expect(
      await db
        .select()
        .from(importedGames)
        .where(eq(importedGames.playerAccountId, 'p')),
    ).toEqual([]);
  });
});
