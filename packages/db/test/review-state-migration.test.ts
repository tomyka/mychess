import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { grade, startReview } from '@mychess/chess';
import { beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS_FOLDER } from '../src/migrations';
import { useTestDatabase } from '../src/testing';
import { writeReview } from './support/training';

const { db, client } = useTestDatabase();

const DAY_MS = 86_400_000;
const LEARNED_AT = new Date('2026-12-10T09:00:00Z');
/** ts-fsrs State as stored: Learning 1, Review 2, Relearning 3. */
const LEARNING = 1;
const REVIEW = 2;
const RELEARNING = 3;

/**
 * Stores `key` as startReview wrote it before R-319: Learning, step 1, no
 * days scheduled, due `dueAfterMs` after its learn pass.
 */
async function storeLearning(key: string, dueAfterMs: number): Promise<void> {
  await writeReview(db, 'p', startReview(key, LEARNED_AT), {
    learnedAt: LEARNED_AT,
  });
  await client.query(
    `update reviews set state = $2, learning_steps = 1, scheduled_days = 0,
       due = last_review + $3 * interval '1 millisecond'
     where move_key = $1`,
    [key, LEARNING, dueAfterMs],
  );
}

interface Row {
  readonly move_key: string;
  readonly state: number;
  readonly learning_steps: number;
  readonly scheduled_days: number;
  readonly due: Date;
  readonly stability: number;
}

async function rows(): Promise<Row[]> {
  const { rows: stored } = await client.query<Row>(
    `select move_key, state, learning_steps, scheduled_days, due, stability
     from reviews order by move_key`,
  );
  return stored;
}

describe('migration 0043 moves first-review Learning Reviews to Review (R-319, #503)', () => {
  beforeEach(async () => {
    await client.query(
      `insert into accounts (id, email, display_name, created_at, updated_at)
       values ('p', 'p@example.lt', '', now(), now())`,
    );
  });

  it('moves a learn pass left in Learning to Review, a day scheduled, keeping its due and stability, twice over', async () => {
    const migration = readFileSync(
      join(MIGRATIONS_FOLDER, '0043_review_state_after_learn.sql'),
      'utf8',
    );
    const entered = { learnedAt: LEARNED_AT };
    await storeLearning('a', DAY_MS);
    await storeLearning('b', 10 * 60_000);
    const lapsed = grade(startReview('c', LEARNED_AT), 'lapse', LEARNED_AT);
    await writeReview(db, 'p', lapsed, entered);
    await storeLearning('e', 3 * DAY_MS);

    await client.query(migration);
    await client.query(migration);

    const [a, b, c, e] = await rows();
    expect(a).toEqual({
      move_key: 'a',
      state: REVIEW,
      learning_steps: 0,
      scheduled_days: 1,
      due: new Date(LEARNED_AT.getTime() + DAY_MS),
      stability: startReview('a', LEARNED_AT).fsrs.stability,
    });
    expect(b).toMatchObject({ state: LEARNING, learning_steps: 1 });
    expect(c?.state).toBe(RELEARNING);
    expect(e).toMatchObject({ state: REVIEW, scheduled_days: 3 });
  });
});
