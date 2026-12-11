// #405 (plan Task 7, R-238, R-239) as #425 made it (R-269, R-273): each
// repertoire learns within its own variations a day. A fresh player with two
// own repertoires, the Italian (A) and the Caro-Kann (B), on the default
// of one variation a day, gives B its own 3 in Settings; learning A's first
// variation uses A's day and leaves B's untouched, and Today's hero "Learn 1
// variation" then opens B's first variation.
import {
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { learnPath } from '../src/lib/routes';
import { importRepertoire } from './support/assignments';
import { en, newOnboardedAccount, test } from './support/journey';
import { chooseVariationAt, limitNotice } from './support/repertoires';
import { SETTINGS_SCREEN, openScreen, screen } from './support/settings';
import { today } from './support/today';
import { drillToDone, type Drill } from './support/training';
import { variationIdsOf } from './support/training-db';
import {
  ITALIAN,
  ITALIAN_PGN,
  italian,
  KARO_KAN,
  KARO_KAN_PGN,
  karoKan,
  startVariation,
  stat,
  trainLink,
} from './support/training-cast';

/** The default variations a day a fresh player has (R-269). */
const DEFAULT_VARIATIONS_PER_DAY = 1;

/** A's first variation, the Pianissimo: eight White moves. */
const A_FIRST = 8;

/** B's first variation, the Advance: eleven Black moves, 1...c6 to 11...Be4. */
const B_FIRST = 11;

/** B's own variations a day (R-238, R-269). */
const B_PER_DAY = 3;

/** The id in a repertoire page's URL. */
function repertoireId(url: string): string {
  const id = /\/repertoires\/([0-9a-f-]{36})/.exec(url)?.[1];
  if (id === undefined) throw new Error(`no repertoire id in ${url}`);
  return id;
}

const escape = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** On the Per repertoire screen, the field of `name`. */
const repertoireLimit = (page: Page, name: string): Locator =>
  screen(page).getByRole('spinbutton', {
    name: new RegExp(`^${escape(name)}`),
  });

/** A fresh player importing A (the Italian) then B (the Caro-Kann); their ids. */
async function withTwoRepertoires(
  page: Page,
  request: APIRequestContext,
): Promise<{ a: string; b: string }> {
  await newOnboardedAccount(page, request, 'Rokas Petrauskas');
  const a = repertoireId(
    await importRepertoire(page, en, {
      file: ITALIAN_PGN,
      side: 'white',
      name: ITALIAN,
    }),
  );
  const b = repertoireId(
    await importRepertoire(page, en, {
      file: KARO_KAN_PGN,
      side: 'black',
      name: KARO_KAN,
    }),
  );
  return { a, b };
}

/**
 * Settings: Training's Per repertoire row opens its own screen (#485); B
 * gets its own 3 there, A stays on the default; read back after a reload.
 */
async function limitB(page: Page): Promise<void> {
  const training = await openScreen(page, SETTINGS_SCREEN.training);
  await expect(
    training.getByLabel(en.training.settings.variationsPerDayLabel, {
      exact: true,
    }),
  ).toHaveValue(String(DEFAULT_VARIATIONS_PER_DAY));
  await training
    .getByRole('link', {
      name: new RegExp(`^${escape(en.training.settings.perRepertoireTitle)}`),
    })
    .click();
  await expect(page).toHaveURL(/\/settings\/training\/repertoires$/u);
  const card = screen(page);
  await repertoireLimit(page, KARO_KAN).fill(String(B_PER_DAY));
  await card.getByRole('button', { name: en.training.settings.submit }).click();
  await expect(
    card.getByText(en.settings.saved, { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(repertoireLimit(page, KARO_KAN)).toHaveValue(String(B_PER_DAY));
  await expect(repertoireLimit(page, ITALIAN)).toHaveValue('');
  await expect(repertoireLimit(page, ITALIAN)).toHaveAttribute(
    'placeholder',
    String(DEFAULT_VARIATIONS_PER_DAY),
  );
}

/** From A's page, learns its first variation, whole, to the end of the session. */
async function learnA(drill: Drill, a: string): Promise<void> {
  const { page } = drill;
  await page.goto(`/repertoires/${a}`);
  await startVariation(page, 0, A_FIRST);
  await drillToDone(drill);
  await expect(stat(page, en.training.done.learned)).toHaveText(
    String(A_FIRST),
  );
}

/** A's page says its day is used, and its next variation cannot start. */
async function expectAUsed(page: Page, a: string): Promise<void> {
  await page.goto(`/repertoires/${a}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(ITALIAN);
  // The notice's count is the day's limit, in variations (R-269).
  await expect(
    limitNotice(page, en, DEFAULT_VARIATIONS_PER_DAY).text,
  ).toBeVisible();
  await chooseVariationAt(page, 1);
  await expect(
    page.getByRole('button', {
      name: en.training.variation.learnPlain,
      exact: true,
    }),
  ).toHaveAccessibleDescription(en.training.variation.noneLeftToday);
}

test('R-238/R-239, R-269, R-273: each repertoire learns within its own variations a day; Today opens the next variation of the one with variations left', async ({
  page,
  request,
  isMobile,
}) => {
  test.setTimeout(240_000);
  const { a, b } = await withTwoRepertoires(page, request);
  await limitB(page);
  await learnA({ page, messages: en, books: [italian, karoKan], isMobile }, a);
  await expectAUsed(page, a);
  // B's page: its first variation may still start.
  await page.goto(`/repertoires/${b}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(KARO_KAN);
  await chooseVariationAt(page, 0);
  await expect(trainLink(page, en, 'learn', B_FIRST)).toBeVisible();
  // Today's hero: Learn 1 variation opens B's first variation.
  const [first = ''] = await variationIdsOf(b);
  await page.goto('/');
  const learn = today(page, en).getByRole('link', {
    name: en.training.today.learn,
    exact: true,
  });
  await expect(learn).toHaveAttribute(
    'href',
    learnPath(b, { variationId: first }),
  );
});
