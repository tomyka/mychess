/**
 * A game's TimeControl tag (R-312, #495): stored with the game, returned by
 * the list and the game's own read, and backfilled by migration 0036 from the
 * stored PGN as `timeControlOf` in packages/chess reads new games.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { timeControlOf } from '@mychess/chess';
import type { GameToStore } from '@mychess/domain';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  addImportedGames,
  getImportedGame,
  listImportedGames,
} from '../src/imported-games';
import { MIGRATIONS_FOLDER } from '../src/migrations';
import { accounts } from '../src/schema';
import { signedUpAccount, useTestDatabase } from '../src/testing';

const { db, client } = useTestDatabase();

const NOW = new Date('2026-12-13T10:00:00Z');
const ALL = {
  side: null,
  outcome: null,
  search: null,
  family: null,
  played: null,
  speed: null,
} as const;
const PAGE = { offset: 0, limit: 10 };

const game = (n: number, timeControl: string | null): GameToStore => ({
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
    played: 'otb',
    timeControl,
  },
  fingerprint: `fp-${String(n)}`,
});

beforeEach(async () => {
  await db.insert(accounts).values({
    ...signedUpAccount({ id: 'p1', email: 'p1@example.lt', at: NOW }),
  });
});

describe('time control (R-312)', () => {
  it('stores the time control and returns it from the list and the game', async () => {
    await addImportedGames(db, 'p1', [game(1, '600+5'), game(2, null)], NOW);
    const { games } = await listImportedGames(db, 'p1', ALL, PAGE);
    const byOpponent = new Map(games.map((g) => [g.black, g]));
    expect(byOpponent.get('Opp 1')?.timeControl).toBe('600+5');
    expect(byOpponent.get('Opp 2')?.timeControl).toBeNull();
    const id = byOpponent.get('Opp 1')?.id ?? '';
    expect((await getImportedGame(db, 'p1', id))?.timeControl).toBe('600+5');
  });
});

/** The backfill statement of migration 0036: its last statement. */
const BACKFILL =
  readFileSync(
    join(MIGRATIONS_FOLDER, '0036_imported_games_time_control.sql'),
    'utf8',
  )
    .split('--> statement-breakpoint')
    .at(-1) ?? '';

/** TimeControl tag values, null for a game without the tag. */
const TAGS: readonly (string | null)[] = [
  '600+5',
  '180',
  '-',
  '1/259200',
  '40/7200:1800',
  '40/5400+30:1800+30',
  ' 300+3 ',
  '?',
  '',
  'ten minutes',
  '1'.repeat(65),
  null,
];

const pgnWith = (tag: string | null): string =>
  [
    '[Event "Club"]',
    ...(tag === null ? [] : [`[TimeControl "${tag}"]`]),
    '[Result "*"]',
    '',
    '1. e4 *',
  ].join('\n');

describe('migration 0036 backfill', () => {
  it('reads stored games as timeControlOf reads new ones', async () => {
    for (const [i, tag] of TAGS.entries()) {
      await client.query(
        `insert into imported_games
           (player_account_id, source, content_hash, pgn,
            white, black, result, event, side, created_at)
         values ('p1', 'pgn', $1, $2, 'W', 'B', '*', 'E', 'white', now())`,
        [`h${String(i)}`, pgnWith(tag)],
      );
    }
    await client.query(BACKFILL);
    const { rows } = await client.query<{
      hash: string;
      tc: string | null;
    }>('select content_hash as hash, time_control as tc from imported_games');
    const stored = new Map(rows.map((r) => [r.hash, r.tc]));
    const got = TAGS.map((_, i) => stored.get(`h${String(i)}`));
    expect(got).toEqual(
      TAGS.map((tag) =>
        timeControlOf(tag === null ? {} : { TimeControl: tag }),
      ),
    );
    expect(got.filter((tc) => tc !== null)).toHaveLength(8);
  });
});
