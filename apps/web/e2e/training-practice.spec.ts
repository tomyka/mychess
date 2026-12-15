// R-320 (#504): practice a repertoire any time. Rokas learns the Giuoco
// Pianissimo, so nothing is due, then practises the whole Italian from its
// page: a right answer is not graded and leaves Today as it was; a wrong
// one is a Lapse that makes the move due now.
import { expect, type Page } from '@playwright/test';
import { en, test } from './support/journey';
import { loggedResults, storedReviews } from './support/training-db';
import { answer, expectCounter, type Drill } from './support/training';
import {
  italian,
  learnPianissimo,
  rokasWithItalian,
} from './support/training-cast';
import { expectDue, today } from './support/today';

/** From the done summary, back to the repertoire's page, and into Practice. */
async function startPractice(page: Page): Promise<void> {
  await page.getByRole('link', { name: en.training.done.done }).click();
  await page
    .getByRole('link', { name: en.repertoires.summary.practice, exact: true })
    .click();
  await expect(page).toHaveURL(/\/training\?mode=practice&r=[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    en.training.title.practice,
  );
  // Every learned move of the repertoire, though none is due.
  await expectCounter(page, 0, 8);
}

/** Today, which says nothing is due. */
async function expectNothingDue(page: Page): Promise<void> {
  await page.goto('/');
  await expect(
    today(page, en).getByText(en.training.today.nothingDue, { exact: true }),
  ).toBeVisible();
}

test(
  'R-320: with nothing due Rokas practises his Italian: a right answer changes nothing, a wrong one makes the move due',
  { tag: '@mobile' },
  async ({ page, request, isMobile }) => {
    test.setTimeout(180_000);
    const email = await rokasWithItalian(page, request);
    const drill: Drill = { page, messages: en, books: [italian], isMobile };
    await learnPianissimo(drill);
    const learned = await storedReviews(email);
    await startPractice(page);

    // A right answer: no result sent, no Review changed, Today unchanged.
    await answer(drill);
    await expectCounter(page, 1, 8);
    await expectNothingDue(page);
    expect((await loggedResults(email)).map((r) => r.kind)).toEqual(
      Array.from({ length: 8 }, () => 'tracked'),
    );
    expect(await storedReviews(email)).toEqual(expect.arrayContaining(learned));

    // A wrong answer: the arrow, the move replayed, and the Lapse recorded.
    await page.goBack();
    await expectCounter(page, 0, 8);
    const missed = await answer(drill, 'wrong');
    await expect(page.getByText(en.training.review.lapse)).toBeVisible();
    const replay = await answer(drill);
    expect(replay.key).toBe(missed.key);
    // A Review is keyed by its move: the position and the move played there.
    const missedMove = `${missed.key}|${missed.move.san}`;
    await expect(async () => {
      const results = await loggedResults(email);
      expect(
        results.filter((r) => r.kind !== 'tracked').map((r) => r.move_key),
      ).toEqual([missedMove]);
    }).toPass({ timeout: 10_000 });

    // That move, and only it, is due now: Today counts one review.
    await page.goto('/');
    await expectDue(page, en, 1);
    const due = (await storedReviews(email)).filter(
      (r) => r.due.getTime() <= Date.now(),
    );
    expect(due.map((r) => r.move_key)).toEqual([missedMove]);
  },
);
