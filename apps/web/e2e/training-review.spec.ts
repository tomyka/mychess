// S6 journeys (plan Task D3) over a due backlog: G-M1-4 (Gabija clears 85
// due over two sessions, stopping mid-session), D-M1-5 (Dovydas reviews
// from 150 due) and a dropped connection that loses no result (R-60). The
// backlog is seeded due in the database (support/training-db.ts), as
// the suite has no clock to move; the repertoire is a generated White file
// (fixtures/backlog.pgn), large enough for both backlogs.
import { expect } from '@playwright/test';
import { en, newOnboardedAccount, test } from './support/journey';
import { plural } from './support/repertoires';
import { loggedResults, seedDue } from './support/training-db';
import {
  answer,
  counter,
  doneHeading,
  drillToDone,
  expectCounter,
  ownKeys,
  setTrainingLimits,
  type Drill,
} from './support/training';
import { BACKLOG, BACKLOG_PGN, backlog, stat } from './support/training-cast';
import { expectDue, startTodayReview, today } from './support/today';
import { importRepertoire } from './support/assignments';

/** The break screen's "Stop for today" link. */
const stopForToday = (drill: Drill) =>
  drill.page.getByRole('link', {
    name: drill.messages.training.break.stop,
    exact: true,
  });

test(
  'G-M1-4: Gabija clears 85 due over two sessions, stopping mid-session',
  { tag: '@mobile' },
  async ({ page, request, isMobile }) => {
    test.setTimeout(300_000);
    const email = await newOnboardedAccount(page, request, 'Gabija Navickaitė');
    // The budget is the most reviews a day (R-300): 100 covers all 85.
    await setTrainingLimits(page, en, { reviewBudget: 100 });
    await importRepertoire(page, en, {
      file: BACKLOG_PGN,
      side: 'white',
      name: BACKLOG,
    });
    // The last of the 85 keys is the most overdue: urgency, not line order.
    const due = ownKeys(backlog).slice(0, 85).reverse();
    await seedDue(email, due);
    const drill: Drill = { page, messages: en, books: [backlog], isMobile };
    await page.goto('/');
    await expectDue(page, en, 85);
    await startTodayReview(page, en);
    await expectCounter(page, 0, 85);
    const first = await answer(drill);
    expect(`${first.key}|${first.move.san}`).toBe(due[0]);
    for (let i = 1; i < 30; i += 1) await answer(drill);
    await expectCounter(page, 30, 85);
    // Stop mid-session, straight after the last answer (30 is a break); then reload.
    await stopForToday(drill).click();
    await expect(page).toHaveURL(/\/$/);
    await page.reload();
    await expectDue(page, en, 55);
    await startTodayReview(page, en);
    await expectCounter(page, 0, 55);
    expect(await drillToDone(drill)).toHaveLength(55);
    await page.goto('/');
    await expect(today(page, en)).toContainText(en.training.today.nothingDue);
    const results = await loggedResults(email);
    expect(results).toHaveLength(85);
    expect(new Set(results.map((r) => r.move_key))).toEqual(new Set(due));
  },
);

test('D-M1-5: Dovydas reviews from a backlog of 150: the daily budget of 20, every answer advances', async ({
  page,
  request,
  isMobile,
}) => {
  test.setTimeout(240_000);
  const email = await newOnboardedAccount(page, request, 'Dovydas Jankauskas');
  await importRepertoire(page, en, {
    file: BACKLOG_PGN,
    side: 'white',
    name: BACKLOG,
  });
  await seedDue(email, ownKeys(backlog).slice(0, 150));
  const drill: Drill = { page, messages: en, books: [backlog], isMobile };
  await page.goto('/');
  // Today's share is the default budget of 20; the rest is the backlog (R-300).
  await expectDue(page, en, 20);
  await expect(
    today(page, en).getByText('150 waiting in all. Caught up in about 8 days.'),
  ).toBeVisible();
  await startTodayReview(page, en);
  await expectCounter(page, 0, 20);
  const started = Date.now();
  // Only his own moves are asked (answer reads each as one).
  for (let i = 1; i <= 20; i += 1) {
    await answer(drill);
    if (i < 20) await expectCounter(page, i, 20);
  }
  await expect(doneHeading(page, en)).toBeVisible();
  await expect(stat(page, en.training.done.reviewed)).toHaveText('20');
  test.info().annotations.push({
    type: 'D-M1-5',
    description: `20 answers in ${String(Date.now() - started)} ms`,
  });
  // The budget is spent: the other 130 wait, and there is no Continue.
  await expect(
    page.getByText(
      "Today's reviews are done. 130 more moves are waiting for another day.",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: en.training.done.continue, exact: true }),
  ).toHaveCount(0);
  await expect(async () => {
    expect(await loggedResults(email)).toHaveLength(20);
  }).toPass({ timeout: 10_000 });
  // Raising the budget to 40 gives 20 more today.
  await setTrainingLimits(page, en, { reviewBudget: 40 });
  await page.goto('/');
  await expectDue(page, en, 20);
  await startTodayReview(page, en);
  await expectCounter(page, 0, 20);
  // R-61: a hint marks the piece to move and counts as a lapse.
  await page
    .getByRole('button', { name: en.training.review.hint, exact: true })
    .click();
  await expect(page.getByText(en.training.review.hinted)).toBeVisible();
  await answer(drill);
  // R-223: the hinted move is owed its repeat, so it is not finished yet,
  // and the session still holds 20 moves.
  expect(await counter(page)).toEqual({ done: 0, total: 20 });
  await expect(async () => {
    const results = await loggedResults(email);
    expect(results).toHaveLength(21);
    expect(results.filter((r) => r.kind === 'hint')).toHaveLength(1);
  }).toPass({ timeout: 10_000 });
});

test('a dropped connection loses no result: 3 answers wait offline, then sync (R-60)', async ({
  page,
  context,
  request,
  isMobile,
}) => {
  test.setTimeout(180_000);
  const email = await newOnboardedAccount(page, request, 'Dovydas Jankauskas');
  await importRepertoire(page, en, {
    file: BACKLOG_PGN,
    side: 'white',
    name: BACKLOG,
  });
  await seedDue(email, ownKeys(backlog).slice(0, 5));
  const drill: Drill = { page, messages: en, books: [backlog], isMobile };
  await page.goto('/training?mode=review');
  await expectCounter(page, 0, 5);
  await answer(drill);
  await expect(async () => {
    expect(await loggedResults(email)).toHaveLength(1);
  }).toPass({ timeout: 10_000 });
  await context.setOffline(true);
  for (let i = 0; i < 3; i += 1) await answer(drill);
  await expectCounter(page, 4, 5);
  const banner = page.getByText(
    plural(en.training.sync.unsynced, { count: 3 }),
    { exact: true },
  );
  const retry = page.getByRole('button', { name: en.training.sync.retry });
  await expect(banner).toBeVisible();
  await expect(retry).toBeVisible();
  expect(await loggedResults(email)).toHaveLength(1);
  await context.setOffline(false);
  await expect(banner).toHaveCount(0, { timeout: 15_000 });
  await expect(retry).toHaveCount(0);
  const results = await loggedResults(email);
  expect(results).toHaveLength(4);
  expect(results.every((r) => r.applied && r.kind === 'pass')).toBe(true);
  // After a reload only the one not answered is due.
  await page.reload();
  await expectCounter(page, 0, 1);
});
