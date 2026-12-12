import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { MIGRATIONS_FOLDER } from '../src/migrations';
import { useTestDatabase } from '../src/testing';
import { graphOf, newRepertoire } from './support/repertoires';

const { db, client } = useTestDatabase();

const insertAccount = (id: string) =>
  client.query(
    `insert into accounts (id, email, display_name, created_at, updated_at)
     values ($1, $2, '', now(), now())`,
    [id, `${id}@example.lt`],
  );

/** A review row; `entered` says which of learned_at and skipped_at is set. */
const insertReview = (
  playerId: string,
  moveKey: string,
  entered: { learned: boolean; skipped: boolean },
) =>
  client.query(
    `insert into reviews (player_id, move_key, due, stability, difficulty,
       elapsed_days, scheduled_days, learning_steps, reps, lapses, state,
       learned_at, skipped_at, created_at, updated_at)
     values ($1, $2, now(), 1, 5, 0, 1, 0, 1, 0, 2,
       case when $3 then now() end, case when $4 then now() end, now(), now())`,
    [playerId, moveKey, entered.learned, entered.skipped],
  );

const LEARNED = { learned: true, skipped: false };

const insertResult = (playerId: string) =>
  client.query(
    `insert into review_results (result_id, player_id, move_key, repertoire_id,
       kind, answered_at, applied, received_at)
     values (gen_random_uuid(), $1, 'k', gen_random_uuid(), 'pass', now(), true, now())`,
    [playerId],
  );

const count = async (table: 'reviews' | 'review_results'): Promise<number> => {
  const { rows } = await client.query<{ n: number }>(
    `select count(*)::int as n from ${table}`,
  );
  return rows[0]?.n ?? -1;
};

describe('the training tables', () => {
  beforeEach(async () => {
    await insertAccount('p');
  });

  it('keeps a review entered once, by a learn pass or by "I know this"', async () => {
    await insertReview('p', 'learned', LEARNED);
    await insertReview('p', 'skipped', { learned: false, skipped: true });
    expect(await count('reviews')).toBe(2);
  });

  it.each([
    ['both learned and skipped', { learned: true, skipped: true }],
    ['neither learned nor skipped', { learned: false, skipped: false }],
  ])('refuses a review %s', async (_, entered) => {
    await expect(insertReview('p', 'k', entered)).rejects.toThrow(
      /reviews_entered_once/,
    );
  });

  it('refuses a second review of the same move key for the same player', async () => {
    await insertAccount('q');
    await insertReview('p', 'k', LEARNED);
    await insertReview('q', 'k', LEARNED);
    await expect(insertReview('p', 'k', LEARNED)).rejects.toThrow(
      /reviews_pkey|duplicate key/,
    );
  });

  it('refuses a result kind that does not exist', async () => {
    await expect(
      client.query(
        `insert into review_results (result_id, player_id, move_key, repertoire_id,
           kind, answered_at, applied, received_at)
         values (gen_random_uuid(), 'p', 'k', gen_random_uuid(), 'guess', now(), true, now())`,
      ),
    ).rejects.toThrow(/review_results_kind_check/);
  });

  it('keys a result by player and result id: one id twice for a player is refused, for two players kept', async () => {
    await insertAccount('q');
    const insert = (playerId: string) =>
      client.query(
        `insert into review_results (result_id, player_id, move_key, repertoire_id,
           kind, answered_at, applied, received_at)
         values ('00000000-0000-4000-8000-000000000001', $1, 'k',
           gen_random_uuid(), 'pass', now(), true, now())`,
        [playerId],
      );
    await insert('p');
    await insert('q');
    expect(await count('review_results')).toBe(2);
    await expect(insert('p')).rejects.toThrow(
      /review_results_player_result_pk/,
    );
  });

  it('removes the reviews and results with the account', async () => {
    await insertReview('p', 'k', LEARNED);
    await insertResult('p');
    await client.query(`delete from accounts where id = 'p'`);
    expect(await count('reviews')).toBe(0);
    expect(await count('review_results')).toBe(0);
  });
});

describe("migration 0035 renames the result kind 'learned' to 'tracked' (#454)", () => {
  const migration = readFileSync(
    join(MIGRATIONS_FOLDER, '0035_result_kind_tracked.sql'),
    'utf8',
  );
  const kindsSchema = z.array(
    z.object({ move_key: z.string(), kind: z.string() }),
  );

  it("rewrites every stored 'learned' as 'tracked', keeps the other kinds, and then refuses 'learned'", async () => {
    await insertAccount('p');
    const tx = await client.connect();
    try {
      await tx.query('begin');
      // The table as it was before the migration: its old check, old rows.
      await tx.query(`alter table review_results
        drop constraint review_results_kind_check,
        add constraint review_results_kind_check
          check (kind in ('learned', 'pass', 'lapse', 'hint'))`);
      await tx.query(`insert into review_results (result_id, player_id,
          move_key, repertoire_id, kind, answered_at, applied, received_at)
        select gen_random_uuid(), 'p', k, gen_random_uuid(), k, now(), true, now()
        from unnest(array['learned', 'pass', 'lapse', 'hint']) as k`);
      await tx.query(migration);
      const { rows } = await tx.query(
        'select move_key, kind from review_results order by move_key',
      );
      expect(kindsSchema.parse(rows)).toEqual([
        { move_key: 'hint', kind: 'hint' },
        { move_key: 'lapse', kind: 'lapse' },
        { move_key: 'learned', kind: 'tracked' },
        { move_key: 'pass', kind: 'pass' },
      ]);
      await expect(
        tx.query(`insert into review_results (result_id, player_id, move_key,
            repertoire_id, kind, answered_at, applied, received_at)
          values (gen_random_uuid(), 'p', 'k', gen_random_uuid(), 'learned',
            now(), true, now())`),
      ).rejects.toThrow(/review_results_kind_check/);
    } finally {
      await tx.query('rollback');
      tx.release();
    }
  });
});

