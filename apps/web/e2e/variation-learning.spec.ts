// #425 (R-269 to R-275): learning one variation at a time. The repertoire
// page opens on its variation list with no moves, and a variation shows its
// moves only once opened (R-275); Learn variation teaches the whole variation
// in one session (R-269); while a variation is in progress no other variation
// of the repertoire starts, and the page and the training screen name the
// variation to finish (R-270); once the day's variations are used the summary
// says so once and Learn variation is refused (R-269). Rokas's London cut to
// two variations (docs/personas/u1400.md, fixtures/londono-skyriai.pgn).
import { expect, type Locator, type Page } from '@playwright/test';
import { en, format, test } from './support/journey';
import {
  variationHeading,
  chip,
  chooseVariationAt,
  learnVariation,
  limitNotice,
  openVariations,
} from './support/repertoires';
import {
  answer,
  doneHeading,
  drillToDone,
  expectCounter,
  setTrainingLimits,
  type Drill,
} from './support/training';
import {
  variationIdsOf,
  variationLearning,
  storedReviews,
} from './support/training-db';
import {
  london,
  LONDON_FIRST,
  LONDON_MAIN_LINE,
  LONDON_SECOND,
  rokasWithLondon,
  startVariation,
  stat,
  trainLink,
} from './support/training-cast';

const t = en.training.variation;

/** The variation list's rows (R-275). */
const rows = (page: Page): Locator =>
  page
    .getByRole('list', { name: en.repertoires.variations.title, exact: true })
    .getByRole('listitem');

/** Row `index`'s own button, named by the variation's title alone. */
const rowButton = (page: Page, index: number): Locator =>
  rows(page).nth(index).getByRole('button').first();

/** The variation list's title of variation `index` (from 0). */
async function titleAt(page: Page, index: number): Promise<string> {
  await openVariations(page);
  return (await rowButton(page, index).getAttribute('aria-label')) ?? '';
}

/** The open variation's moves region. */
const movesRegion = (page: Page): Locator =>
  page.getByRole('region', { name: en.repertoires.moves.title, exact: true });

/** Learn variation's name with `count` new moves. */
const learnName = (count: number): string =>
  format(t.learn, { count: String(count) });

/** Learn variation while refused: a button kept focusable (aria-disabled). */
const refusedLearn = (page: Page): Locator =>
  page.getByRole('button', { name: t.learnPlain, exact: true });

