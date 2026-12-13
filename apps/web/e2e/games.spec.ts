import { expect, type Page } from '@playwright/test';
import { readGames } from '@mychess/chess';
import {
  AS_BLACK,
  AS_WHITE,
  FILE_PGN,
  PASTED_PGN,
  PLAYER,
  STRANGERS,
} from './support/games-fixture';
import {
  addGames,
  currentMove,
  expectCounts,
  filterBy,
  notStoredLine,
  openAddSheet,
  plural,
  rowAgainst,
  rows,
  search,
  step,
  summary,
} from './support/games-page';
import { en, format, newOnboardedAccount, test } from './support/journey';
import { mainNav, openTab } from './support/nav';

// My games (#434, docs/personas/u1400.md): Rokas adds games from a PGN file
// and by pasting, finds them listed newest first, filters, steps through one,
// turns its side and deletes; Players, once Opponents under Games, is a tab
// of its own (R-309).

const t = en.games;

/** The three games, newest date first, as My games lists them. */
const NEWEST_FIRST = [STRANGERS, AS_BLACK, AS_WHITE];

/**
 * The opponent of `game` from the side Rokas has it stored under: the
 * strangers' game was added as White, the other two by his name.
 */
const opponentOf = (game: typeof AS_WHITE): string =>
  game === STRANGERS || game.white === PLAYER ? game.black : game.white;

test('the fixture games are legal and read whole', () => {
  for (const pgn of [FILE_PGN, PASTED_PGN]) {
    const read = readGames(pgn);
    if (!read.ok) throw new Error(read.refusal.reason);
    expect(read.value.skipped).toEqual([]);
  }
});

/**
 * The empty My games, then Add games from the title row's sheet (#484):
 * Upload a PGN file lands on Add games with the file input focused.
 */