describe("a repertoire's own variations a day (R-238, R-269)", () => {
  let repertoireId = '';

  const insertNumber = (playerId: string, variationsPerDay: number) =>
    client.query(
      `insert into repertoire_training_settings
         (player_id, repertoire_id, variations_per_day, updated_at)
       values ($1, $2, $3, now())`,
      [playerId, repertoireId, variationsPerDay],
    );

  const numbers = async (): Promise<number> => {
    const { rows } = await client.query<{ n: number }>(
      'select count(*)::int as n from repertoire_training_settings',
    );
    return rows[0]?.n ?? -1;
  };

  beforeEach(async () => {
    await insertAccount('p');
    repertoireId = await newRepertoire(db, {
      ownerId: 'p',
      side: 'white',
      name: 'Mano',
      graph: graphOf('1. d4 d5 *'),
      now: new Date(),
    });
  });

  it.each([0, 5])('accepts %i', async (n) => {
    await insertNumber('p', n);
    expect(await numbers()).toBe(1);
  });

  it.each([-1, 6])('refuses %i', async (n) => {
    await expect(insertNumber('p', n)).rejects.toThrow(
      /repertoire_training_settings_variations_per_day_check/,
    );
  });

  it('keeps one number per player and repertoire', async () => {
    await insertNumber('p', 3);
    await expect(insertNumber('p', 4)).rejects.toThrow(/duplicate key/);
  });

  it('removes the number with the account', async () => {
    await insertAccount('q');
    await client.query(
      `insert into repertoire_training_settings
         (player_id, repertoire_id, variations_per_day, updated_at)
       values ('q', $1, 3, now())`,
      [repertoireId],
    );
    await client.query(`delete from accounts where id = 'q'`);
    expect(await numbers()).toBe(0);
  });

  it('is reset by migration 0025, every player alike (R-269: not carried over)', async () => {
    await insertAccount('q');
    await insertNumber('p', 3);
    await insertNumber('q', 0);
    await client.query(
      readFileSync(
        join(MIGRATIONS_FOLDER, '0025_reset_repertoire_new_per_day.sql'),
        'utf8',
      ),
    );
    expect(await numbers()).toBe(0);
  });

  it('removes the number with the repertoire', async () => {
    await insertNumber('p', 3);
    await client.query('delete from repertoires where id = $1', [repertoireId]);
    expect(await numbers()).toBe(0);
  });

  it('sets a review taught by a deleted repertoire to none, and keeps it', async () => {
    await insertReview('p', 'k', LEARNED);
    await client.query('update reviews set learned_from_repertoire_id = $1', [
      repertoireId,
    ]);
    await client.query('delete from repertoires where id = $1', [repertoireId]);
    const { rows } = await client.query(
      'select learned_from_repertoire_id from reviews',
    );
    expect(rows).toEqual([{ learned_from_repertoire_id: null }]);
  });
});

describe('the training settings on accounts', () => {
  it('defaults to the Steady pace: 20 Reviews a day, a break every 10, a hold at 40, 1 variation a day (R-269, R-301)', async () => {
    await insertAccount('p');
    const { rows } = await client.query(
      'select session_size, break_every, learning_hold, variations_per_day from accounts',
    );
    expect(rows).toEqual([
      {
        session_size: 20,
        break_every: 10,
        learning_hold: 40,
        variations_per_day: 1,
      },
    ]);
  });

  it.each([
    ['session_size', 9, /accounts_session_size_check/],
    ['session_size', 101, /accounts_session_size_check/],
    ['break_every', 4, /accounts_break_every_check/],
    ['break_every', 51, /accounts_break_every_check/],
    ['learning_hold', 9, /accounts_learning_hold_check/],
    ['learning_hold', 501, /accounts_learning_hold_check/],
    ['variations_per_day', -1, /accounts_variations_per_day_check/],
    ['variations_per_day', 6, /accounts_variations_per_day_check/],
  ] as const)('refuses %s %i', async (column, value, check) => {
    await insertAccount('p');
    await expect(
      client.query(`update accounts set ${column} = $1`, [value]),
    ).rejects.toThrow(check);
  });

  it.each([
    ['session_size', 10],
    ['session_size', 100],
    ['break_every', 5],
    ['break_every', 50],
    ['learning_hold', 10],
    ['learning_hold', 500],
    ['variations_per_day', 0],
    ['variations_per_day', 5],
  ] as const)('accepts %s %i', async (column, value) => {
    await insertAccount('p');
    await client.query(`update accounts set ${column} = $1`, [value]);
    const { rows } = await client.query(`select ${column} as v from accounts`);
    expect(rows).toEqual([{ v: value }]);
  });

  it('accepts no learning hold, which is off (R-302)', async () => {
    await insertAccount('p');
    await client.query('update accounts set learning_hold = null');
    const { rows } = await client.query('select learning_hold from accounts');
    expect(rows).toEqual([{ learning_hold: null }]);
  });
});
