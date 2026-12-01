// Repertoire cards (#412; R-241 to R-244), as Gabija (docs/personas/
// 1400-2000.md) reads them: on My repertoires the Caro-Kann with moves due
// is under "Needs you today" with its board and Review N, the Italian she
// knows is under "Up to date" with no button; the White filter hides the
// Caro-Kann and All brings it back; Review N trains the Caro-Kann alone,
// after which it is up to date too, and Today lists the same cards.
import { expect, type Locator, type Page } from '@playwright/test';
import { importRepertoire } from './support/assignments';
import { en, newOnboardedAccount, test } from './support/journey';
import { idIn } from './support/progress';
import { seedHistory } from './support/progress-db';
import {
  anyCount,
  listSection,
  metaLine,
  openRepertoires,
  repertoireCard,
} from './support/repertoires';
import { rowAction, todayList, todayRow } from './support/today';
import { drillToDone, expectCounter, ownKeys } from './support/training';
import {
  ITALIAN,
  ITALIAN_PGN,
  KARO_KAN,
  KARO_KAN_PGN,
  italian,
  karoKan,
  london,
  LONDON,
  LONDON_FIRST,
  rokasWithLondon,
} from './support/training-cast';

const t = en.repertoires.list;

/** The Caro-Kann moves seeded due; every other move is learned, not due. */
const DUE = 2;

/** The side filter's choice named `name` (All, White or Black). */
const filterChoice = (page: Page, name: string): Locator =>
  page
    .getByRole('navigation', { name: t.filter, exact: true })
    .getByRole('link', { name, exact: true });

/** Any card button within `scope`: Review N or Learn 1 variation. */
const anyAction = (scope: Locator): Locator =>
  scope
    .getByRole('link', {
      name: anyCount(en.repertoireCard.review),
      exact: true,
    })
    .or(rowAction(scope, en));

const needsYou = (page: Page): Locator => listSection(page, t.needsYou);
const upToDate = (page: Page): Locator => listSection(page, t.upToDate);

/**
 * A new Gabija with the Italian (White) all learned and not due, and the
 * Caro-Kann (Black) learned with DUE moves due; the Caro-Kann's id.
 */
async function gabijaWithCards(
  page: Page,
  email: string,
): Promise<{ readonly karoKanId: string }> {
  const ids: string[] = [];
  for (const [file, side, name] of [
    [ITALIAN_PGN, 'white', ITALIAN],
    [KARO_KAN_PGN, 'black', KARO_KAN],
  ] as const)
    ids.push(idIn(await importRepertoire(page, en, { file, side, name })));
  const [italianId = '', karoKanId = ''] = ids;
  await seedHistory(email, italianId, { learned: ownKeys(italian) });
  const keys = ownKeys(karoKan);
  await seedHistory(email, karoKanId, {
    due: keys.slice(0, DUE),
    learned: keys.slice(DUE),
  });
  return { karoKanId };
}

/** The due card under Needs you today, the known one under Up to date. */
async function expectSections(page: Page): Promise<void> {
  const due = repertoireCard(needsYou(page), KARO_KAN);
  await expect(due.locator('.board-thumb')).toBeVisible();
  await expect(due.locator('.board-thumb piece').first()).toBeAttached();
  await expect(metaLine(due, en, 'black')).toBeVisible();
  await expect(rowAction(due, en, DUE)).toBeVisible();
  const known = repertoireCard(upToDate(page), ITALIAN);
  await expect(known.locator('.board-thumb')).toBeVisible();
  await expect(metaLine(known, en, 'white')).toBeVisible();
  await expect(anyAction(known)).toHaveCount(0);
  await expect(repertoireCard(upToDate(page), KARO_KAN)).toHaveCount(0);
  await expect(filterChoice(page, t.all)).toHaveAttribute(
    'aria-current',
    'true',
  );
}

/** White hides the Black Caro-Kann and is the choice; All brings it back. */
async function filterByWhite(page: Page): Promise<void> {
  await filterChoice(page, t.white).click();
  await expect(page).toHaveURL(/\/repertoires\?side=white$/);
  await expect(filterChoice(page, t.white)).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(filterChoice(page, t.all)).not.toHaveAttribute('aria-current');
  await expect(repertoireCard(upToDate(page), ITALIAN)).toBeVisible();
  await expect(
    page.getByRole('link', { name: KARO_KAN, exact: true }),
  ).toHaveCount(0);
  await expect(needsYou(page)).toHaveCount(0);
  await filterChoice(page, t.all).click();
  await expect(page).toHaveURL(/\/repertoires$/);
  await expect(repertoireCard(needsYou(page), KARO_KAN)).toBeVisible();
}

/**
 * Both cards up to date on My repertoires, then the same two on Today.
 * From the training page, which has no tab bar.
 */
async function expectAllUpToDate(page: Page): Promise<void> {
  await page.goto('/repertoires');
  await expect(repertoireCard(upToDate(page), KARO_KAN)).toBeVisible();
  await expect(repertoireCard(upToDate(page), ITALIAN)).toBeVisible();
  await expect(needsYou(page)).toHaveCount(0);
  await expect(anyAction(page.getByRole('main'))).toHaveCount(0);
  // Today lists the same cards (R-244), neither with a button now.
  await page.goto('/');
  await expect(todayList(page, en).getByRole('listitem')).toHaveCount(2);
  for (const name of [KARO_KAN, ITALIAN]) {
    const card = todayRow(page, en, name);
    await expect(card.locator('.board-thumb')).toBeVisible();
    await expect(anyAction(card)).toHaveCount(0);
  }
}

test(
  'R-241 to R-244: My repertoires splits into Needs you today and Up to date under a side filter; Review N trains one; Today shows the same cards',
  { tag: '@mobile' },
  async ({ page, request, isMobile }) => {
    test.setTimeout(180_000);
    const email = await newOnboardedAccount(page, request, 'Gabija Navickaitė');
    const { karoKanId } = await gabijaWithCards(page, email);
    await openRepertoires(page, en);
    await expectSections(page);
    await filterByWhite(page);
    // Review 2 trains the Caro-Kann alone.
    await rowAction(repertoireCard(needsYou(page), KARO_KAN), en, DUE).click();
    await expect(page).toHaveURL(
      new RegExp(`/training\\?mode=review&r=${karoKanId}$`, 'u'),
    );
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(KARO_KAN);
    const asked = await drillToDone({
      page,
      messages: en,
      books: [karoKan, italian],
      isMobile,
    });
    expect(asked.map((a) => a.book)).toEqual([KARO_KAN, KARO_KAN]);
    await expectAllUpToDate(page);
  },
);

test('R-243, R-273: a card with a variation left today offers Learn 1 variation, which learns its next variation; once the day’s variation is used, none', async ({
  page,
  request,
  isMobile,
}) => {
  test.setTimeout(180_000);
  const { id } = await rokasWithLondon(page, request);
  await openRepertoires(page, en);
  const card = repertoireCard(page.getByRole('main'), LONDON);
  await expect(rowAction(card, en)).toHaveAttribute(
    'href',
    `/training?mode=learn&r=${id}`,
  );
  await rowAction(card, en).click();
  // The first variation, whole: the default one variation a day (R-269).
  await expectCounter(page, 0, LONDON_FIRST);
  await drillToDone({ page, messages: en, books: [london], isMobile });
  // From the training page, which has no tab bar.
  await page.goto('/repertoires');
  await expect(card).toBeVisible();
  await expect(anyAction(card)).toHaveCount(0);
});
