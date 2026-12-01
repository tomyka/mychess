import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createRepertoireAction } from '../../src/app/repertoires/actions';
import RepertoiresPage from '../../src/app/repertoires/(list)/page';
import { repertoireCards } from '../../src/server/repertoire-cards';
import { requireOnboarded } from '../../src/server/session';
import { actAs, formOf, person } from './support/coaching';
import { useRequestHarness } from './support/harness';
import { outcomeOf, testDb } from './support/request';
import {
  LONDON,
  seedRepertoire,
  seedRepertoireRows,
  TAIMANOV,
} from './support/repertoires';

vi.mock('next/headers', async () =>
  (await import('./support/request')).nextHeaders(),
);
vi.mock('next/navigation', async () =>
  (await import('./support/request')).nextNavigation(),
);
vi.mock('next/cache', async () =>
  (await import('./support/request')).nextCache(),
);
vi.mock('../../src/server/db', async () =>
  (await import('./support/request')).serverDb(),
);
vi.mock('../../src/server/auth', async (original) =>
  (await import('./support/request')).serverAuth(original),
);

const { sql } = useRequestHarness();

const repertoireRows = (): Promise<unknown[]> =>
  sql.rows(
    `select a.display_name as owner, r.name, r.side, r.version,
            (select count(*)::int from variations c where c.repertoire_id = r.id) as variations
       from repertoires r join accounts a on a.id = r.owner_account_id
      order by 1, 2`,
  );

describe('createRepertoireAction', () => {
  it('makes an empty repertoire and opens it', async () => {
    actAs(await person(sql, 'rokas@example.lt', 'Rokas'));
    const outcome = await outcomeOf(
      createRepertoireAction(
        {},
        formOf({ name: ' Londono sistema ', side: 'white' }),
      ),
    );
    const ids = (await sql.rows('select id from repertoires')).map(
      (row) => z.object({ id: z.uuid() }).parse(row).id,
    );
    expect(ids).toHaveLength(1);
    expect(outcome).toEqual({ redirectedTo: `/repertoires/${ids.join('')}` });
    expect(await repertoireRows()).toEqual([
      {
        owner: 'Rokas',
        name: 'Londono sistema',
        side: 'white',
        version: 1,
        variations: 0,
      },
    ]);
  });

  it('refuses a blank name and makes nothing', async () => {
    actAs(await person(sql, 'rokas@example.lt', 'Rokas'));
    expect(
      await outcomeOf(
        createRepertoireAction({}, formOf({ name: '  ', side: 'white' })),
      ),
    ).toEqual({ refusal: 'repertoire.nameBlank' });
    expect(
      await outcomeOf(
        createRepertoireAction({}, formOf({ name: 'Londonas', side: 'red' })),
      ),
    ).toEqual({ refusal: 'repertoire.sideInvalid' });
    expect(await repertoireRows()).toEqual([]);
  });

  it('refuses a 51st repertoire with the limit and makes nothing (R-162)', async () => {
    const rokas = await person(sql, 'rokas@example.lt', 'Rokas');
    await seedRepertoireRows(sql, rokas.id, 50);
    actAs(rokas);
    expect(
      await outcomeOf(
        createRepertoireAction(
          {},
          formOf({ name: 'Londono sistema', side: 'white' }),
        ),
      ),
    ).toEqual({ refusal: 'repertoire.limit', limit: 50 });
    expect(await sql.count('repertoires')).toBe(50);
  });

  it('sends a signed-out visitor to sign-in and makes nothing', async () => {
    expect(
      await outcomeOf(
        createRepertoireAction(
          {},
          formOf({ name: 'Londono sistema', side: 'white' }),
        ),
      ),
    ).toEqual({ redirectedTo: '/sign-in' });
    expect(await repertoireRows()).toEqual([]);
  });
});

describe('My repertoires', () => {
  it('lists only the account’s own repertoires, with their counts', async () => {
    const rokas = await person(sql, 'rokas@example.lt', 'Rokas');
    await person(sql, 'gabija@example.lt', 'Gabija');
    await seedRepertoire(testDb(), 'rokas@example.lt', {
      pgn: LONDON,
      side: 'white',
      name: 'Londono sistema',
    });
    await seedRepertoire(testDb(), 'gabija@example.lt', {
      pgn: TAIMANOV,
      side: 'black',
      name: 'Taimanovas',
    });
    actAs(rokas);
    // The page's own read: the session account, then its cards.
    const cards = await repertoireCards(await requireOnboarded());
    expect(
      cards.map(({ name, side, variations, moves, facts }) => ({
        name,
        side,
        variations,
        moves,
        kind: facts.kind,
      })),
    ).toEqual([
      {
        name: 'Londono sistema',
        side: 'white',
        variations: 2,
        moves: 15,
        kind: 'own',
      },
    ]);
  });

  it('sends a signed-out visitor to sign-in', async () => {
    expect(
      await outcomeOf(RepertoiresPage({ searchParams: Promise.resolve({}) })),
    ).toEqual({ redirectedTo: '/sign-in' });
  });
});