async function openEmptyAddGames(page: Page): Promise<void> {
  await openTab(page, en, 'games');
  await expect(page).toHaveURL(/\/games$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(t.title);
  await expect(page.getByText(t.empty, { exact: true })).toBeVisible();
  await expect(
    page.getByRole('searchbox', { name: t.search.label }),
  ).toHaveCount(0);
  const sheet = await openAddSheet(page);
  await expect(
    sheet.getByRole('link', { name: t.importLichess.connect, exact: true }),
  ).toBeVisible();
  await sheet.getByRole('link', { name: t.addSheet.file, exact: true }).click();
  await expect(page).toHaveURL(/\/games\/import\?from=file$/);
  await expect(page.getByLabel(t.import.file, { exact: true })).toBeFocused();
}

/** Two uploads of one file: stored the first time, then all duplicates. */
async function addFileTwice(page: Page): Promise<void> {
  const file = { file: 'my-games.pgn', pgn: FILE_PGN };
  await addGames(page, file, 'auto');
  await expectCounts(page, { added: 2, duplicates: 0 });
  await page.getByRole('button', { name: t.import.more, exact: true }).click();
  await addGames(page, file, 'auto');
  await expectCounts(page, { added: 0, duplicates: 2 });
  await page.getByRole('button', { name: t.import.more, exact: true }).click();
}

/** A game of strangers: Auto stores nothing and says why; White stores it. */
async function addStrangers(page: Page): Promise<void> {
  await addGames(page, { paste: PASTED_PGN }, 'auto');
  await expectCounts(page, { added: 0, duplicates: 0 });
  const result = summary(page);
  await expect(
    result.getByRole('heading', { name: t.import.notStoredTitle }),
  ).toBeVisible();
  await expect(
    result.getByText(notStoredLine(1, STRANGERS, en.game.sideUnknown), {
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole('button', { name: t.import.more, exact: true }).click();
  await addGames(page, { paste: PASTED_PGN }, 'white');
  await expectCounts(page, { added: 1, duplicates: 0 });
  // The cap is 5,000 games a player (spec, #434): 3 stored, 4,997 left.
  await expect(
    result.getByText(plural(t.import.slotsLeft, 4997), { exact: true }),
  ).toBeVisible();
}

/**
 * The three rows, newest first; a search by opponent (#484); the Black
 * filter, kept with the search and counted; Clear filters; the Played
 * filter (#486); the Speed filter (R-313).
 */
async function listAndFilter(page: Page): Promise<void> {
  await page.getByRole('link', { name: t.import.view, exact: true }).click();
  await expect(page).toHaveURL(/\/games$/);
  await expect(rows(page)).toHaveCount(3);
  for (const [index, game] of NEWEST_FIRST.entries()) {
    await expect(rows(page).nth(index)).toContainText(opponentOf(game));
  }
  // Each row's speed as an icon (R-312): from the TimeControl tag, else
  // classical over the board and unknown online.
  for (const [game, speed] of [
    [STRANGERS, t.speed.unknown],
    [AS_BLACK, t.speed.rapid],
    [AS_WHITE, t.speed.classical],
  ] as const) {
    await expect(
      rowAgainst(page, opponentOf(game)).getByRole('img', {
        name: speed,
        exact: true,
      }),
    ).toBeVisible();
  }
  await expect(page.getByRole('main').getByRole('status')).toHaveText(
    format(t.shown, { shown: '3', total: '3' }),
  );

  await search(page, opponentOf(AS_WHITE));
  await expect(rows(page)).toHaveCount(1);
  await expect(rowAgainst(page, opponentOf(AS_WHITE))).toHaveCount(1);
  await search(page, '');
  await expect(page).toHaveURL(/\/games$/);
  await expect(rows(page)).toHaveCount(3);

  await filterBy(page, t.filters.side, 'black');
  await expect(page).toHaveURL(/\/games\?side=black$/);
  await expect(rows(page)).toHaveCount(1);
  await expect(rowAgainst(page, opponentOf(AS_BLACK))).toHaveCount(1);
  await expect(page.getByRole('main').getByRole('status')).toHaveText(
    `${format(t.shown, { shown: '1', total: '1' })} · ${t.filters.black}`,
  );
  await page.getByRole('link', { name: t.filters.clear, exact: true }).click();
  await expect(page).toHaveURL(/\/games$/);
  await expect(rows(page)).toHaveCount(3);

  // Online or over the board (#486): the pasted game's Site is a Lichess game.
  await filterBy(page, t.filters.played, 'online');
  await expect(page).toHaveURL(/\/games\?played=online$/);
  await expect(rows(page)).toHaveCount(1);
  await expect(rowAgainst(page, opponentOf(STRANGERS))).toHaveCount(1);
  await filterBy(page, t.filters.played, 'otb');
  await expect(rows(page)).toHaveCount(2);
  await page.getByRole('link', { name: t.filters.clear, exact: true }).click();
  await expect(rows(page)).toHaveCount(3);
  await filterBySpeed(page);
  await filterBy(page, t.filters.side, 'black');
  await expect(rows(page)).toHaveCount(1);
}

/** The speed filter (R-313): the speeds the games have, kept in the URL. */
async function filterBySpeed(page: Page): Promise<void> {
  await filterBy(page, t.filters.speed, 'rapid');
  await expect(page).toHaveURL(/\/games\?speed=rapid$/);
  await expect(rows(page)).toHaveCount(1);
  await expect(rowAgainst(page, opponentOf(AS_BLACK))).toHaveCount(1);
  await expect(page.getByRole('main').getByRole('status')).toHaveText(
    `${format(t.shown, { shown: '1', total: '1' })} · ${t.speed.rapid}`,
  );
  await filterBy(page, t.filters.speed, 'unknown');
  await expect(rows(page)).toHaveCount(1);
  await expect(rowAgainst(page, opponentOf(STRANGERS))).toHaveCount(1);
  await page.getByRole('link', { name: t.filters.clear, exact: true }).click();
  await expect(rows(page)).toHaveCount(3);
}

/** The game on a board: two steps (button, then key), the second move marked. */
async function stepThroughGame(page: Page): Promise<void> {
  await rowAgainst(page, opponentOf(AS_BLACK)).click();
  await expect(page).toHaveURL(/\/games\/[0-9a-f-]{36}$/);
  await expect(page.getByLabel(en.games.game.boardLabel)).toBeVisible();
  await expect(step(page, t.game.previous)).toBeDisabled();
  await step(page, t.game.next).click();
  await expect(currentMove(page)).toHaveText('1. d4');
  await page.keyboard.press('ArrowRight');
  await expect(currentMove(page)).toHaveText('d5');
  await expect(currentMove(page)).toHaveAttribute('aria-current', 'true');
  await step(page, t.game.start).click();
  await expect(currentMove(page)).toHaveCount(0);
}

/** Which side Rokas had, and where the game was played: shown, switched, shown again. */
async function switchSide(page: Page): Promise<void> {
  const played = (side: string): string => format(t.game.side, { side });
  const switchTo = (side: string): string => format(t.game.flipTo, { side });
  await expect(
    page.getByText(played(t.row.asBlack), { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: switchTo(t.row.asWhite), exact: true })
    .click();
  await expect(
    page.getByText(played(t.row.asWhite), { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: switchTo(t.row.asBlack), exact: true }),
  ).toBeVisible();

  // Where it was played (#486): over the board, marked online.
  await expect(page.getByText(t.game.playedOtb, { exact: true })).toBeVisible();
  await page
    .getByRole('button', { name: t.game.markOnline, exact: true })
    .click();
  await expect(
    page.getByText(t.game.playedOnline, { exact: true }),
  ).toBeVisible();
}

/** Delete the game on the page, confirm, and land on My games. */
async function deleteGame(page: Page): Promise<void> {
  await page.getByRole('button', { name: t.game.delete, exact: true }).click();
  await expect(
    page.getByText(t.game.confirmDelete, { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: t.game.confirm, exact: true }).click();
  await expect(page).toHaveURL(/\/games$/);
}

/** Every game still listed is opened and deleted, so nothing is left behind. */
async function deleteAll(page: Page, stored: number): Promise<void> {
  await expect(rows(page)).toHaveCount(stored);
  for (let left = stored; left > 0; left -= 1) {
    await rows(page).first().click();
    await deleteGame(page);
    await expect(rows(page)).toHaveCount(left - 1);
  }
  await expect(page.getByText(t.empty, { exact: true })).toBeVisible();
}

test(
  'U1: Rokas adds, lists, filters, plays through, turns and deletes his games, and finds Players as its own tab',
  { tag: '@mobile' },
  async ({ page, request }) => {
    test.setTimeout(240_000);
    await newOnboardedAccount(page, request, PLAYER);
    await openEmptyAddGames(page);
    await addFileTwice(page);
    await addStrangers(page);
    await listAndFilter(page);
    await stepThroughGame(page);
    await switchSide(page);
    await deleteGame(page);
    await expect(rows(page)).toHaveCount(2);

    // Games has no switch any more: Players is a tab (R-309), and the old
    // addresses of the FIDE ID search lead there.
    await expect(page.getByRole('link', { name: t.mine })).toHaveCount(0);
    await openTab(page, en, 'players');
    await expect(page).toHaveURL(/\/players$/);
    for (const old of ['/fide', '/games/opponents']) {
      await page.goto(old);
      await expect(page).toHaveURL(/\/players$/);
    }
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      en.fide.title,
    );
    await expect(
      mainNav(page, en).getByRole('link', { name: en.nav.players }),
    ).toHaveAttribute('aria-current', 'page');

    await openTab(page, en, 'games');
    await deleteAll(page, 2);
  },
);
