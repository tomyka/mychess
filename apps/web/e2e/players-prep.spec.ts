// R-326, R-327 (#524): pre-game prep from the opponent on Players. Rokas
// plays the Petrov as Black and has learned its first variation, so nothing
// is due. He searches the fixture's player (e2e/support/broadcast-fixture.ts),
// whose games as Black, the colour the drill-down starts on (two games each
// way: a tie, R-328), Rokas holds no line against. Against their White he
// meets their Russian Game (C42, named as Lichess names it, #529; met through the
// table's Petrov's Defense entry) and is flagged against their King's Indian
// (E60: no line after 1. d4). He checks the Petrov, misses one move, and sees the
// score and the missed move; Done brings back his search as he left it.
// Nothing was graded or sent: Today has nothing due and the stored Reviews
// are as the learn pass left them. A search that finds no games lists the
// families of Rokas's own repertoires instead (R-327).
import {
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { fixture, importRepertoire } from './support/assignments';
import { FIXTURE_MONTHS, SEARCHED_FIDE_ID } from './support/broadcast-fixture';
import {
  MONTHS_READY_MS,
  monthsReady,
  resultOf,
  search,
} from './support/fide-page';
import { en, format, newOnboardedAccount, test } from './support/journey';
import { loggedResults, storedReviews } from './support/training-db';
import {
  answer,
  bookOf,
  drillToDone,
  expectCounter,
  type Asked,
  type Drill,
} from './support/training';
import { startVariation } from './support/training-cast';
import { today } from './support/today';

const P = en.fide.prep;
const T = en.training.test;

const PETROV = 'Petrovo gynyba';
/** Two Black lines of the Petrov: 3. Nxe5 (four own moves) and 3. d4. */
const PETROV_PGN = fixture('petrovo-gynyba.pgn');
const petrov = bookOf(PETROV_PGN, 'black', PETROV);

/** The first variation's own moves, learned before the check. */
const FIRST_VARIATION = 4;
/** The check's moves: every own move of both lines through 2... Nf6. */
const CHECKED = 5;

/** The families of the fixture's Russian Game and King's Indian, by their Lichess names (#529). */
const MET = 'Russian Game';
const FLAGGED = "King's Indian Defense";
/** The family the Petrov's own variations are named in when no game is found (R-327). */
const COVERED = "Petrov's Defense";

/** A new Rokas with the Petrov imported, its first variation learned; his email. */
async function rokasWithPetrov(
  drill: Drill,
  request: APIRequestContext,
): Promise<string> {
  const { page } = drill;
  const email = await newOnboardedAccount(page, request, 'Rokas Petrauskas');
  await importRepertoire(page, en, {
    file: PETROV_PGN,
    side: 'black',
    name: PETROV,
  });
  await startVariation(page, 0, FIRST_VARIATION);
  await drillToDone(drill);
  return email;
}

/** Searches `id` on Players and waits for every fixture month. */
async function searchPlayer(page: Page, id: number): Promise<Locator> {
  await page.goto('/players');
  await search(page, String(id));
  const result = resultOf(page, id);
  await expect(
    result.getByText(monthsReady(FIXTURE_MONTHS.length)),
  ).toBeVisible({ timeout: MONTHS_READY_MS });
  return result;
}

/** The toggle for the colour the opponent had (R-328). */
const toggle = (result: Locator, colour: 'white' | 'black'): Locator =>
  result.getByRole('button', {
    name: new RegExp(`^${en.fide.colour[colour]}`),
  });

/** The opponent's openings in `colour`: the drill-down's second level. */
const openings = (result: Locator, colour: 'white' | 'black'): Locator =>
  result.getByRole('region', { name: en.fide.openings[colour] });

/** A family's row: its list item, by its name. */
const row = (list: Locator, family: string): Locator =>
  list.getByRole('listitem').filter({ hasText: family });

/** A family's box: whether it goes into the check. */
const box = (list: Locator, family: string): Locator =>
  row(list, family).getByRole('checkbox', {
    name: format(P.include, { family }),
  });

/** "Check N openings", as a link or a disabled button. */
const checkNamed = (count: number): RegExp =>
  new RegExp(`^Check\\s${String(count)}\\sopening${count === 1 ? '' : 's'}$`);

/** "N of M right". */
const score = (right: number, answered: number): string =>
  format(T.score, { right: String(right), answered: String(answered) });

/** The line to `asked`'s move, numbered as the missed list writes it. */
function numberedLine(asked: Asked): string {
  const sans = [
    ...asked.line.split(' ').filter((s) => s !== ''),
    asked.move.san,
  ];
  return sans
    .map((san, ply) => (ply % 2 === 0 ? `${String(ply / 2 + 1)}. ${san}` : san))
    .join(' ');
}

/**
 * The drill-down on the opponent's result: their Black first (a tie), for
 * Rokas's White, where he has no repertoire; then their White, the Petrov
 * met and ticked, the King's Indian flagged; on to the check.
 */
async function prepareAsBlack(
  page: Page,
  result: Locator,
  isMobile: boolean,
): Promise<void> {
  await expect(toggle(result, 'black')).toHaveAttribute('aria-pressed', 'true');
  await expect(openings(result, 'black')).toBeVisible();
  // No White repertoire: every opening is a gap (the reason is on its level).
  await expect(
    openings(result, 'black').getByRole('listitem').first(),
  ).toContainText(P.badge.gap);
  await expect(
    result.getByRole('button', { name: checkNamed(0) }),
  ).toBeDisabled();

  await toggle(result, 'white').click();
  await expect(toggle(result, 'white')).toHaveAttribute('aria-pressed', 'true');
  const list = openings(result, 'white');
  await expect(box(list, MET)).toBeChecked();
  await expect(row(list, MET)).toContainText(
    format(P.share.white, { percent: '50' }),
  );
  await expect(row(list, FLAGGED)).toContainText(P.badge.gap);
  await expect(box(list, FLAGGED)).not.toBeChecked();
  await expect(box(list, FLAGGED)).toBeDisabled();
  await expect(result.getByText(P.oneOff)).toBeVisible();

  // The flagged family's own level says where the repertoire stops.
  await row(list, FLAGGED).getByRole('button').click();
  const variations = result.getByRole('region', {
    name: format(en.fide.variationsOf, { family: FLAGGED }),
  });
  await expect(variations).toContainText(
    format(P.noLineAfter, { line: '1. d4' }),
  );
  if (isMobile) await phoneBackLinks(result, variations);
  // The browser's Back goes up a level (R-328).
  await page.goBack();
  await expect(list).toBeVisible();

  await result.getByRole('link', { name: checkNamed(1) }).click();
  // The side and the taxonomy ids only: no FIDE ID in the address.
  await expect(page).toHaveURL(
    /\/training\?mode=prep&side=black&o=\d+(,\d+)*$/,
  );
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    en.training.title.prep,
  );
  await expectCounter(page, 0, CHECKED);
}

