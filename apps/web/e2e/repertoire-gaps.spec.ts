// Gaps from your games (#516, R-323): Rokas's Italian answers 2... Nc6 and
// 2... Nf6 after 1. e4 e5 2. Nf3. He uploads two games of yesterday where
// his opponents played 2... d6 instead. His repertoire page lists that gap
// with its two games, and "Add a line" opens the builder at the position
// with 2... d6 played, for him to add his answer.
import { expect } from '@playwright/test';
import { fixture, importRepertoire } from './support/assignments';
import { addGames, expectCounts, plural } from './support/games-page';
import { en, newOnboardedAccount, test } from './support/journey';

const ITALIAN = 'Itališkoji';
const ITALIAN_PGN = fixture('italiskoji.pgn');
const t = en.repertoires.gaps;

/** Two games of yesterday (UTC) where Rokas met 2... d6 as White. */
function yesterdaysGames(): string {
  const day = new Date(Date.now() - 86_400_000)
    .toISOString()
    .slice(0, 10)
    .replaceAll('-', '.');
  const game = (black: string, hour: string, moves: string) =>
    [
      '[Event "Klubo turnyras"]',
      '[White "Rokas Petrauskas"]',
      `[Black "${black}"]`,
      `[Date "${day}"]`,
      `[UTCDate "${day}"]`,
      `[UTCTime "${hour}:00:00"]`,
      '[Result "1-0"]',
      '',
      `${moves} 1-0`,
    ].join('\n');
  return [
    game('Jonas', '17', '1. e4 e5 2. Nf3 d6 3. d4 exd4 4. Nxd4'),
    game('Ieva', '18', '1. e4 e5 2. Nf3 d6 3. Bc4 Be7 4. d4'),
  ].join('\n\n');
}

test('an opponent move from the player’s games that the repertoire does not answer is a gap to add a line at', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await newOnboardedAccount(page, request, 'Rokas Petrauskas');
  const repertoire = await importRepertoire(page, en, {
    file: ITALIAN_PGN,
    side: 'white',
    name: ITALIAN,
  });

  await page.goto('/games/import');
  await addGames(page, { paste: yesterdaysGames() }, 'white');
  await expectCounts(page, { added: 2, duplicates: 0 });

  // The import lands on its variation; the gaps sit under the variation list.
  await page.goto(new URL(repertoire).pathname);
  await expect(
    page.getByText(plural(t.count, 1), { exact: true }),
  ).toBeVisible();
  const section = page.getByRole('region', { name: t.title, exact: true });
  await expect(section.getByRole('listitem')).toHaveCount(1);
  await expect(section.getByRole('listitem')).toContainText(
    '1. e4 e5 2. Nf3 2... d6',
  );
  await expect(
    section.getByText(plural(t.games, 2), { exact: true }),
  ).toBeVisible();

  await section.getByRole('button', { name: t.addLine, exact: true }).click();
  await expect(
    page.getByRole('switch', { name: en.repertoires.mode.build }),
  ).toHaveAttribute('aria-checked', 'true');
  await expect(
    page.locator('button[aria-current="true"]', { hasText: 'd6' }),
  ).toBeVisible();
});
