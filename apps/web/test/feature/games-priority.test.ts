import { randomUUID } from 'node:crypto';
import { dayFromPlain, dueReviews, moveKey, positionKey } from '@mychess/chess';
import { createRepertoire, findAccountById, recordResults } from '@mychess/db';
import { describe, expect, it, vi } from 'vitest';
import { addGamesAction } from '../../src/app/games/import/actions';
import { loadTraining } from '../../src/server/training';
import { graphOf } from '../fixtures/repertoires';
import { onboarded, useRequestHarness } from './support/harness';
import { request } from './support/request';

vi.mock('next/headers', async () =>
  (await import('./support/request')).nextHeaders(),
);
vi.mock('next/navigation', async () =>
  (await import('./support/request')).nextNavigation(),
);
vi.mock('../../src/server/db', async () =>
  (await import('./support/request')).serverDb(),
);
vi.mock('../../src/server/auth', async (original) =>
  (await import('./support/request')).serverAuth(original),
);

const { db, sql } = useRequestHarness();

const RUTA = 'ruta@example.lt';
const DAY_MS = 86_400_000;
const ITALIAN = graphOf('1. e4 e5 2. Nf3 Nc6 3. Bc4 *');
const AFTER_E5 = positionKey(
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
);
const NF3 = moveKey(AFTER_E5, 'Nf3');

/** A PGN of Rūta's game played yesterday (UTC): 2. Bc4 where she plays 2. Nf3. */
function yesterdaysGame(): string {
  const day = new Date(Date.now() - DAY_MS)
    .toISOString()
    .slice(0, 10)
    .replaceAll('-', '.');
  return [
    '[Event "Club"]',
    '[White "Rūta"]',
    '[Black "Jonas"]',
    `[Date "${day}"]`,
    `[UTCDate "${day}"]`,
    '[UTCTime "00:00:01"]',
    '[Result "*"]',
    '',
    '1. e4 e5 2. Bc4 Nf6 3. d3 *',
  ].join('\n');
}

describe('an uploaded game sets what is reviewed first (R-315)', () => {
  it('lapses the move the game deviated from and asks it first', async () => {
    request.cookie = await onboarded(RUTA, 'Rūta');
    const playerId = await sql.accountId(RUTA);
    const created = await createRepertoire(db, {
      ownerId: playerId,
      side: 'white',
      name: 'Italian',
      graph: ITALIAN,
      now: new Date(Date.now() - 3 * DAY_MS),
    });
    if (!created.ok) throw new Error(created.refusal.reason);
    await recordResults(
      db,
      playerId,
      [
        {
          resultId: randomUUID(),
          kind: 'tracked',
          moveKey: NF3,
          repertoireId: created.value,
          answeredAt: new Date(Date.now() - 2 * DAY_MS),
        },
      ],
      new Date(),
    );

    const added = await addGamesAction({
      text: yesterdaysGame(),
      side: 'white',
    });
    expect(added.ok && added.summary.added).toBe(1);

    const lapses = await sql.rows(
      'select cardinality(lapse_times) as n from reviews where move_key = $1',
      [NF3],
    );
    expect(lapses).toEqual([{ n: 1 }]);

    const account = await findAccountById(db, playerId);
    if (account === undefined) throw new Error('no account');
    const data = await loadTraining(account, 'review', { kind: 'all' });
    if (data === undefined) throw new Error('no training');
    const day = dayFromPlain(
      data,
      data.entries.map(({ id, graph, paused }) => ({ id, graph, paused })),
    );
    expect(day.priority?.mistakes.get(NF3)).toBeGreaterThan(0);
    expect(dueReviews(day, new Date())[0]?.key).toBe(NF3);
  });
});
