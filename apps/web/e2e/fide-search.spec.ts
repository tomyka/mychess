import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Locator } from '@playwright/test';
import { resetFixtureMonths } from './support/broadcast-db';
import {
  BROADCAST_FIXTURE_DIR,
  FIXTURE_MONTHS,
  SEARCHED_FIDE_ID,
  expectedGames,
  fixtureFiles,
} from './support/broadcast-fixture';
import {
  MONTHS_READY_MS,
  expectCredit,
  expectGame,
  familyOf,
  foundGames,
  monthsReady,
  resultOf,
  search,
} from './support/fide-page';
import { en, format, newOnboardedAccount, test } from './support/journey';
import { openTab } from './support/nav';

// Opponent's games (#316, R-171, R-183 to R-187): the app reads the
// committed fixture dumps (e2e/support/broadcast-fixture.ts), never
// database.lichess.org. Lichess's FIDE player endpoint answers 404 there,
// so the result is headed by the ID alone.

const ID = String(SEARCHED_FIDE_ID);

/**
 * The searched player's fixture games as the drill-down splits them
 * (R-328): as Black, the colour it starts on (two games each way: a tie),
 * then as White; one game per family, so the families are ordered by name.
 */
const GROUPED = [
  {
    colour: 'black',
    families: ['Caro-Kann Defense', "Queen's Gambit Declined"],
  },
  {
    colour: 'white',
    families: ["King's Indian Defense", 'Russian Game'],
  },
] as const;

/** The toggle for the colour the searched player had. */
const toggle = (result: Locator, colour: 'white' | 'black'): Locator =>
  result.getByRole('button', {
    name: new RegExp(`^${en.fide.colour[colour]}`),
  });

test('the committed fixture dumps are the ones broadcast-fixture.ts makes', () => {
  for (const [name, bytes] of fixtureFiles()) {
    const committed = readFileSync(join(BROADCAST_FIXTURE_DIR, name));
    expect(committed.equals(bytes), name).toBe(true);
  }
});

test('a player opens the Players tab, searches a FIDE ID and sees its months become ready, then the games by colour and opening family', async ({
  page,
  request,
}) => {
  await newOnboardedAccount(page, request, 'Gintare');
  await resetFixtureMonths();

  await openTab(page, en, 'players');
  await expect(page).toHaveURL(/\/players$/);
  // Its own title, a tab of its own (R-309).
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    en.fide.title,
  );
  // The page's own document, served with no referrer at all (security
  // requirements, task 4), not the site-wide same-origin.
  const document = await page.reload();
  expect(document?.headers()['referrer-policy']).toBe('no-referrer');

  await search(page, ID);

  const result = resultOf(page, SEARCHED_FIDE_ID);
  await expect(result.getByText(monthsReady(0))).toBeVisible();
  await expect(result.getByText(en.fide.monthsWaiting)).toBeVisible();
  await expect(
    result.getByText(monthsReady(FIXTURE_MONTHS.length)),
  ).toBeVisible({ timeout: MONTHS_READY_MS });
  await expect(result.getByText(en.fide.monthsWaiting)).toBeHidden();
  // The ID went in a POST body, never into the address.
  await expect(page).toHaveURL(/\/players$/);

  const games = expectedGames();
  await expect(toggle(result, 'black')).toHaveAttribute('aria-pressed', 'true');
  for (const { colour, families } of GROUPED) {
    await toggle(result, colour).click();
    const openings = result.getByRole('region', {
      name: en.fide.openings[colour],
    });
    const rows = openings.getByRole('listitem');
    await expect(rows).toHaveCount(families.length);
    for (const [n, family] of families.entries()) {
      // One game per family: each has half of the colour's games.
      await expect(rows.nth(n)).toContainText(family);
      await expect(rows.nth(n)).toContainText(
        format(en.fide.prep.share[colour], { percent: '50' }),
      );
      await rows.nth(n).getByRole('button').click();
      const variations = result
        .getByRole('region', {
          name: format(en.fide.variationsOf, { family }),
        })
        .getByRole('listitem');
      await expect(variations).toHaveCount(1);
      await expect(variations.first()).toContainText(
        format(en.fide.variationShare, { percent: '100', family }),
      );
      await variations.first().getByRole('button').click();
      const [game] = games.filter(
        (found) =>
          found.colour === colour && familyOf(found.opening) === family,
      );
      if (game === undefined) throw new Error(`no fixture game in ${family}`);
      await expect(foundGames(result)).toHaveCount(1);
      await expectGame(foundGames(result).first(), game);
    }
  }

  await expectCredit(result);
  await filterBySpeed(result);
  // The FIDE ID never goes into the address, only the level shown.
  await expect(page).not.toHaveURL(new RegExp(ID));
});

/**
 * The speed filter over every level (R-313, R-328): All, then the speeds
 * the games have; the fixture's one blitz game alone, then all again.
 */
async function filterBySpeed(result: Locator): Promise<void> {
  const games = expectedGames();
  const speeds = result.getByRole('group', { name: en.games.filters.speed });
  await expect(speeds.getByRole('button')).toHaveText([
    en.fide.speedAll,
    en.games.speed.blitz,
    en.games.speed.rapid,
    en.games.speed.classical,
  ]);
  await speeds.getByRole('button', { name: en.games.speed.blitz }).click();
  const [blitz] = games.filter((game) => game.speed === 'blitz');
  if (blitz === undefined) throw new Error('no blitz fixture game');
  await toggle(result, blitz.colour).click();
  await expect(foundGames(result)).toHaveCount(1);
  await expectGame(foundGames(result).first(), blitz);
  await speeds.getByRole('button', { name: en.fide.speedAll }).click();
  await expect(
    result
      .getByRole('region', { name: en.fide.openings[blitz.colour] })
      .getByRole('listitem'),
  ).toHaveCount(2);
}

test('a FIDE ID that is not one is refused on the page', async ({
  page,
  request,
}) => {
  await newOnboardedAccount(page, request, 'Mantas');
  await page.goto('/players');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    en.fide.title,
  );
  const field = page.getByLabel(en.fide.idLabel);

  for (const [typed, refusal] of [
    ['', en.fide.idBlank],
    ['01234', en.fide.idInvalid],
    ['1234567890', en.fide.idTooLong],
  ] as const) {
    await search(page, typed);
    await expect(page.getByText(refusal)).toBeVisible();
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toHaveValue(typed);
    // No search started: no result, no months, no region at all (the
    // "Add a Lichess broadcast" section was removed, R-201).
    await expect(page.getByRole('region')).toHaveCount(0);
  }
});