/**
 * A phone shows one level at a time: down from the flagged family's
 * variations to its games, then back up by the link naming the family.
 */
async function phoneBackLinks(
  result: Locator,
  variations: Locator,
): Promise<void> {
  await variations.getByRole('listitem').first().getByRole('button').click();
  await expect(variations).toBeHidden();
  const games = result.getByRole('region', { name: /^Games:/ });
  await expect(games.getByRole('listitem').first()).toBeVisible();
  await games.getByRole('button', { name: FLAGGED, exact: true }).click();
  await expect(variations).toBeVisible();
  await expect(games).toBeHidden();
}

/**
 * The check: one right, then a miss (the arrow, and the move played), the
 * rest right; the score and the missed move by its line, then the missed
 * move alone again.
 */
async function checkWithOneMiss(drill: Drill): Promise<void> {
  const { page } = drill;
  await answer(drill);
  const missed = await answer(drill, 'wrong');
  await expect(page.getByText(en.training.review.lapse)).toBeVisible();
  expect((await answer(drill)).key).toBe(missed.key);
  for (let i = 2; i < CHECKED; i += 1) await answer(drill);

  await expect(page.getByRole('heading', { name: T.title })).toBeVisible();
  await expect(page.getByText(T.prep.black)).toBeVisible();
  await expect(page.getByText(score(CHECKED - 1, CHECKED))).toBeVisible();
  const missedList = page
    .getByRole('heading', { name: T.missed })
    .locator('xpath=following-sibling::ol[1]')
    .getByRole('listitem');
  await expect(missedList).toHaveCount(1);
  await expect(missedList.first()).toContainText(numberedLine(missed));

  await page.getByRole('button', { name: T.again }).click();
  await expectCounter(page, 0, 1);
  expect((await answer(drill)).key).toBe(missed.key);
  await expect(page.getByText(score(1, 1))).toBeVisible();
}

