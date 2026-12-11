// The pace (R-301 to R-303) as a player meets it: chosen on the welcome
// screen it sets the budget and the break interval, and a Gentle session
// offers its break after 5 Reviews (spec 2026-12-09, E2E list).
import { expect } from '@playwright/test';
import {
  en,
  expectGreeting,
  freshEmail,
  newOnboardedAccount,
  signIn,
  test,
} from './support/journey';
import { importRepertoire } from './support/assignments';
import {
  fakeLichessReachable,
  serveRating,
} from './support/fake-lichess-client';
import { linkLichess, removeLichessTestAccount } from './support/lichess-db';
import { seedAnswers, seedDue } from './support/training-db';
import {
  answer,
  doneHeading,
  drillToDone,
  expectCounter,
  ownKeys,
  type Drill,
} from './support/training';
import { BACKLOG, BACKLOG_PGN, backlog, stat } from './support/training-cast';
import { SETTINGS_SCREEN, openScreen } from './support/settings';
import { expectDue, startTodayReview } from './support/today';

/** A pace's radio on the welcome screen, by its name. */
const paceRadio = (page: Parameters<typeof signIn>[0], name: string) =>
  page.getByRole('radio', { name: new RegExp(`^${name}`) });

/** In settings, what the training fields hold: the budget and the break interval. */
async function savedLimits(
  page: Parameters<typeof signIn>[0],
): Promise<{ budget: string; every: string }> {
  const section = await openScreen(page, SETTINGS_SCREEN.training);
  return {
    budget: await section
      .getByLabel(en.training.settings.reviewBudgetLabel, { exact: true })
      .inputValue(),
    every: await section
      .getByLabel(en.training.settings.breakEveryLabel, { exact: true })
      .inputValue(),
  };
}

test('a pace chosen on the welcome screen is saved as its numbers', async ({
  page,
  request,
}) => {
  await signIn(page, request, en, freshEmail());
  await expect(page).toHaveURL(/\/welcome$/);
  await page.getByRole('textbox').fill('Rokas Petrauskas');
  await paceRadio(page, en.training.settings.pace.gentle.name).check();
  await page.getByRole('button', { name: en.onboarding.submit }).click();
  await expect(page).toHaveURL(/\/$/);
  await expectGreeting(page, en, 'Rokas Petrauskas');
  expect(await savedLimits(page)).toEqual({ budget: '10', every: '5' });
});

test('skipping the pace choice keeps Steady', async ({ page, request }) => {
  await newOnboardedAccount(page, request, 'Rokas Petrauskas');
  expect(await savedLimits(page)).toEqual({ budget: '20', every: '10' });
});

test('a linked Lichess rating suggests a pace, which the player may change', async ({
  page,
  request,
}) => {
  test.skip(
    !(await fakeLichessReachable()),
    'the fake Lichess server is not reachable: the app under test is external and not pointed at it',
  );
  const email = freshEmail();
  // Lichess ids are lower case; one per run, as a link is one per id.
  const lichessId = `e2e${Math.random().toString(36).slice(2, 10)}`;
  await signIn(page, request, en, email);
  await expect(page).toHaveURL(/\/welcome$/);
  try {
    await linkLichess(email, lichessId);
    await serveRating(lichessId, 2100);
    await page.reload();
    // 2100 is Intensive (R-306): ticked and named, not yet saved.
    const intensive = paceRadio(page, en.training.settings.pace.intensive.name);
    await expect(intensive).toBeChecked();
    await expect(
      page.getByText(en.onboarding.pace.suggestedHint),
    ).toBeVisible();
    await page.getByRole('textbox').fill('Dovydas Jankauskas');
    await page.getByRole('button', { name: en.onboarding.submit }).click();
    await expect(page).toHaveURL(/\/$/);
    expect(await savedLimits(page)).toEqual({ budget: '40', every: '10' });
  } finally {
    await removeLichessTestAccount(email);
  }
});

