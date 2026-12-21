// R-321 (#514): a self-test before a game. Rokas learns the Giuoco
// Pianissimo, so nothing is due, then tests himself on that variation from
// its row on the repertoire's page. He misses one move on purpose: the
// arrow shows it and he plays it, but it is not asked again. The done screen
// scores "7 of 8 right" and lists the missed move by its line; testing the
// missed moves again asks only it. Nothing is graded or sent: Today still
// has nothing due and the stored Reviews are as the learn pass left them.
import { expect, type Locator, type Page } from '@playwright/test';
import { en, format, test } from './support/journey';
import { openVariations } from './support/repertoires';
import { loggedResults, storedReviews } from './support/training-db';
import {
  answer,
  expectCounter,
  type Asked,
  type Drill,
} from './support/training';
import {
  italian,
  learnPianissimo,
  rokasWithItalian,
} from './support/training-cast';
import { today } from './support/today';

const T = en.training.test;

/** The Pianissimo's own moves: one line of eight White moves. */
const PIANISSIMO = 8;

/** The link's accessible name starts with this, the variation's title after it. */
const SELF_TEST_LABEL = en.repertoires.variations.selfTestLabel.replace(
  '{title}',
  '',
);

/**
 * From the done summary, back to the repertoire's page, and into a
 * self-test of its first variation from that variation's row.
 */
async function startSelfTest(page: Page): Promise<void> {
  await page.getByRole('link', { name: en.training.done.done }).click();
  const list = await openVariations(page);
  await list
    .getByRole('listitem')
    .first()
    .getByRole('link', { name: SELF_TEST_LABEL })
    .click();
  await expect(page).toHaveURL(
    /\/training\?mode=test&r=[0-9a-f-]{36}&variation=[^&]+$/,
  );
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    en.training.title.test,
  );
  await expectCounter(page, 0, PIANISSIMO);
}

/** The self-test's done heading. */
const testDone = (page: Page): Locator =>
  page.getByRole('heading', { name: T.title });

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

test(
  'R-321: Rokas tests himself on a variation before a game: one miss is scored and listed, and nothing changes',
  { tag: '@mobile' },
  async ({ page, request, isMobile }) => {
    test.setTimeout(180_000);
    const email = await rokasWithItalian(page, request);
    const drill: Drill = { page, messages: en, books: [italian], isMobile };
    await learnPianissimo(drill);
    const learned = await storedReviews(email);
    await startSelfTest(page);

    // Two right, then a deliberate miss: the arrow, and the move played.
    await answer(drill);
    await answer(drill);
    const missed = await answer(drill, 'wrong');
    await expect(page.getByText(en.training.review.lapse)).toBeVisible();
    const replay = await answer(drill);
    expect(replay.key).toBe(missed.key);
    await expectCounter(page, 3, PIANISSIMO);

    // The rest right: the missed move is not asked again.
    const rest: Asked[] = [];
    for (let i = 3; i < PIANISSIMO; i += 1) rest.push(await answer(drill));
    expect(rest.map((a) => a.key)).not.toContain(missed.key);

    // The score and the missed move, by its line.
    await expect(testDone(page)).toBeVisible();
    await expect(page.getByText(score(7, PIANISSIMO))).toBeVisible();
    const missedList = page
      .getByRole('heading', { name: T.missed })
      .locator('xpath=following-sibling::ol[1]')
      .getByRole('listitem');
    await expect(missedList).toHaveCount(1);
    await expect(missedList.first()).toContainText(numberedLine(missed));

    // Nothing was sent: only the learn pass's results, its Reviews unchanged.
    expect((await loggedResults(email)).map((r) => r.kind)).toEqual(
      Array.from({ length: PIANISSIMO }, () => 'tracked'),
    );
    expect(await storedReviews(email)).toEqual(expect.arrayContaining(learned));

    // The missed moves again: only that move is asked.
    await page.getByRole('button', { name: T.again }).click();
    await expectCounter(page, 0, 1);
    const again = await answer(drill);
    expect(again.key).toBe(missed.key);
    await expect(page.getByText(score(1, 1))).toBeVisible();
    await expect(page.getByText(T.allRight)).toBeVisible();

    // Done goes back to the repertoire; Today still has nothing due.
    await page.getByRole('link', { name: T.done, exact: true }).click();
    await expect(page).toHaveURL(/\/repertoires\/[0-9a-f-]{36}/);
    await page.goto('/');
    await expect(
      today(page, en).getByText(en.training.today.nothingDue, { exact: true }),
    ).toBeVisible();
    expect(
      (await storedReviews(email)).filter((r) => r.due.getTime() <= Date.now()),
    ).toEqual([]);
  },
);
