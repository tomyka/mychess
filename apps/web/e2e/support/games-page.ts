// The Games section (#434) as a person uses it, for games.spec.ts: My games'
// list and filters, Add games with its summary, and a game's board.
import { expect, type Locator, type Page } from '@playwright/test';
import { en, format } from './journey';

const t = en.games;

/** What a person adds: a PGN file or pasted text, and which side they were. */
export type Source =
  { readonly file: string; readonly pgn: string } | { readonly paste: string };

export type Choice = 'auto' | 'white' | 'black';

/**
 * An ICU `{count, plural, one {…} other {…}}` message as it reads for
 * `count`: the catalogue's own words, so a reworded message needs no change here.
 */
export function plural(message: string, count: number): string {
  const form = count === 1 ? 'one' : 'other';
  const match = new RegExp(`${form} \\{([^}]*)\\}`).exec(message);
  const text = match?.[1];
  if (text === undefined) throw new Error(`no ${form} form in: ${message}`);
  // ICU writes the number with its grouping: 4,997.
  return text.replace('#', count.toLocaleString('en'));
}

/** The summary section an upload leaves under the form. */
export const summary = (page: Page): Locator =>
  page.getByRole('region', { name: t.import.summaryTitle, exact: true });

/**
 * The rows of My games, newest first: the list's items on a phone, the
 * table's body rows from md (#484); the other layout is hidden, so only
 * one of the two is ever found.
 */
export const rows = (page: Page): Locator => {
  const main = page.getByRole('main');
  return main
    .getByRole('listitem')
    .or(main.getByRole('table').locator('tbody').getByRole('row'));
};

/** The Add games sheet (#484). */
export const addSheet = (page: Page): Locator =>
  page.getByRole('dialog', { name: t.addSheet.title });

/** Opens the Add games sheet from My games' title row, unless it is open. */
export async function openAddSheet(page: Page): Promise<Locator> {
  const sheet = addSheet(page);
  if (!(await sheet.isVisible())) {
    await page.getByRole('button', { name: t.add, exact: true }).click();
  }
  await expect(sheet).toBeVisible();
  return sheet;
}

/** Closes the Add games sheet. */
export async function closeAddSheet(page: Page): Promise<void> {
  const sheet = addSheet(page);
  await sheet
    .getByRole('button', { name: t.addSheet.close, exact: true })
    .click();
  await expect(sheet).toBeHidden();
}

/**
 * Sets one of My games' filters (#484): in the Filters sheet on a phone,
 * the inline select from md, which applies at once.
 */
export async function filterBy(
  page: Page,
  label: string,
  value: string,
): Promise<void> {
  // "Filters", or "Filters (2)" with some set.
  const sheetButton = page.getByRole('button', {
    name: new RegExp(`^${t.filters.button}( \\(\\d+\\))?$`),
  });
  if (await sheetButton.isVisible()) {
    await sheetButton.click();
    const sheet = page.getByRole('dialog', { name: t.filters.title });
    await sheet.getByLabel(label, { exact: true }).selectOption(value);
    await sheet
      .getByRole('button', { name: t.filters.apply, exact: true })
      .click();
    await expect(sheet).toBeHidden();
    return;
  }
  await page
    .getByRole('main')
    .getByLabel(label, { exact: true })
    .selectOption(value);
}

/** Searches My games for `text`. */
export async function search(page: Page, text: string): Promise<void> {
  const box = page.getByRole('searchbox', { name: t.search.label });
  await box.fill(text);
  await box.press('Enter');
}

/** Adds games on the Add games page and presses the button. */
export async function addGames(
  page: Page,
  source: Source,
  choice: Choice,
): Promise<void> {
  if ('file' in source) {
    await page.getByLabel(t.import.file, { exact: true }).setInputFiles({
      name: source.file,
      mimeType: 'text/plain',
      buffer: Buffer.from(source.pgn, 'utf8'),
    });
  } else {
    await page.getByLabel(t.import.paste, { exact: true }).fill(source.paste);
  }
  await page.getByRole('radio', { name: sideLabel(choice) }).check();
  await page
    .getByRole('button', { name: t.import.submit, exact: true })
    .click();
}

/** The label of a side choice, as the form writes it. */
function sideLabel(choice: Choice): string {
  return choice === 'auto' ? t.import.auto : t.import[choice];
}

/** That the summary counts `added` new games and `duplicates` stored ones. */
export async function expectCounts(
  page: Page,
  counts: { readonly added: number; readonly duplicates: number },
): Promise<void> {
  const result = summary(page);
  await expect(
    result.getByText(plural(t.import.added, counts.added), { exact: true }),
  ).toBeVisible();
  await expect(
    result.getByText(plural(t.import.duplicates, counts.duplicates), {
      exact: true,
    }),
  ).toBeVisible();
}

/** The summary's line for a game it did not store (a sentence as written). */
export function notStoredLine(
  game: number,
  players: { readonly white: string; readonly black: string },
  reason: string,
): string {
  return format(t.import.notStoredNamed, {
    game: String(game),
    ...players,
    reason,
  });
}

/** The row of My games for the game against `opponent`. */
export const rowAgainst = (page: Page, opponent: string): Locator =>
  rows(page).filter({ hasText: opponent });

/** The step button of the game page called `name`. */
export const step = (page: Page, name: string): Locator =>
  page.getByRole('button', { name, exact: true });

/** The move the game's list marks as current. */
export const currentMove = (page: Page): Locator =>
  page
    .getByRole('list', { name: t.game.moves, exact: true })
    .locator('[aria-current="true"]');