/** The London's page, opened afresh. */
async function openLondon(page: Page, id: string): Promise<void> {
  await page.goto(`/repertoires/${id}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(london.name);
}

/**
 * Learns the open session until its counter reads `learned`, then waits
 * for the server to hold that many Reviews: the session left with the
 * variation half learned.
 */
async function learnUntil(
  drill: Drill,
  email: string,
  learned: number,
  total: number,
): Promise<void> {
  const counter = drill.page
    .locator('header p')
    .filter({ hasText: /\d+ \/ \d+/ });
  for (let i = 0; i < 4 * total; i += 1) {
    if (
      (await counter.textContent())?.endsWith(
        `${String(learned)} / ${String(total)}`,
      )
    )
      break;
    await answer(drill);
  }
  await expectCounter(drill.page, learned, total);
  await expect(async () => {
    expect(await storedReviews(email)).toHaveLength(learned);
  }).toPass({ timeout: 10_000 });
}

test(
  'R-275: the page opens on the variation list with no moves; a variation shows All variations, its heading, its moves and Learn variation; All variations goes back',
  { tag: '@mobile' },
  async ({ page, request, isMobile }) => {
    test.setTimeout(120_000);
    await rokasWithLondon(page, request);
    // The list, two rows, and no move list, variation heading or Learn variation.
    await expect(rows(page)).toHaveCount(london.graph.variations.length);
    await expect(movesRegion(page)).toHaveCount(0);
    await expect(chip(page, '1. d4')).toHaveCount(0);
    await expect(variationHeading(page)).toHaveCount(0);
    await expect(learnVariation(page, en)).toHaveCount(0);
    // Each row shows its progress: every move still to learn.
    await expect(rowButton(page, 0)).toHaveAccessibleDescription(
      new RegExp(String(LONDON_FIRST)),
    );
    const first = await titleAt(page, 0);
    await chooseVariationAt(page, 0);
    await expect(variationHeading(page)).toHaveText(
      format(en.repertoires.variations.line, {
        index: '1',
        count: '2',
        title: first,
      }),
    );
    await expect(
      page.getByRole('button', {
        name: en.repertoires.variations.all,
        exact: true,
      }),
    ).toBeVisible();
    await expect(movesRegion(page)).toBeVisible();
    await expect(chip(page, '1. d4')).toBeVisible();
    await expect(chip(page, '3... c5')).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
    // Learn variation with the variation's new moves: in the bar on a desktop,
    // under the move list on a phone (R-275).
    const learn = trainLink(page, en, 'learn', LONDON_FIRST);
    await expect(learn).toBeVisible();
    if (isMobile) {
      const moves = await movesRegion(page).boundingBox();
      const button = await learn.boundingBox();
      expect(button?.y ?? 0).toBeGreaterThan(moves?.y ?? Infinity);
    } else {
      const bar = page.locator('main:has(cg-board) > div').filter({
        has: page.getByRole('button', {
          name: en.repertoires.nav.forward,
          exact: true,
        }),
      });
      await expect(
        bar.getByRole('link', { name: learnName(LONDON_FIRST) }),
      ).toBeVisible();
    }
    // All variations: the list again, and the moves gone.
    await openVariations(page);
    await expect(rows(page)).toHaveCount(2);
    await expect(movesRegion(page)).toHaveCount(0);
    await expect(variationHeading(page)).toHaveCount(0);
  },
);

/** The training header's context line: the side, then the variation's title. */
const sessionContext = (page: Page): Locator =>
  page.getByRole('heading', { level: 1 }).locator('xpath=following-sibling::p');

const escapeRe = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The page while the first variation, `first`, is in progress: its row says
 * so, the second's says to finish it first, and the second's Learn
 * variation is refused with that reason (R-270).
 */
async function expectSecondWaits(page: Page, first: string): Promise<void> {
  await expect(rowButton(page, 0)).toHaveAccessibleDescription(
    new RegExp(escapeRe(t.current)),
  );
  const finishFirst = format(t.finishFirst, { title: first });
  await expect(rowButton(page, 1)).toHaveAccessibleDescription(
    new RegExp(escapeRe(finishFirst)),
  );
  await chooseVariationAt(page, 1);
  await expect(refusedLearn(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(refusedLearn(page)).toHaveAccessibleDescription(finishFirst);
  await expect(learnVariation(page, en)).toHaveCount(0);
}

/**
 * The training screen asked for the second variation of `id` refuses it,
 * naming the first, and its link opens the first on the repertoire's
 * page (R-270).
 */
async function expectTrainingRefuses(
  page: Page,
  { id, firstId, secondId }: { id: string; firstId: string; secondId: string },
  first: string,
): Promise<void> {
  const e = en.training.empty.variationInProgress;
  await page.goto(`/training?mode=learn&r=${id}&variation=${secondId}`);
  await expect(
    page.getByRole('heading', {
      name: format(t.finishFirst, { title: first }),
    }),
  ).toBeVisible();
  await page.getByRole('link', { name: e.open, exact: true }).click();
  await expect(page).toHaveURL(
    new RegExp(`/repertoires/${id}\\?variation=${firstId}$`),
  );
  await expect(variationHeading(page)).toContainText(first);
}

test(
  'R-269/R-270: Learn variation teaches the whole variation; while it is in progress the other variation is refused with the variation to finish, and allowed once it is learned',
  { tag: '@mobile' },
  async ({ page, request, isMobile }) => {
    test.setTimeout(240_000);
    const { email, id } = await rokasWithLondon(page, request);
    // Two variations a day, so the day's limit is not what refuses.
    await setTrainingLimits(page, en, { variationsPerDay: 2 });
    await openLondon(page, id);
    const [firstId = '', secondId = ''] = await variationIdsOf(id);
    const first = await titleAt(page, 0);
    const second = await titleAt(page, 1);
    const drill: Drill = { page, messages: en, books: [london], isMobile };
    // One session for the whole variation, both its lines (R-269), its
    // header naming it (R-273); left once its main line is learned.
    await startVariation(page, 0, LONDON_FIRST);
    await expect(page).toHaveURL(new RegExp(`&variation=${firstId}$`));
    await expect(sessionContext(page)).toContainText(first);
    await learnUntil(drill, email, LONDON_MAIN_LINE, LONDON_FIRST);
    expect(await variationLearning(email)).toEqual([
      { variation_id: firstId, completed: false },
    ]);
    await openLondon(page, id);
    await expectSecondWaits(page, first);
    await expectTrainingRefuses(page, { id, firstId, secondId }, first);
    // The first variation goes on with its one move left, and is learned.
    const left = LONDON_FIRST - LONDON_MAIN_LINE;
    await trainLink(page, en, 'learn', left).click();
    await expectCounter(page, 0, left);
    await drillToDone(drill);
    await expect(stat(page, en.training.done.learned)).toHaveText(String(left));
    // Now the second may start: the day's second variation.
    await openLondon(page, id);
    await expect(rowButton(page, 1)).not.toHaveAccessibleDescription(
      new RegExp(escapeRe(format(t.finishFirst, { title: first }))),
    );
    await startVariation(page, 1, LONDON_SECOND);
    await expect(sessionContext(page)).toContainText(second);
  },
);

test('R-269: with the day’s one variation learned, the summary says so once and the next variation’s Learn variation is refused', async ({
  page,
  request,
  isMobile,
}) => {
  test.setTimeout(180_000);
  const { id } = await rokasWithLondon(page, request);
  const drill: Drill = { page, messages: en, books: [london], isMobile };
  // The default, one variation a day: the first, whole, in one session.
  await startVariation(page, 0, LONDON_FIRST);
  await drillToDone(drill);
  await expect(doneHeading(page, en)).toBeVisible();
  await expect(stat(page, en.training.done.learned)).toHaveText(
    String(LONDON_FIRST),
  );
  await openLondon(page, id);
  // The summary's one line, with the way to the setting.
  const notice = limitNotice(page, en, 1);
  await expect(notice.text).toBeVisible();
  await expect(notice.settings).toBeVisible();
  // The rows do not repeat it.
  await expect(
    rows(page).getByText(t.noneLeftToday, { exact: true }),
  ).toHaveCount(0);
  // The learned variation has nothing to learn; the next is refused.
  await chooseVariationAt(page, 0);
  await expect(learnVariation(page, en)).toHaveCount(0);
  await expect(refusedLearn(page)).toHaveCount(0);
  await chooseVariationAt(page, 1);
  await expect(refusedLearn(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(refusedLearn(page)).toHaveAccessibleDescription(t.noneLeftToday);
  await expect(learnVariation(page, en)).toHaveCount(0);
});
