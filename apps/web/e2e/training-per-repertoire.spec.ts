// #405 (plan Task 7, R-238, R-239): each repertoire learns within its own
// daily limit. A fresh player with two own repertoires, the Italian (A) and
// the Caro-Kann (B), on the default of 10 new moves a day, gives B its own
// 3 in Settings; learning A to its 10 leaves B's 3 untouched, and Today's
// hero then opens a learn session of B only.
import {
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { trainingPath } from '../src/lib/routes';
import { importRepertoire } from './support/assignments';
import { en, newOnboardedAccount, test } from './support/journey';
import { limitNotice, plural } from './support/repertoires';
import { today } from './support/today';
import { drillToDone, expectCounter, type Drill } from './support/training';
import {
  ITALIAN,
  ITALIAN_PGN,
  italian,
  KARO_KAN,
  KARO_KAN_PGN,
  karoKan,
  stat,
  trainLink,
} from './support/training-cast';

/** The default chapters a day a fresh player has (R-269). */
const DEFAULT_CHAPTERS_PER_DAY = 1;

/**
 * The moves a learn session of A teaches: the old new-moves-a-day limit
 * these journeys were written for. qa rewrites them for chapters in Task 10.
 */
const A_LEARN_MOVES = 10;

/** B's own chapters a day (R-238). */
const B_PER_DAY = 3;

/** The id in a repertoire page's URL. */
function repertoireId(url: string): string {
  const id = /\/repertoires\/([0-9a-f-]{36})/.exec(url)?.[1];
  if (id === undefined) throw new Error(`no repertoire id in ${url}`);
  return id;
}

const escape = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Settings' Training card. */
const trainingCard = (page: Page): Locator =>
  page.getByRole('region', { name: en.training.settings.title });

/** In the Training card's "Per repertoire" group, the field of `name`. */
const repertoireLimit = (page: Page, name: string): Locator =>
  trainingCard(page)
    .getByRole('group', { name: en.training.settings.perRepertoireTitle })
    .getByRole('spinbutton', { name: new RegExp(`^${escape(name)}`) });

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

/** Settings: B gets its own 3, A stays on the default; read back after a reload. */
async function limitB(page: Page): Promise<void> {
  await page.goto('/settings');
  const card = trainingCard(page);
  await expect(
    card.getByLabel(en.training.settings.chaptersPerDayLabel, { exact: true }),
  ).toHaveValue(String(DEFAULT_CHAPTERS_PER_DAY));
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
    String(DEFAULT_CHAPTERS_PER_DAY),
  );
}

/** From A's page, learns its day's 10 to the end of the session. */
async function learnA(drill: Drill, a: string): Promise<void> {
  const { page } = drill;
  await page.goto(`/repertoires/${a}`);
  await trainLink(page, en, 'learn', A_LEARN_MOVES).click();
  await expect(page).toHaveURL(
    new RegExp(`${escape(trainingPath('learn', a))}$`),
  );
  await expectCounter(page, 0, A_LEARN_MOVES);
  await drillToDone(drill);
  await expect(stat(page, en.training.done.learned)).toHaveText(
    String(A_LEARN_MOVES),
  );
}

/** A's page says its day is used, and offers no learning. */
async function expectAUsed(page: Page, a: string): Promise<void> {
  await page.goto(`/repertoires/${a}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(ITALIAN);
  // The notice's count is the day's limit: now chapters (R-269).
  await expect(
    limitNotice(page, en, DEFAULT_CHAPTERS_PER_DAY).text,
  ).toBeVisible();
  await expect(trainLink(page, en, 'learn', A_LEARN_MOVES)).toHaveCount(0);
}

test('R-238/R-239: each repertoire learns within its own daily limit; Today opens the one with moves left', async ({
  page,
  request,
  isMobile,
}) => {
  test.setTimeout(240_000);
  const { a, b } = await withTwoRepertoires(page, request);
  await limitB(page);
  await learnA({ page, messages: en, books: [italian, karoKan], isMobile }, a);
  await expectAUsed(page, a);
  // B's page: its own 3 are all still there.
  await page.goto(`/repertoires/${b}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(KARO_KAN);
  await expect(trainLink(page, en, 'learn', B_PER_DAY)).toBeVisible();
  // Today's hero: Learn opens B only, with its 3.
  await page.goto('/');
  const learn = today(page, en).getByRole('link', {
    name: plural(en.training.today.learn, { count: B_PER_DAY }),
    exact: true,
  });
  await expect(learn).toHaveAttribute('href', trainingPath('learn', b));
});
