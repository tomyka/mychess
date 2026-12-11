import { expect, type Locator, type Page } from '@playwright/test';
import { readGames } from '@mychess/chess';
import { LICHESS_IMPORTED_PERFS, lichessImportWindow } from '@mychess/domain';
import {
  fakeLichessReachable,
  forgetRequests,
  requestsSeen,
  serve,
} from './support/fake-lichess-client';
import {
  addSheet,
  closeAddSheet,
  expectCounts,
  openAddSheet,
  plural,
  rowAgainst,
  rows,
} from './support/games-page';
import { en, newOnboardedAccount, test } from './support/journey';
import {
  clearImportLimit,
  importCursor,
  linkLichess,
  removeLichessTestAccount,
} from './support/lichess-db';
import {
  CHESS960_GAME,
  FIRST_SET,
  LINKED_ID,
  MID_BLITZ,
  NEWER_FIRST,
  NEWER_LAST,
  NEWER_SET,
  OLD_BLITZ,
  OLD_RAPID,
  opponentOf,
} from './support/lichess-games-fixture';
import { openTab } from './support/nav';

// Import from Lichess (#435, docs/personas/u1400.md): Rokas, with his Lichess
// account linked, imports his rated games with one press, then only the new
// ones; a Lichess that is down changes nothing; the press is once a minute.
// The app asks a fake Lichess on this machine (support/fake-lichess-server.ts),
// whose recorded requests show what was asked.

const t = en.games;

/** The query of the newest games request the fake saw. */
async function lastQuery(): Promise<Readonly<Record<string, string>>> {
  const seen = await requestsSeen();
  return seen[seen.length - 1]?.query ?? {};
}

/** The Sync from Lichess button, in the Add games sheet (#484). */
const importButton = (page: Page): Locator =>
  addSheet(page).getByRole('button', {
    name: t.importLichess.button,
    exact: true,
  });

/** "Last synced …", whatever the time since. */
const LAST_SYNCED = new RegExp(
  `^${t.importLichess.lastSynced.replace('{time}', '.+')}$`,
);

/**
 * Opens the Add games sheet unless it is open, presses Sync and waits until
 * the fake has seen `count` requests in all (the same as before when the
 * app refuses without asking), then until the button is back: it reads
 * "Syncing" while a press runs. The sheet stays open on what it came to.
 */
async function press(page: Page, count: number): Promise<void> {
  await openAddSheet(page);
  await importButton(page).click();
  await expect.poll(async () => (await requestsSeen()).length).toBe(count);
  await expect(importButton(page)).toBeEnabled();
}

test('the Lichess games the fixture serves are legal and read whole', () => {
  const games = [...FIRST_SET, ...NEWER_SET];
  expect(new Set(games.map((game) => game.id)).size).toBe(games.length);
  for (const game of games) {
    const read = readGames(game.pgn);
    if (!read.ok) throw new Error(read.refusal.reason);
    expect(read.value.skipped).toEqual([]);
  }
});

test(
  'U1: without a Lichess link the Add games sheet offers to connect Lichess, not to sync',
  { tag: '@mobile' },
  async ({ page, request }) => {
    const email = await newOnboardedAccount(page, request, 'Rokas Petrauskas');
    try {
      await openTab(page, en, 'games');
      await expect(page).toHaveURL(/\/games$/);
      const sheet = await openAddSheet(page);
      const connect = sheet.getByRole('link', {
        name: t.importLichess.connect,
        exact: true,
      });
      await expect(connect).toBeVisible();
      await expect(importButton(page)).toHaveCount(0);
      await connect.click();
      await expect(page).toHaveURL(/\/settings\/sign-in$/u);
    } finally {
      await removeLichessTestAccount(email);
    }
  },
);

/** The first press: the last twelve months (R-296), 200 games, no bullet or correspondence; three stored. */
async function firstImport(page: Page, email: string): Promise<void> {
  await serve(FIRST_SET);
  await openTab(page, en, 'games');
  await expect(page.getByText(t.empty, { exact: true })).toBeVisible();
  await openAddSheet(page);
  await expect(
    addSheet(page).getByText(t.importLichess.neverSynced, { exact: true }),
  ).toBeVisible();
  const floorBefore = lichessImportWindow(null, new Date()).since;
  await press(page, 1);
  const query = await lastQuery();
  const floorAfter = lichessImportWindow(null, new Date()).since;
  expect(Number(query['since'])).toBeGreaterThanOrEqual(floorBefore);
  expect(Number(query['since'])).toBeLessThanOrEqual(floorAfter);
  expect(query['max']).toBe('200');
  expect(query['rated']).toBe('true');
  expect(query['perfType']).toBe(LICHESS_IMPORTED_PERFS.join(','));
  expect((await requestsSeen())[0]?.userId).toBe(LINKED_ID);

  await expectCounts(page, { added: 3, duplicates: 0 });
  // The Chess960 game came back and was left out; the bullet one never did.
  await expect(
    page.getByText(plural(t.importLichess.noteIgnored, 1), { exact: true }),
  ).toBeVisible();
  // The list filled behind the sheet, which stayed open with its summary
  // and now says when it last synced (#484).
  await expect(addSheet(page).getByText(LAST_SYNCED)).toBeVisible();
  await closeAddSheet(page);
  await expect(rows(page)).toHaveCount(3);
  for (const [index, game] of [MID_BLITZ, OLD_RAPID, OLD_BLITZ].entries()) {
    await expect(rows(page).nth(index)).toContainText(opponentOf(game));
  }
  // The cursor is the newest game fetched, the skipped one included.
  expect(await importCursor(email)).toBe(CHESS960_GAME.createdAt);
}

