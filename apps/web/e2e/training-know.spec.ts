// S6 journeys (plan Task D3), Dovydas's Catalans (docs/personas/
// 2000plus.md): D-M1-3 "I know this" on every chapter, and D-M1-7 the
// "two answers" notice between his main Catalan and his 8.a4 system
// (R-54), in English. The 7...a6 Reviews are seeded due in the database
// (support/training-db.ts), as the suite has no clock to move.
import { expect } from '@playwright/test';
import { importRepertoire } from './support/assignments';
import { openMoveField } from './support/board';
import { en, format, newOnboardedAccount, test } from './support/journey';
import { seedDue, storedReviews } from './support/training-db';
import {
  answer,
  doneHeading,
  drillToDone,
  expectCounter,
  itemRepertoire,
  keyAfter,
  nextButton,
  ownKeys,
  type Drill,
} from './support/training';
import {
  CATALAN,
  CATALAN_A4,
  CATALAN_A4_PGN,
  CATALAN_PGN,
  catalan,
  catalanA4,
  markChaptersKnown,
  trainLink,
} from './support/training-cast';
import { startTodayReview } from './support/today';

const HOUR = 3_600_000;

/** After 1.d4 Nf6 2.c4 e6 3.g3 d5 4.Bg2 Be7 5.Nf3 O-O 6.O-O dxc4 7.Qc2 a6. */
const AFTER_A6 = [
  ...['d4', 'Nf6', 'c4', 'e6', 'g3', 'd5', 'Bg2', 'Be7'],
  ...['Nf3', 'O-O', 'O-O', 'dxc4', 'Qc2', 'a6'],
];

/** Each Catalan's other repertoire, and the move it plays after 7...a6. */
const OTHER = new Map([
  [CATALAN, { name: CATALAN_A4, move: 'a4' }],
  [CATALAN_A4, { name: CATALAN, move: 'Qxc4' }],
]);

test('D-M1-3: Dovydas marks the Catalan chapters known: nothing to learn, reviews tomorrow', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const email = await newOnboardedAccount(page, request, 'Dovydas Jankauskas');
  const url = await importRepertoire(page, en, {
    file: CATALAN_PGN,
    side: 'white',
    name: CATALAN,
  });
  await expect(trainLink(page, en, 'learn', 10)).toBeVisible();
  const counts = await markChaptersKnown(page, en);
  // Every own move, each counted once, confirmed with its count (R-147).
  expect(counts).toHaveLength(4);
  expect(counts.reduce((a, b) => a + b, 0)).toBe(ownKeys(catalan).length);
  await page.goto(url);
  await expect(
    page.getByRole('heading', { level: 1, name: CATALAN }),
  ).toBeVisible();
  // Nothing to learn or review today: the summary line offers neither
  // Review nor Learn, with any count (R-142, R-62).
  const s = en.repertoires.summary;
  for (const message of [s.review, s.learnToday]) {
    const [before = '', after = ''] = message.split('{count}');
    await expect(
      page.getByRole('link', { name: new RegExp(`^${before}\\d+${after}$`) }),
    ).toHaveCount(0);
  }
  // The training page scoped to it says so for each mode.
  const id = /\/repertoires\/([0-9a-f-]{36})/.exec(url)?.[1] ?? '';
  await page.goto(`/training?mode=learn&r=${id}`);
  await expect(
    page.getByRole('heading', { name: en.training.empty.nothingLeft.title }),
  ).toBeVisible();
  await page.goto(`/training?mode=review&r=${id}`);
  await expect(
    page.getByRole('heading', { name: en.training.empty.nothingDue.title }),
  ).toBeVisible();
  // "Next review: tomorrow at HH:MM" (R-58: the first review is tomorrow),
  // never "in 24 h": what would round to 24 h is a day (#330 UX sign-off).
  // The stored due times check R-58.
  const tomorrow = format(en.training.when.tomorrow, { time: '' }).trim();
  await expect(
    page.getByText(
      format(en.training.empty.nothingDue.next, { when: tomorrow }),
    ),
  ).toBeVisible();
  const reviews = await storedReviews(email);
  expect(reviews).toHaveLength(ownKeys(catalan).length);
  for (const review of reviews) {
    expect(review.skipped_at).not.toBeNull();
    const wait = review.due.getTime() - Date.now();
    expect(wait).toBeGreaterThan(23 * HOUR);
    expect(wait).toBeLessThan(25 * HOUR);
  }
});

test('D-M1-7: reviewing both Catalans at 7...a6 shows the two-answers notice after each answer; each expects its own move', async ({
  page,
  request,
  isMobile,
}) => {
  test.setTimeout(180_000);
  const email = await newOnboardedAccount(page, request, 'Dovydas Jankauskas');
  for (const [file, name] of [
    [CATALAN_PGN, CATALAN],
    [CATALAN_A4_PGN, CATALAN_A4],
  ] as const)
    await importRepertoire(page, en, { file, side: 'white', name });
  await seedDue(email, [
    keyAfter(catalan, AFTER_A6, 'Qxc4'),
    keyAfter(catalanA4, AFTER_A6, 'a4'),
  ]);
  const drill: Drill = {
    page,
    messages: en,
    books: [catalan, catalanA4],
    isMobile,
  };
  await page.goto('/');
  await startTodayReview(page, en);
  await expectCounter(page, 0, 2);
  const notice = page.getByRole('note');
  const seen: string[] = [];
  for (let i = 0; i < 2; i += 1) {
    // Two repertoires: titled as today's review, the item's under it (R-224).
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      en.training.title.review,
    );
    const title = await itemRepertoire(page, en);
    const other = OTHER.get(title);
    if (other === undefined) throw new Error(`asked in "${title}"`);
    // Never before the answer, so it cannot hint (#330 decision 4).
    await expect(notice).toHaveCount(0);
    const sentence = format(en.training.twoAnswers.other, other);
    if (i === 1) {
      // The other repertoire's move is a lapse here: the item expects
      // its own repertoire's move, and the notice shows with the arrow.
      const field = await openMoveField(page, en);
      await field.fill(other.move);
      await field.press('Enter');
      await expect(page.getByText(en.training.review.lapse)).toBeVisible();
      await expect(notice).toHaveText(sentence);
    }
    const asked = await answer(drill);
    expect(asked.book).toBe(title);
    // After the right answer: one sentence, held until Next (R-174).
    await expect(notice).toHaveText(sentence);
    await nextButton(drill).click();
    seen.push(title);
    if (i === 0)
      await expect.poll(() => itemRepertoire(page, en)).not.toBe(title);
  }
  expect(new Set(seen)).toEqual(new Set([CATALAN, CATALAN_A4]));
  // R-78 (#319): the lapsed item comes back in the session, still in its
  // own repertoire and expecting its own move, until it sticks.
  await expect(page.getByText(en.training.review.again)).toBeVisible();
  const repeats = await drillToDone(drill);
  expect(repeats.length).toBeGreaterThan(0);
  expect(new Set(repeats.map((a) => a.book))).toEqual(new Set([seen[1]]));
  await expect(doneHeading(page, en)).toBeVisible();
});