/** Done: back on Players, the search and its ticks as they were left. */
async function backToSearch(page: Page): Promise<void> {
  await page.getByRole('link', { name: T.done, exact: true }).click();
  await expect(page).toHaveURL(/\/players\?from=prep$/);
  const result = resultOf(page, SEARCHED_FIDE_ID);
  await expect(
    result.getByText(monthsReady(FIXTURE_MONTHS.length)),
  ).toBeVisible();
  await expect(toggle(result, 'white')).toHaveAttribute('aria-pressed', 'true');
  await expect(box(openings(result, 'white'), MET)).toBeChecked();
}

test(
  'R-326: Rokas prepares for the opponent: ticks the family his lines meet, misses one move, and Done brings his search back',
  { tag: '@mobile' },
  async ({ page, request, isMobile }) => {
    test.setTimeout(240_000);
    const drill: Drill = { page, messages: en, books: [petrov], isMobile };
    const email = await rokasWithPetrov(drill, request);
    const learned = await storedReviews(email);

    await prepareAsBlack(
      page,
      await searchPlayer(page, SEARCHED_FIDE_ID),
      isMobile,
    );
    await checkWithOneMiss(drill);

    // Nothing was sent: only the learn pass's results, its Reviews unchanged.
    expect((await loggedResults(email)).map((r) => r.kind)).toEqual(
      Array.from({ length: FIRST_VARIATION }, () => 'tracked'),
    );
    expect(await storedReviews(email)).toEqual(expect.arrayContaining(learned));

    await backToSearch(page);

    // Today still has nothing due: the learn pass was the day's last work.
    await page.goto('/');
    await expect(
      today(page, en).getByText(en.today.allDone, { exact: true }),
    ).toBeVisible();
    expect(
      (await storedReviews(email)).filter((r) => r.due.getTime() <= Date.now()),
    ).toEqual([]);
  },
);

/** An invented FIDE ID no fixture game has. */
const NO_GAMES_FIDE_ID = 90_000_199;

test(
  "R-327: with no games found, the panel lists the families of Rokas's own repertoires, unticked",
  { tag: '@mobile' },
  async ({ page, request }) => {
    await newOnboardedAccount(page, request, 'Rokas Petrauskas');
    await importRepertoire(page, en, {
      file: PETROV_PGN,
      side: 'black',
      name: PETROV,
    });
    const result = await searchPlayer(page, NO_GAMES_FIDE_ID);
    await expect(result.getByText(en.fide.noGames)).toBeVisible();
    await expect(result.getByText(P.noGames)).toBeVisible();
    // No games: their Black, for Rokas's White, where he has nothing to check.
    await expect(toggle(result, 'black')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(result.getByText(P.noCovered.white)).toBeVisible();

    await toggle(result, 'white').click();
    const list = openings(result, 'white');
    await expect(box(list, COVERED)).not.toBeChecked();
    await expect(
      result.getByRole('button', { name: checkNamed(0) }),
    ).toBeDisabled();
    await box(list, COVERED).check();
    await expect(
      result.getByRole('link', { name: checkNamed(1) }),
    ).toHaveAttribute(
      'href',
      /^\/training\?mode=prep&side=black&o=\d+(,\d+)*$/,
    );
  },
);