/** The second press asks since the cursor and stores only the two new games. */
async function secondImport(page: Page, email: string): Promise<void> {
  await serve([...FIRST_SET, ...NEWER_SET]);
  await clearImportLimit(email);
  await press(page, 2);
  const query = await lastQuery();
  expect(query['since']).toBe(String(CHESS960_GAME.createdAt + 1));
  expect(query['max']).toBe('1000');
  await expectCounts(page, { added: 2, duplicates: 0 });
  await closeAddSheet(page);
  await expect(rows(page)).toHaveCount(5);
  await expect(rows(page).first()).toContainText(opponentOf(NEWER_LAST));
  await expect(rows(page).nth(1)).toContainText(opponentOf(NEWER_FIRST));
  expect(await importCursor(email)).toBe(NEWER_LAST.createdAt);
}

/** Deletes the rapid game on its page, confirms, lands on My games. */
async function deleteRapid(page: Page): Promise<void> {
  await rowAgainst(page, opponentOf(OLD_RAPID)).click();
  await page.getByRole('button', { name: t.game.delete, exact: true }).click();
  await page.getByRole('button', { name: t.game.confirm, exact: true }).click();
  await expect(page).toHaveURL(/\/games$/);
  await expect(rows(page)).toHaveCount(4);
}

/** Pressing again does not bring the deleted game back: the cursor is past it. */
async function thirdImport(page: Page, email: string): Promise<void> {
  await clearImportLimit(email);
  await press(page, 3);
  const query = await lastQuery();
  expect(query['since']).toBe(String(NEWER_LAST.createdAt + 1));
  await expectCounts(page, { added: 0, duplicates: 0 });
  await closeAddSheet(page);
  await expect(rows(page)).toHaveCount(4);
  await expect(rowAgainst(page, opponentOf(OLD_RAPID))).toHaveCount(0);
}

/** An imported game's page: the board, and the link to the game on Lichess. */
async function openImportedGame(page: Page): Promise<void> {
  await rowAgainst(page, opponentOf(MID_BLITZ)).click();
  await expect(page).toHaveURL(/\/games\/[0-9a-f-]{36}$/);
  await expect(page.getByLabel(t.game.boardLabel)).toBeVisible();
  const link = page.getByRole('link', { name: t.game.openOnLichess });
  await expect(link).toHaveAttribute(
    'href',
    `https://lichess.org/${MID_BLITZ.id}`,
  );
  await expect(link).toHaveAttribute('target', '_blank');
  await openTab(page, en, 'games');
}

/** Lichess answering 503: the refusal shows, the list and the cursor stay. */
async function whileLichessIsDown(page: Page, email: string): Promise<void> {
  const cursor = await importCursor(email);
  await serve([...FIRST_SET, ...NEWER_SET], 503);
  await clearImportLimit(email);
  await press(page, 4);
  await expect(
    page.getByText(en.lichess.unavailable, { exact: true }),
  ).toBeVisible();
  await closeAddSheet(page);
  await expect(rows(page)).toHaveCount(4);
  expect(await importCursor(email)).toBe(cursor);

  // Up again: the next press asks as the last good one did.
  await serve([...FIRST_SET, ...NEWER_SET]);
  await clearImportLimit(email);
  await press(page, 5);
  const query = await lastQuery();
  expect(query['since']).toBe(String(NEWER_LAST.createdAt + 1));
  expect(query['max']).toBe('1000');
}

/** A second press within the minute is refused before Lichess is asked. */
async function pressedTwice(page: Page): Promise<void> {
  await press(page, 5);
  await expect(page.getByText(t.tooManyImports, { exact: true })).toBeVisible();
}

test(
  'U1: Rokas imports his Lichess games, then the new ones; Lichess down changes nothing; once a minute',
  { tag: '@mobile' },
  async ({ page, request }) => {
    const reachable = await fakeLichessReachable();
    // CI's stack runs the fake (infra/compose/e2e.yml): there a missing fake
    // fails the journey, so it can never silently stop running (#445).
    expect(
      reachable || process.env['CI'] !== 'true',
      'the fake Lichess server must answer in CI',
    ).toBe(true);
    test.skip(
      !reachable,
      'the fake Lichess server is not reachable: the app under test is external and not pointed at it',
    );
    test.setTimeout(240_000);
    const email = await newOnboardedAccount(page, request, 'Rokas Petrauskas');
    try {
      await linkLichess(email, LINKED_ID);
      await forgetRequests();
      await firstImport(page, email);
      await secondImport(page, email);
      await deleteRapid(page);
      await thirdImport(page, email);
      await openImportedGame(page);
      await whileLichessIsDown(page, email);
      await pressedTwice(page);
    } finally {
      await serve([]);
      await forgetRequests();
      await removeLichessTestAccount(email);
    }
  },
);
