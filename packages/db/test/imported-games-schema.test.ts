import { describe, expect, it } from 'vitest';
import { accounts } from '../src/schema';
import { signedUpAccount, useTestDatabase } from '../src/testing';

const { db, client } = useTestDatabase();

const T0 = new Date('2026-12-01T08:00:00Z');

async function insertAccount(id: string): Promise<void> {
  await db
    .insert(accounts)
    .values({ ...signedUpAccount({ id, email: `${id}@example.lt`, at: T0 }) });
}

interface GameRow {
  player?: string;
  hash?: string;
  source?: string;
  sourceGameId?: string | null;
  result?: string;
  side?: string;
}

async function insertGame(row: GameRow = {}): Promise<void> {
  await client.query(
    `insert into imported_games
       (player_account_id, source, source_game_id, content_hash, pgn, white,
        black, result, event, side, created_at)
     values ($1, $2, $3, $4, '1. e4 *', 'W', 'B', $5, 'E', $6, now())`,
    [
      row.player ?? 'p',
      row.source ?? 'pgn',
      row.sourceGameId ?? null,
      row.hash ?? 'h1',
      row.result ?? '*',
      row.side ?? 'white',
    ],
  );
}

async function gameCount(): Promise<number> {
  const { rows } = await client.query<{ n: string }>(
    'select count(*) as n from imported_games',
  );
  return Number(rows[0]?.n);
}

describe('imported_games schema', () => {
  it('has the table with its three indexes', async () => {
    const { rows } = await client.query<{ indexname: string }>(
      `select indexname from pg_indexes where tablename = 'imported_games'`,
    );
    expect(rows.map((r) => r.indexname)).toEqual(
      expect.arrayContaining([
        'imported_games_player_hash_idx',
        'imported_games_player_source_idx',
        'imported_games_player_day_idx',
      ]),
    );
  });

  it('refuses a result outside the four', async () => {
    await insertAccount('p');
    await expect(insertGame({ result: '2-0' })).rejects.toThrow(
      /imported_games_result_check/,
    );
  });

  it('refuses a side that is not white or black', async () => {
    await insertAccount('p');
    await expect(insertGame({ side: 'green' })).rejects.toThrow(
      /imported_games_side_check/,
    );
  });

  it('refuses a second row with the same player and content hash', async () => {
    await insertAccount('p');
    await insertAccount('q');
    await insertGame({ hash: 'same' });
    await insertGame({ player: 'q', hash: 'same' });
    await expect(insertGame({ hash: 'same' })).rejects.toThrow(
      /imported_games_player_hash_idx/,
    );
  });

  it('lets games without a source id repeat, but not a source id', async () => {
    await insertAccount('p');
    await insertGame({ hash: 'a' });
    await insertGame({ hash: 'b' });
    await insertGame({ hash: 'c', source: 'lichess', sourceGameId: 'x1' });
    await insertGame({ hash: 'd', source: 'chesscom', sourceGameId: 'x1' });
    expect(await gameCount()).toBe(4);
    await expect(
      insertGame({ hash: 'e', source: 'lichess', sourceGameId: 'x1' }),
    ).rejects.toThrow(/imported_games_player_source_idx/);
  });

  it('deletes a player games with the account', async () => {
    await insertAccount('p');
    await insertGame();
    await client.query(`delete from accounts where id = 'p'`);
    expect(await gameCount()).toBe(0);
  });
});