test('Gentle: a break after 5 Reviews, Keep going, then done at 10', async ({
  page,
  request,
  isMobile,
}) => {
  test.setTimeout(240_000);
  const email = freshEmail();
  await signIn(page, request, en, email);
  await page.getByRole('textbox').fill('Rokas Petrauskas');
  await paceRadio(page, en.training.settings.pace.gentle.name).check();
  await page.getByRole('button', { name: en.onboarding.submit }).click();
  await expect(page).toHaveURL(/\/$/);
  await importRepertoire(page, en, {
    file: BACKLOG_PGN,
    side: 'white',
    name: BACKLOG,
  });
  await seedDue(email, ownKeys(backlog).slice(0, 30));
  const drill: Drill = { page, messages: en, books: [backlog], isMobile };
  await page.goto('/');
  // Gentle's budget is 10 of the 30 waiting (R-300).
  await expectDue(page, en, 10);
  await startTodayReview(page, en);
  await expectCounter(page, 0, 10);
  for (let i = 0; i < 5; i += 1) await answer(drill);
  // The break is offered after 5 Reviews (R-303).
  await expect(
    page.getByRole('heading', { name: en.training.break.title }),
  ).toBeVisible();
  await expect(page.getByText('5 moves reviewed so far.')).toBeVisible();
  await page.getByRole('button', { name: en.training.break.keepGoing }).click();
  expect(await drillToDone(drill)).toHaveLength(5);
  await expect(doneHeading(page, en)).toBeVisible();
  await expect(stat(page, en.training.done.reviewed)).toHaveText('10');
});

/** A week of easy answers on Steady (R-307): 20 a day, 19 of them right, seven days running. */
async function seedEasyWeek(email: string): Promise<void> {
  const days = [1, 2, 3, 4, 5, 6, 7];
  await seedAnswers(
    email,
    days.flatMap((daysAgo) => [
      { daysAgo, kind: 'pass' as const, count: 19 },
      { daysAgo, kind: 'lapse' as const, count: 1 },
    ]),
  );
}

const hintCard = (page: Parameters<typeof signIn>[0]) =>
  page.getByRole('region', { name: en.training.today.paceHint.up });

test('an easy week suggests the next pace up, and taking it sets its numbers', async ({
  page,
  request,
}) => {
  const email = await newOnboardedAccount(page, request, 'Rokas Petrauskas');
  await seedEasyWeek(email);
  await page.goto('/');
  await expect(hintCard(page)).toBeVisible();
  await expect(page.getByText(en.training.today.paceHint.easy)).toBeVisible();
  await page.getByRole('button', { name: 'Switch to Intensive' }).click();
  await expect(hintCard(page)).toHaveCount(0);
  expect(await savedLimits(page)).toEqual({ budget: '40', every: '10' });
  // Taking it starts a quiet week: no new suggestion on the way back.
  await page.goto('/');
  await expect(page.getByText(en.training.today.paceHint.dismiss)).toHaveCount(
    0,
  );
});

test('Not now sets the suggestion aside for a week and changes nothing', async ({
  page,
  request,
}) => {
  const email = await newOnboardedAccount(page, request, 'Rokas Petrauskas');
  await seedEasyWeek(email);
  await page.goto('/');
  await page
    .getByRole('button', { name: en.training.today.paceHint.dismiss })
    .click();
  await expect(hintCard(page)).toHaveCount(0);
  await page.reload();
  await expect(hintCard(page)).toHaveCount(0);
  expect(await savedLimits(page)).toEqual({ budget: '20', every: '10' });
});

test('a player with no week of answers is not offered a pace', async ({
  page,
  request,
}) => {
  await newOnboardedAccount(page, request, 'Rokas Petrauskas');
  await expect(page.getByText(en.training.today.paceHint.dismiss)).toHaveCount(
    0,
  );
});
