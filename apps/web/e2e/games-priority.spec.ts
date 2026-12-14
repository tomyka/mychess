// Real games set what is reviewed first (#498, R-315): Rokas has three
// Italian moves due, the first move the most overdue. He uploads a game of
// yesterday where he played 3. Bb5 instead of his 3. Bc4: Today says the due
// moves come from his games, and his review asks 3. Bc4 first.
import { expect } from '@playwright/test';
import { fixture, importRepertoire } from './support/assignments';
import { addGames, expectCounts } from './support/games-page';
import { en, format, newOnboardedAccount, test } from './support/journey';
import { seedDue } from './support/training-db';
import { answer, bookOf, keyAfter, type Drill } from './support/training';
import { startTodayReview, today } from './support/today';

const ITALIAN = 'Itališkoji';
const ITALIAN_PGN = fixture('italiskoji.pgn');
const book = bookOf(ITALIAN_PGN, 'white', ITALIAN);

const E4 = keyAfter(book, [], 'e4');
const NF3 = keyAfter(book, ['e4', 'e5'], 'Nf3');
const BC4 = keyAfter(book, ['e4', 'e5', 'Nf3', 'Nc6'], 'Bc4');

/** Rokas's game of yesterday (UTC): 3. Bb5 where his repertoire plays 3. Bc4. */
function yesterdaysGame(): string {
  const day = new Date(Date.now() - 86_400_000)
    .toISOString()
    .slice(0, 10)
    .replaceAll('-', '.');
  return [
    '[Event "Klubo turnyras"]',
    '[White "Rokas Petrauskas"]',
    '[Black "Jonas"]',
    `[Date "${day}"]`,
    `[UTCDate "${day}"]`,
    '[UTCTime "18:00:00"]',
    '[Result "1-0"]',
    '',
    '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 1-0',
  ].join('\n');
}

test(
  'an uploaded game with a mistake makes that move first in Today’s review',
  { tag: '@mobile' },
  async ({ page, request, isMobile }) => {
    test.setTimeout(120_000);
    const email = await newOnboardedAccount(page, request, 'Rokas Petrauskas');
    await importRepertoire(page, en, {
      file: ITALIAN_PGN,
      side: 'white',
      name: ITALIAN,
    });
    // Without games, 1. e4 is asked first: the most overdue (R-300).
    await seedDue(email, [E4, NF3, BC4]);

    await page.goto('/games/import');
    await addGames(page, { paste: yesterdaysGame() }, 'white');
    await expectCounts(page, { added: 1, duplicates: 0 });

    await page.goto('/');
    // The mistake and the two positions the game reached: all three due.
    await expect(
      today(page, en).getByText(
        format(en.training.today.fromGames, { count: '3' }),
        { exact: false },
      ),
    ).toBeVisible();
    await startTodayReview(page, en);
    const drill: Drill = { page, messages: en, books: [book], isMobile };
    const first = await answer(drill);
    expect(`${first.key}|${first.move.san}`).toBe(BC4);
  },
);
