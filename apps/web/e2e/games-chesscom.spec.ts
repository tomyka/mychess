import { expect, type Locator, type Page } from '@playwright/test';
import { readGames } from '@mychess/chess';
import {
  chesscomCursor,
  clearChesscomLimits,
  freeChesscomAccount,
  removeChesscomTestAccount,
} from './support/chesscom-db';
import {
  CHESSCOM_USERNAME,
  FIRST_SET,
  NEWER_BLITZ,
  OLD_BLITZ,
  OLD_RAPID,
  SECOND_SET,
  opponentOf,
} from './support/chesscom-games-fixture';
import {
  chesscomRequestsSeen,
  fakeChesscomReachable,
  forgetChesscomRequests,
  serveChesscom,
} from './support/fake-chesscom-client';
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
import { openTab } from './support/nav';

// Link and import from Chess.com (#436, R-314, docs/personas/u1400.md):
// Rokas types his Chess.com username, gets a code, puts it in the Location
// of his Chess.com profile and presses Check; then he imports his rated
// blitz, rapid and classical games with one press, and later only the new
// ones. The app asks a fake Chess.com on this machine
// (support/fake-chesscom-server.ts), whose recorded paths show what was asked.

const t = en.games;
const c = en.settings.chesscom;
const LOWER = CHESSCOM_USERNAME.toLowerCase();

/** The Sync from Chess.com button, in the Add games sheet (#484). */
const syncButton = (page: Page): Locator =>
  addSheet(page).getByRole('button', {
    name: t.importChesscom.button,
    exact: true,
  });

/** Presses Sync and waits until it is done: the button is back from "Syncing". */
async function pressSync(page: Page): Promise<void> {
  await openAddSheet(page);
  await syncButton(page).click();
  await expect(syncButton(page)).toBeEnabled();
}

test('the Chess.com games the fixture serves are legal and read whole', () => {
  for (const game of SECOND_SET) {
    const read = readGames(game.pgn);
    if (!read.ok) throw new Error(read.refusal.reason);
    expect(read.value.skipped).toEqual([]);
  }
});

test(
  'U1: without a Chess.com link the Add games sheet offers to connect Chess.com',
  { tag: '@mobile' },
  async ({ page, request }) => {
    const email = await newOnboardedAccount(page, request, 'Rokas Petrauskas');
    try {
      await openTab(page, en, 'games');
      const sheet = await openAddSheet(page);
      const connect = sheet.getByRole('link', {
        name: t.importChesscom.connect,
        exact: true,
      });
      await expect(connect).toBeVisible();
      await expect(syncButton(page)).toHaveCount(0);
      await connect.click();
      await expect(page).toHaveURL(/\/settings\/chesscom$/u);
      // The screen itself asks for the username ("Not connected" is the
      // settings list's value, beside it on a desktop only).
      await expect(page.getByLabel(c.username)).toBeVisible();
    } finally {
      await removeChesscomTestAccount(email);
    }
  },
);

/** Asks for a code for the username; returns the code the screen shows. */
async function getCode(page: Page): Promise<string> {
  await page.goto('/settings/chesscom');
  await page.getByLabel(c.username, { exact: true }).fill(CHESSCOM_USERNAME);
  await page.getByRole('button', { name: c.getCode, exact: true }).click();
  const code = page.getByLabel(c.codeTitle, { exact: true });
  await expect(code).toHaveText(/^mychess-[a-z2-9]{8}$/u);
  return (await code.textContent()) ?? '';
}

/** Check is refused while the code is not in the profile, then links. */
async function link(page: Page, email: string): Promise<void> {
  await serveChesscom({ username: CHESSCOM_USERNAME, location: 'Vilnius' });
  const code = await getCode(page);
  const check = page.getByRole('button', { name: c.check, exact: true });
  await check.click();
  await expect(
    page.getByText(en.chesscom.codeNotFound, { exact: true }),
  ).toBeVisible();
  expect(await chesscomRequestsSeen()).toEqual([`/pub/player/${LOWER}`]);

  await serveChesscom({
    username: CHESSCOM_USERNAME,
    location: `Vilnius ${code}`,
  });
  await clearChesscomLimits(email);
  await check.click();
  await expect(
    page.getByText(c.linkedAs.replace('{username}', CHESSCOM_USERNAME), {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText(c.removeCode, { exact: true })).toBeVisible();
}

/** The first press: two stored, the bullet and the unrated game left out. */
async function firstImport(page: Page, email: string): Promise<void> {
  await serveChesscom(
    { username: CHESSCOM_USERNAME, location: 'Vilnius' },
    FIRST_SET,
  );
  await forgetChesscomRequests();
  await openTab(page, en, 'games');
  await openAddSheet(page);
  await expect(
    addSheet(page).getByText(t.importChesscom.neverSynced, { exact: true }),
  ).toBeVisible();
  await pressSync(page);
  await expectCounts(page, { added: 2, duplicates: 0 });
  await expect(
    page.getByText(plural(t.importChesscom.noteIgnored, 2), { exact: true }),
  ).toBeVisible();
  const seen = await chesscomRequestsSeen();
  expect(seen[0]).toBe(`/pub/player/${LOWER}/games/archives`);
  await closeAddSheet(page);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText(opponentOf(OLD_RAPID));
  await expect(rows(page).nth(1)).toContainText(opponentOf(OLD_BLITZ));
  // The cursor is the newest game fetched, the left-out ones included.
  const newest = Math.max(...FIRST_SET.map((game) => game.endTime));
  expect(await chesscomCursor(email)).toBe(newest);
}

/** The second press stores only the new game. */
async function secondImport(page: Page, email: string): Promise<void> {
  await serveChesscom(
    { username: CHESSCOM_USERNAME, location: 'Vilnius' },
    SECOND_SET,
  );
  await clearChesscomLimits(email);
  await pressSync(page);
  await expectCounts(page, { added: 1, duplicates: 0 });
  await closeAddSheet(page);
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).first()).toContainText(opponentOf(NEWER_BLITZ));
  expect(await chesscomCursor(email)).toBe(NEWER_BLITZ.endTime);
}

/** An imported game's page links to the game on Chess.com. */
async function openImportedGame(page: Page): Promise<void> {
  await rowAgainst(page, opponentOf(NEWER_BLITZ)).click();
  await expect(page).toHaveURL(/\/games\/[0-9a-f-]{36}$/);
  const open = page.getByRole('link', { name: t.game.openOnChesscom });
  await expect(open).toHaveAttribute('href', NEWER_BLITZ.url);
  await expect(open).toHaveAttribute('target', '_blank');
}

test(
  'U1: Rokas links Chess.com by a code in his profile, imports his games, then only the new one',
  { tag: '@mobile' },
  async ({ page, request }) => {
    const reachable = await fakeChesscomReachable();
    // CI's stack runs the fake (infra/compose/e2e.yml): there a missing fake
    // fails the journey, so it can never silently stop running.
    expect(
      reachable || process.env['CI'] !== 'true',
      'the fake Chess.com server must answer in CI',
    ).toBe(true);
    test.skip(
      !reachable,
      'the fake Chess.com server is not reachable: the app under test is external and not pointed at it',
    );
    test.setTimeout(180_000);
    await freeChesscomAccount(LOWER);
    const email = await newOnboardedAccount(page, request, 'Rokas Petrauskas');
    try {
      await forgetChesscomRequests();
      await link(page, email);
      await firstImport(page, email);
      await secondImport(page, email);
      await openImportedGame(page);
    } finally {
      await serveChesscom(null);
      await forgetChesscomRequests();
      await removeChesscomTestAccount(email);
    }
  },
);
