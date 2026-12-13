/**
 * Online or over the board (#486): the stored column and its check, the
 * filter, the player's switch, and migration 0034's backfill, which must sort
 * stored games as `playedOf` in packages/domain sorts new ones.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { playedOf, type GameSource, type GameToStore } from '@mychess/domain';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addImportedGames,
  getImportedGame,
  listImportedGames,
  setImportedGamePlayed,
} from '../src/imported-games';
import { MIGRATIONS_FOLDER } from '../src/migrations';
import { accounts } from '../src/schema';
import { signedUpAccount, useTestDatabase } from '../src/testing';

const { db, client } = useTestDatabase();

const NOW = new Date('2026-12-10T10:00:00Z');
const ALL = {
  side: null,
  outcome: null,
  search: null,
  family: null,
  played: null,
  speed: null,
} as const;
const PAGE = { offset: 0, limit: 10 };

const game = (n: number, played: 'online' | 'otb'): GameToStore => ({
  game: n,
  players: { white: 'Rokas', black: `Opp ${String(n)}` },
  value: {
    source: 'pgn',
    sourceGameId: null,
    pgn: `1. e4 *${String(n)}`,
    white: 'Rokas',
    black: `Opp ${String(n)}`,
    result: '*',
    playedOn: null,
    event: 'Club',
    eco: null,
    opening: null,
    side: 'white',
    played,
    timeControl: null,
  },
  fingerprint: `fp-${String(n)}`,
});

beforeEach(async () => {
  for (const id of ['p1', 'p2']) {
    await db.insert(accounts).values({
      ...signedUpAccount({ id, email: `${id}@example.lt`, at: NOW }),
    });
  }
});

const opponents = async (played: 'online' | 'otb' | null): Promise<string[]> =>
  (await listImportedGames(db, 'p1', { ...ALL, played }, PAGE)).games
    .map((g) => g.black)
    .toSorted();

describe('online or over the board (#486)', () => {
  it('stores where a game was played and filters by it', async () => {
    await addImportedGames(
      db,
      'p1',
      [game(1, 'online'), game(2, 'otb'), game(3, 'online')],
      NOW,
    );
    expect(await opponents('online')).toEqual(['Opp 1', 'Opp 3']);
    expect(await opponents('otb')).toEqual(['Opp 2']);
    expect(await opponents(null)).toEqual(['Opp 1', 'Opp 2', 'Opp 3']);
  });

  it("switches only the player's own game", async () => {
    await addImportedGames(db, 'p1', [game(1, 'otb')], NOW);
    const id =
      (await listImportedGames(db, 'p1', ALL, PAGE)).games[0]?.id ?? '';
    expect(await setImportedGamePlayed(db, 'p2', id, 'online')).toBe(false);
    expect((await getImportedGame(db, 'p1', id))?.played).toBe('otb');
    expect(await setImportedGamePlayed(db, 'p1', id, 'online')).toBe(true);
    expect((await getImportedGame(db, 'p1', id))?.played).toBe('online');
    expect(await setImportedGamePlayed(db, 'p1', 'not-a-uuid', 'otb')).toBe(
      false,
    );
  });

  it('refuses a value that is neither online nor over the board', async () => {
    await addImportedGames(db, 'p1', [game(1, 'otb')], NOW);
    await expect(
      client.query(`update imported_games set played = 'moon'`),
    ).rejects.toThrow(/imported_games_played_check/);
  });
});

/** The backfill statement of migration 0034: its last statement. */
const BACKFILL =
  readFileSync(
    join(MIGRATIONS_FOLDER, '0034_imported_games_played.sql'),
    'utf8',
  )
    .split('--> statement-breakpoint')
    .at(-1) ?? '';

interface Case {
  readonly source: GameSource;
  readonly tags: Readonly<Record<string, string>>;
}

const CASES: readonly Case[] = [
  { source: 'lichess', tags: {} },
  { source: 'chesscom', tags: { Site: 'Vilnius' } },
  { source: 'pgn', tags: { Site: 'https://lichess.org/AbCd1234' } },
  { source: 'pgn', tags: { Site: 'https://lichess.org/AbCd1234WxYz' } },
  { source: 'pgn', tags: { Site: 'https://lichess.org/AbCd1234/black' } },
  { source: 'pgn', tags: { Link: 'https://www.lichess.org/AbCd1234/' } },
  {
    source: 'pgn',
    tags: { Site: 'https://lichess.org/broadcast/lt-ch/r1/AbCd1234' },
  },
  { source: 'pgn', tags: { Site: 'https://lichess.org/AbCd123' } },
  {
    source: 'pgn',
    tags: { Site: 'Chess.com', Link: 'https://www.chess.com/game/live/123456' },
  },
  { source: 'pgn', tags: { Link: 'https://www.chess.com/game/daily/42' } },
  { source: 'pgn', tags: { Link: 'https://www.chess.com/live/game/99' } },
  {
    source: 'pgn',
    tags: { Site: 'https://www.chess.com/events/2026-titled-tuesday' },
  },
  { source: 'pgn', tags: { Site: 'Vilnius LTU' } },
  { source: 'pgn', tags: {} },
];

const pgnWith = (tags: Case['tags']): string =>
  [
    ...Object.entries(tags).map(([tag, value]) => `[${tag} "${value}"]`),
    '[Result "*"]',
    '',
    '1. e4 *',
  ].join('\n');

describe('migration 0034 backfill', () => {
  it('sorts stored games as playedOf sorts new ones', async () => {
    for (const [i, c] of CASES.entries()) {
      await client.query(
        `insert into imported_games
           (player_account_id, source, source_game_id, content_hash, pgn,
            white, black, result, event, side, created_at)
         values ('p1', $1, $2, $3, $4, 'W', 'B', '*', 'E', 'white', now())`,
        [
          c.source,
          c.source === 'pgn' ? null : `g${String(i)}`,
          `h${String(i)}`,
          pgnWith(c.tags),
        ],
      );
    }
    await client.query(BACKFILL);
    const { rows } = await client.query<{ hash: string; played: string }>(
      'select content_hash as hash, played from imported_games',
    );
    const stored = new Map(rows.map((r) => [r.hash, r.played]));
    const got = CASES.map((_, i) => stored.get(`h${String(i)}`));
    expect(got).toEqual(CASES.map((c) => playedOf(c.source, c.tags)));
    expect(got.filter((p) => p === 'online')).toHaveLength(9);
  });
});
